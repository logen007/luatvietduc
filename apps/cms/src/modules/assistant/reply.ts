import {conversationDocuments,readDocuments} from './documents';
import {conversationTitle} from '../chat/conversation-title';
import {answerHistory,questionWithHistory,groundedPreviousAnswer} from './conversation-context';
import {MAX_CLARIFICATIONS,clarificationLanguage,contextualIntakeReply,nextClarification,clarificationHistory,intakeClarification,currentIntakeContext,clarificationText,isVagueIntakeReply,isBriefIntakeFollowup,acknowledgementText,unrepeatedClarification,isRepeatedClarification,isOpeningClarification,intakeUnavailableText,isPublicSourceLookup,rentalRepairPreparation,remoteCancellationPreparation,electronicCopyPreparation,workSchedulePreparation,residenceNameChangePreparation,damagedResidenceDocumentPreparation,proxyTaxPreparation,documentEvidencePreparation} from './clarification';
import type {Qualification} from '../chat/qualification';
import {randomUUID} from 'node:crypto';
import {pool,transaction} from '../shared/db';
import {activeValues,readRow} from '../integrations/store';
import {HttpError,isCustomer,type Actor} from '../chat/service';
import {findFaq,eligible,matchesQuestion,requiresHuman,explicitlyRequestsHuman,declinesHumanContact,faqRevision,type Faq} from './faq';
import {sourceScopes,sourceInScope,passageInScope} from './scope';
import {formatFaq} from './format';
import {CONSENT_VERSION} from '../rag/core';
import {findExactArticleSection,retrieve} from '../rag/retrieve';
import {selectPassages,assessIntake} from '../rag/provider';
import {activeAnswerRules,rulesRevision,type AnswerRule} from './rules';
import {answerCitation} from '../knowledge/citations';
type Policy={customerAIEnabled?:boolean|null;chatEnabled?:boolean|null;aiMaxOutputTokens?:number|null};
type Formatter=(faq:Faq,connection:Record<string,string>,maxTokens:number,rules?:AnswerRule[])=>Promise<string>;
function providerChanged(provider:{enabled:boolean;version:number}|undefined,version:number|undefined){
 // The environment-backed connection is active only while no saved row exists.
 return version===undefined?Boolean(provider):!provider?.enabled||provider.version!==version;
}
const handoffText=(question:string)=>clarificationLanguage(question)==='de'
 ?'Ich habe das Gespräch an eine Fachkraft weitergeleitet. Sie kann Ihnen hier antworten.'
 :'Câu hỏi này cần chuyên viên xem xét thêm. Mình đã chuyển cuộc trò chuyện để chuyên viên tiếp tục hỗ trợ tại đây.';
export async function replyToMessage(actor:Actor,id:string,messageId:string|number,policy:Policy,formatter:Formatter=formatFaq){
 const token=randomUUID(),replyKey='assistant:'+messageId;
 const work=await transaction(async db=>{
  const conversation=(await db.query('SELECT * FROM lvd_conversations WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(!conversation||!isCustomer(actor,conversation))throw new HttpError(403,'Bạn không có quyền truy cập hội thoại này.');
  if(conversation.state!=='queued'||!conversation.ai_enabled)return null;
  if((await db.query('SELECT 1 FROM lvd_messages WHERE conversation_id=$1 AND client_key=$2',[id,replyKey])).rowCount)return null;
  const message=(await db.query("SELECT id,body,metadata FROM lvd_messages WHERE conversation_id=$1 AND role='user' ORDER BY id DESC LIMIT 1",[id])).rows[0];
  if(!message||message.metadata?.kind==='deleted'||String(message.id)!==String(messageId))return null;
  if(conversation.ai_generation&&new Date(conversation.ai_started_at).getTime()>Date.now()-35000)return null;
  await db.query('UPDATE lvd_conversations SET ai_generation=$2,ai_message_id=$3,ai_started_at=now() WHERE id=$1',[id,token,message.id]);
  // An ancient opening cannot bridge a missing middle containing a new case or
  // correction. Recollect facts outside the contiguous recent window instead.
  const previous=(await db.query("SELECT role,body,metadata FROM lvd_messages WHERE conversation_id=$1 AND id<$2 AND NOT internal AND COALESCE(metadata->>'kind','')<>'deleted' ORDER BY id DESC LIMIT 80",[id,message.id])).rows;
  const history=clarificationHistory(previous,CONSENT_VERSION);
  let documents:Awaited<ReturnType<typeof conversationDocuments>>=[],documentUnavailable=false;
  if(message.metadata?.aiConsent?.version===CONSENT_VERSION)try{documents=await conversationDocuments(db,id,message.id);}catch{documentUnavailable=true;}
  return {documents,documentUnavailable,previousQuestions:previous.filter(row=>row.role==='assistant'&&row.metadata?.kind==='clarify').map(row=>String(row.body)).slice(0,6),retainHistory:Boolean(conversation.retain_history),meaningfulHistory:previous.some(row=>row.role==='user'&&!isVagueIntakeReply(String(row.body))),previousAnswer:previous.find(row=>row.role==='assistant'&&row.metadata?.kind==='ai'),question:String(message.body),intakeQuestion:contextualIntakeReply(String(message.body),history.pendingKey),consented:message.metadata?.aiConsent?.version===CONSENT_VERSION,context:answerHistory(previous,CONSENT_VERSION),localContext:history.localContext,localContextConsented:history.context===history.localContext,clarificationKeys:history.keys,clarificationCount:history.count,intakeAnswers:{...history.answers,...(history.pendingKey?{[history.pendingKey]:String(message.body)}:{})},country:conversation.jurisdiction,version:conversation.version};
 });
 if(!work)return;
 let answer:string|null=null,faq:Faq|null=null,providerVersion:number|undefined,clarificationKey:string|undefined,modelTitle:string|undefined;
 let qualification:Qualification='ready',assessed=false,unqualifiedAssessment=false;
 let documentGenerated=false;
 let documentMode=work.consented&&(work.documents.length>0||work.documentUnavailable);
 let ragSources:Faq[]=[],rules:AnswerRule[]=[],rag=false,clarification=false,localClarification=false;
 const followupTopic=currentIntakeContext(work.intakeQuestion).topic;
 // Substantive follow-ups in the same recognized topic need the established
 // facts too. Explicit new matters are still reset by currentIntakeContext.
 const followsAnswer=work.consented&&work.previousAnswer&&!work.clarificationCount&&work.context&&(isBriefIntakeFollowup(work.question)||!isVagueIntakeReply(work.question)&&followupTopic&&followupTopic===currentIntakeContext(work.context).topic);
 const clarifiedTopic=currentIntakeContext(work.localContext).topic;
 // A follow-up clarification does not erase untouched facts from the answered
 // matter. Never bridge an unconsented trail or an unrecognized topic.
 const inheritsClarifiedFacts=work.consented&&work.previousAnswer&&work.context&&work.localContext&&work.localContextConsented&&clarifiedTopic&&clarifiedTopic===currentIntakeContext(work.context).topic;
 const localQuestion=[inheritsClarifiedFacts?work.context:work.localContext||(followsAnswer?work.context:''),work.intakeQuestion].filter(Boolean).join('\n');
 const intake=currentIntakeContext(localQuestion);
 const sourceLookup=work.consented&&isPublicSourceLookup(questionWithHistory(work.intakeQuestion,work.context));
 const initial=sourceLookup?null:intakeClarification(localQuestion,work.clarificationKeys,work.intakeAnswers);
 const asksForSummary=/\b(?:tóm tắt|tổng kết|zusammenfassung|zusammenfassen)\b/iu.test(work.question);
 const clarify=(value:{key:string;text:string})=>unrepeatedClarification(value,work.previousQuestions,localQuestion);
 // The local catalogue is a structured fact check, not the boundary of what
 // customers can ask. Unknown meaningful requests need contextual assessment.
 const contextualShortReply=work.clarificationCount>0&&work.meaningfulHistory&&work.localContextConsented&&/^(có|không|vâng|ja|nein|doch)[.!?…]*$/i.test(work.question.trim());
 const specificFactNeeded=initial?.key==='intake.country-identification'||initial?.key==='intake.co-owned-document'||initial?.key==='intake.will-witness-task'||initial?.key==='intake.travel-insurance-dates'||initial?.key==='intake.inheritance-name-change'||initial?.key==='intake.marital-status-period'||initial?.key==='intake.marriage-record-error'||initial?.key==='intake.contract-version-history'||initial?.key==='intake.residence-address-error'||initial?.key==='intake.driving-licence-move'||initial?.key==='intake.utility-account-change'||initial?.key==='intake.post-contract-confidentiality'||initial?.key==='intake.married-surname-change'||initial?.key==='intake.foreign-marriage-recording'||initial?.key==='intake.refund-office-after-move'||initial?.key==='intake.multiple-wage-statements'||initial?.key==='intake.workplace-change-email'||initial?.key==='intake.insurance-contribution-gap'||initial?.key==='intake.rent-management-fees';
 const semanticUnknown=work.consented&&!intake.topic&&!specificFactNeeded&&/[\p{L}\p{N}]/u.test(work.question)&&(!isVagueIntakeReply(work.question)&&!isBriefIntakeFollowup(work.question)||contextualShortReply);
 const fallback=()=>semanticUnknown?{key:'intake.unavailable',text:intakeUnavailableText(localQuestion)}:initial||{key:'intake.goal',text:clarificationText('goal',work.question)};

 const admitReady=async()=>Boolean((await pool.query("UPDATE lvd_conversations SET qualification='ready',retain_history=true,low_priority_expires_at=NULL WHERE id=$1 AND state='queued' AND ai_enabled AND ai_generation=$2 AND version=$3 AND $4::bigint=(SELECT max(id) FROM lvd_messages WHERE conversation_id=$1 AND role='user')",[id,token,work.version,messageId])).rowCount);
 try{
  if(policy.customerAIEnabled===false||policy.chatEnabled===false)throw new Error('Disabled');
  if(documentMode){
   if(work.documentUnavailable)throw new Error('Document unavailable');
   if(explicitlyRequestsHuman(work.question))throw new Error('Specialist required');
   providerVersion=(await readRow('ai'))?.version;
   const connection=await activeValues('ai');if(!connection)throw new Error('Provider not connected');
   rules=await activeAnswerRules(work.country,questionWithHistory(work.intakeQuestion,work.context));
   const response=await readDocuments(work.documents,questionWithHistory(work.question,work.context),connection,rules,async()=>Boolean((await pool.query("SELECT 1 FROM lvd_conversations WHERE id=$1 AND state='queued' AND ai_enabled AND ai_generation=$2 AND version=$3",[id,token,work.version])).rowCount));
   if(response.kind==='unrelated')documentMode=false;
   else if(response.kind!=='handoff'){documentGenerated=true;answer=response.body;qualification='needs_details';}
  }
  if(!documentMode){
  if(requiresHuman(localQuestion))throw new Error('Specialist required');
  const acknowledgement=work.previousAnswer&&!work.clarificationCount?acknowledgementText(work.question):null;
  const contextualQuestion=questionWithHistory(work.intakeQuestion,work.context);
  // A clearly requested country outside the catalog cannot have approved
  // evidence. Escalate before asking for unrelated details or calling Gemini.
  if(!acknowledgement&&work.consented&&!initial?.retracted&&!isVagueIntakeReply(work.question)
    &&!sourceScopes(work.country,contextualQuestion).length)throw new Error('Outside approved coverage');
  const exact=work.consented&&!initial?.retracted&&!acknowledgement&&!requiresHuman(contextualQuestion)
   ?await findExactArticleSection(work.question,work.country,contextualQuestion):null;
  const required=semanticUnknown||exact?null:initial;
  const semanticIntake=work.consented&&initial&&!initial.retracted&&!specificFactNeeded&&(semanticUnknown||!isVagueIntakeReply(work.question)&&work.clarificationCount>0&&work.clarificationKeys.some(key=>key.split('.')[0]===initial.key.split('.')[0]));
  if(acknowledgement){qualification='needs_details';answer=acknowledgement;clarificationKey='acknowledgement';clarification=true;localClarification=true;}else if(initial&&!semanticIntake&&!exact){qualification=!work.retainHistory&&!work.meaningfulHistory&&!intake.topic&&isVagueIntakeReply(work.question)?'low':'needs_details';answer=clarify(initial);clarificationKey=initial.key;clarification=true;localClarification=true;}else{
  unqualifiedAssessment=Boolean(initial)||semanticUnknown||work.consented&&!work.retainHistory&&!intake.topic;
  providerVersion=(await readRow('ai'))?.version;
  const connection=await activeValues('ai');if(!connection)throw new Error('Provider not connected');
  const ruleQuestion=questionWithHistory(work.intakeQuestion,work.context);
  rules=await activeAnswerRules(work.country,ruleQuestion);
  if(work.consented){
   rag=true;
   const question=questionWithHistory(work.intakeQuestion,work.context);
   if(requiresHuman(question)){unqualifiedAssessment=false;throw new Error('Specialist required');}
   let assessment;
   try{if(!exact&&!sourceLookup)assessment=await assessIntake(question,connection,rules,{asked:work.clarificationKeys,required:required?.key,requiredQuestion:required?.text});}catch(error){
    if(unqualifiedAssessment||error instanceof Error&&error.message==='Provider quota')throw error;
    console.info('Intake assessment unavailable; using local completeness gate');
   }
   unqualifiedAssessment=false;
   if(assessment?.status==='needs_details'&&assessment.detail==='country'&&intake.countryKnown)assessment=undefined;
   if(required&&(!assessment||assessment.status==='ready'))assessment={status:'needs_details' as const,detail:'situation' as const};
   if(semanticUnknown&&assessment?.status==='needs_details'&&(!assessment.question||isOpeningClarification(assessment.question)||isRepeatedClarification(assessment.question,work.previousQuestions))){unqualifiedAssessment=true;throw new Error('Intake unavailable');}
   if(assessment&&assessment.status!=='low')modelTitle=assessment.title;
   if(assessment&&assessment.status!=='ready'){
    qualification=assessment.status==='low'&&(work.retainHistory||work.meaningfulHistory)?'needs_details':assessment.status;
    clarification=true;localClarification=true;assessed=true;rag=false;
    const detail=assessment.detail||'goal';clarificationKey=required?.key||'intake.'+detail;
    const followup=required||{key:clarificationKey,text:clarificationText(detail,question)};
    const proposed=assessment.question;
    const sourceGapSummary=asksForSummary&&work.clarificationKeys.includes('intake.no-source')
     ?documentEvidencePreparation(contextualQuestion):null;
    const contextual=sourceGapSummary||clarify(followup);
    const hasContextualSummary=asksForSummary&&contextual!==followup.text&&!/[?？]/.test(contextual)
     &&!isRepeatedClarification(contextual,work.previousQuestions);
    answer=!hasContextualSummary&&proposed&&!isRepeatedClarification(proposed,[...work.previousQuestions,followup.text])?proposed:contextual;
   }else{
   if(!await admitReady())return;
   const citations=work.previousAnswer?.metadata?.sources;
   const priorSources=followsAnswer&&Array.isArray(citations)?citations.filter(citation=>
    citation&&Number.isSafeInteger(citation.id)&&citation.id>0&&typeof citation.revision==='string').slice(0,3):[];
   const found=exact??await retrieve(question,work.country,connection,priorSources,sourceLookup);
   if(!found.evidence.length)throw new Error('Outside approved coverage');
   const selection=exact?.directExcerpt?{kind:'answer' as const,passages:[{key:exact.evidence[0].key,quote:exact.directExcerpt}]}:await selectPassages(question,found.evidence,connection,policy.aiMaxOutputTokens||700,rules,exact?undefined:groundedPreviousAnswer(work.previousAnswer,found.sources),Boolean(exact));
   if(selection.kind==='answer'){
    if(selection.passages.some(passage=>!passageInScope(passage.quote,work.country,question)))throw new Error('Insufficient evidence');
    const used=new Set(selection.passages.map(p=>p.key));
    ragSources=found.sources.filter(source=>used.has('source-'+source.id));
    answer=selection.passages.map(p=>p.quote).join('\n\n');
   }else if(selection.kind==='clarify-details'||selection.kind==='clarify-country'){
    const followup=work.clarificationCount<MAX_CLARIFICATIONS?nextClarification(localQuestion,work.clarificationKeys,selection.kind==='clarify-country'?'country':selection.detail):null;
    if(!followup)throw new Error('Insufficient evidence');
    qualification='needs_details';ragSources=found.sources;clarification=true;clarificationKey=followup.key;answer=clarify(followup);
   }else throw new Error('Insufficient evidence');
   }
  }else{
   if(!await admitReady())return;
   // Legacy clients never send a customer question to the provider.
   faq=await findFaq(work.country,work.question);
   if(!faq)throw new Error('Outside approved coverage');
   answer=await formatter(faq,connection,policy.aiMaxOutputTokens||700,rules);
  }
  }
  }
 }catch(error){
  if(documentMode&&!explicitlyRequestsHuman(work.question)){
   localClarification=true;clarification=true;clarificationKey='document.retry';
   answer=clarificationLanguage(work.question)==='de'?'Die Dokumente konnten diesmal nicht gelesen werden. Bitte senden Sie klarere Bilder/PDFs erneut: höchstens 4 Dateien mit zusammen 12 MB. Sie können auch eine Fachkraft anfordern.':'Mình chưa đọc được tài liệu trong lượt này. Bạn có thể thử gửi lại ảnh/PDF rõ hơn, mỗi lần tối đa 4 tệp và tổng 12 MB, hoặc yêu cầu chuyên viên hỗ trợ.';qualification='needs_details';
  }
  // Bounded operational codes only; no question, transcript or credentials in logs.
  const reasons:Record<string,string>={'Disabled':'disabled','Specialist required':'personal-case','Provider not connected':'provider-disabled','Provider quota':'provider-quota','Provider unavailable':'provider-unavailable','Outside approved coverage':'no-source','Insufficient evidence':'insufficient-evidence'};
  const missingEvidence=!documentMode&&error instanceof Error&&['Outside approved coverage','Insufficient evidence'].includes(error.message);
  const currentQuestion=questionWithHistory(work.intakeQuestion,work.context);
  const practicalPreparation=missingEvidence?(remoteCancellationPreparation(currentQuestion)||electronicCopyPreparation(currentQuestion)||workSchedulePreparation(currentQuestion)||residenceNameChangePreparation(currentQuestion)||damagedResidenceDocumentPreparation(currentQuestion)||proxyTaxPreparation(currentQuestion)||documentEvidencePreparation(currentQuestion)):null;
  if(error instanceof Error&&error.message==='Provider quota'&&!documentMode){
   qualification='needs_details';rag=false;clarification=true;localClarification=true;clarificationKey='intake.unavailable';
   answer=clarificationLanguage(localQuestion)==='de'
    ?'Die Anfragen sind vorübergehend begrenzt. Bitte versuchen Sie es später in diesem Gespräch erneut oder bitten Sie um Unterstützung durch eine Fachkraft.'
    :'AI đang tạm giới hạn lượt xử lý. Bạn có thể thử lại sau trong cuộc trò chuyện này hoặc yêu cầu chuyên viên hỗ trợ.';
   console.info('Assistant retryable','provider-quota');
  }else if(missingEvidence&&(declinesHumanContact(localQuestion)||practicalPreparation&&!isRepeatedClarification(practicalPreparation,work.previousQuestions))){
   qualification='needs_details';rag=false;clarification=true;localClarification=true;clarificationKey='intake.no-source';
   answer=clarificationLanguage(localQuestion)==='de'
    ?'Ich habe keine geprüfte Quelle gefunden, die diese Frage direkt beantwortet. Sie können hier weiterfragen.'
    :'Mình chưa tìm thấy nguồn đã duyệt trả lời trực tiếp câu hỏi này. Bạn có thể hỏi tiếp tại đây.';
   const repairPreparation=rentalRepairPreparation(currentQuestion);
   if(practicalPreparation&&!isRepeatedClarification(practicalPreparation,work.previousQuestions))answer=practicalPreparation;
   else if(repairPreparation&&!isRepeatedClarification(repairPreparation,work.previousQuestions))answer=repairPreparation;
   else if(isRepeatedClarification(answer,work.previousQuestions)){
    const de=clarificationLanguage(localQuestion)==='de';
    if(asksForSummary){
     answer=de
      ?'Eine geprüfte Quelle für die erbetenen Schritte fehlt weiterhin. Halten Sie für die weitere Prüfung fest, welche Unterlagen bereits vorliegen und welchen konkreten Nachweis die empfangende Stelle verlangt.'
      :'Mình vẫn chưa tìm thấy nguồn đã duyệt xác nhận các bước bạn hỏi. Phần cần đối chiếu tiếp là giấy tờ đã có và nội dung cụ thể mà nơi tiếp nhận yêu cầu bổ sung.';
    }else{
     const targeted=initial&&!initial.retracted?clarify(initial):null;
     if(targeted&&!isOpeningClarification(targeted)&&!isRepeatedClarification(targeted,work.previousQuestions))answer=targeted;
    }
   }
   console.info('Assistant retained without source',error instanceof Error?reasons[error.message]:'processing-error');
  }else if(unqualifiedAssessment&&!documentMode){
   qualification='needs_details';rag=false;clarification=true;localClarification=true;const local=fallback();clarificationKey=local.key;answer=semanticUnknown?local.text:clarify(local);
   console.info('Intake assessment unavailable; retaining unqualified request',error instanceof Error?reasons[error.message]||'processing-error':'processing-error');
  }else console.info(documentMode&&answer?'Document reading unavailable':'Assistant handoff',error instanceof Error?reasons[error.message]||'processing-error':'processing-error');
 }
 await transaction(async db=>{
  const conversation=(await db.query('SELECT * FROM lvd_conversations WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(!conversation||conversation.state!=='queued'||!conversation.ai_enabled||conversation.ai_generation!==token||conversation.version!==work.version)return;
  const latest=(await db.query("SELECT id FROM lvd_messages WHERE conversation_id=$1 AND role='user' ORDER BY id DESC LIMIT 1",[id])).rows[0];
  if(String(latest?.id)!==String(messageId))return;
  let invalidAssessment=false;
  if(answer&&(!localClarification||assessed)||modelTitle){
   const ruleQuestion=questionWithHistory(work.intakeQuestion,work.context);
   const currentRules=await activeAnswerRules(work.country,ruleQuestion,db,true);
   if(rulesRevision(currentRules)!==rulesRevision(rules)){answer=null;invalidAssessment=assessed;modelTitle=undefined;}
  }
  if(answer&&(assessed||documentGenerated)||modelTitle){const provider=(await db.query("SELECT enabled,version FROM lvd_integrations WHERE provider='ai' FOR SHARE")).rows[0];if(providerChanged(provider,providerVersion)){answer=null;invalidAssessment=assessed;modelTitle=undefined;}}
  if(invalidAssessment&&(initial||semanticUnknown||!work.retainHistory&&!intake.topic)){qualification='needs_details';const local=fallback();clarificationKey=local.key;answer=semanticUnknown?local.text:clarify(local);}
  if(answer&&(localClarification||documentMode)||modelTitle){
   const settings=(await db.query('SELECT customer_a_i_enabled,chat_enabled FROM site_settings LIMIT 1 FOR SHARE')).rows[0];
   if(settings?.customer_a_i_enabled===false||settings?.chat_enabled===false){answer=null;modelTitle=undefined;}
  }
  if(answer&&faq){
   const current=(await db.query('SELECT * FROM knowledge WHERE id=$1 FOR SHARE',[faq.id])).rows[0] as Faq|undefined;
   const settings=(await db.query('SELECT customer_a_i_enabled,chat_enabled FROM site_settings LIMIT 1 FOR SHARE')).rows[0];
   const provider=(await db.query("SELECT enabled,version FROM lvd_integrations WHERE provider='ai' FOR SHARE")).rows[0];
   const unambiguous=(await db.query("SELECT id FROM knowledge WHERE entry_type='knowledge' AND lvd_knowledge_keys(title,question_aliases) @> ARRAY[lvd_question_key($1)] AND jurisdiction=ANY($2::enum_knowledge_jurisdiction[]) AND approved AND _status='published' AND effective_from<=now() AND review_due_at>now() AND (expires_at IS NULL OR expires_at>now()) ORDER BY id LIMIT 2",[work.question,sourceScopes(work.country,work.question)])).rows;
   if(unambiguous.length!==1||unambiguous[0].id!==faq.id)answer=null;
   if(!current||!eligible(current)||!sourceInScope(current.jurisdiction,work.country,work.question)||!matchesQuestion(work.question,current)||faqRevision(current)!==faqRevision(faq)||settings?.customer_a_i_enabled===false||settings?.chat_enabled===false||providerChanged(provider,providerVersion))answer=null;
  }
  if(answer&&rag){
   const question=questionWithHistory(work.intakeQuestion,work.context);
   const settings=(await db.query('SELECT customer_a_i_enabled,chat_enabled FROM site_settings LIMIT 1 FOR SHARE')).rows[0];
   const provider=(await db.query("SELECT enabled,version FROM lvd_integrations WHERE provider='ai' FOR SHARE")).rows[0];
   if(providerChanged(provider,providerVersion)||settings?.customer_a_i_enabled===false||settings?.chat_enabled===false)answer=null;
   // Recheck all citations immediately before sending, including the durable index generation.
   for(const source of [...ragSources].sort((a,b)=>a.id-b.id)){
    const current=(await db.query('SELECT * FROM knowledge WHERE id=$1 FOR SHARE',[source.id])).rows[0] as Faq|undefined;
    const job=(await db.query('SELECT status,indexed_revision FROM lvd_rag_jobs WHERE source_id=$1 FOR SHARE',[source.id])).rows[0];
    if(!current||!eligible(current)||!sourceInScope(current.jurisdiction,work.country,question)||faqRevision(current)!==faqRevision(source)||job?.status!=='ready'||job.indexed_revision!==faqRevision(current))answer=null;
   }
   if(!ragSources.length)answer=null;
  }
  const cited=rag?ragSources:faq?[faq]:[];
  const metadata=answer?{kind:documentMode?'document':clarification?'clarify':'ai',...(documentMode?{documents:work.documents.map(file=>({id:file.id,name:file.name}))}:{}),...(clarification?{clarificationKey}:{}),...(rag?{retrieval:'semantic-v1'}:{}),sources:clarification?[]:cited.map(source=>({...answerCitation(source),revision:new Date(source.updated_at).toISOString()+'#'+faqRevision(source).slice(0,12)}))}:{kind:'handoff'};
  await db.query("INSERT INTO lvd_messages(conversation_id,role,body,internal,actor_key,client_key,metadata) VALUES($1,'assistant',$2,false,'assistant',$3,$4) ON CONFLICT(conversation_id,client_key) DO NOTHING",[id,answer||handoffText(localQuestion),replyKey,JSON.stringify(metadata)]);
  const finalQualification=qualification==='low'&&conversation.retain_history?'needs_details':qualification;
  await db.query("UPDATE lvd_conversations SET ai_enabled=$2,ai_generation=NULL,ai_started_at=NULL,ai_message_id=NULL,qualification=$4,title=CASE WHEN EXISTS(SELECT 1 FROM lvd_chat_events WHERE conversation_id=$1 AND action='customer.rename') THEN title ELSE COALESCE($5,title) END,low_priority_expires_at=CASE WHEN $4='low' AND $2 THEN clock_timestamp()+interval '2 hours' ELSE NULL END,version=version+$3,updated_at=clock_timestamp() WHERE id=$1",[id,Boolean(answer),answer?0:1,finalQualification,conversationTitle(localQuestion,true,modelTitle)]);
  await db.query('INSERT INTO lvd_chat_events(conversation_id,action,version) SELECT id,$2,version FROM lvd_conversations WHERE id=$1',[id,answer?'ai.reply':'ai.handoff']);
 });
}
