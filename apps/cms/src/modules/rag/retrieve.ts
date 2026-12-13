import {articleSection,articleSectionForPassage} from '../content/article-body';
import {retrievalText} from '../assistant/conversation-context';
import {pool} from '../shared/db';
import {faqRevision,faqBody,eligible,normalizeQuestion,type Faq} from '../assistant/faq';
import {sourceScopes} from '../assistant/scope';
import type {Values} from '../integrations/catalog';
import {embed} from './provider';
import {searchVectors} from './vectors';
import {MIN_SCORE,type Evidence} from './core';
const MAX_EVIDENCE_CHARS=48_000;
export type Retrieval={evidence:Evidence[];sources:Faq[];directExcerpt?:string};
const headingKey=(text:string)=>normalizeQuestion(text.replace(/^\s*\d+(?:\.\d+)*(?:[.)])?\s+/,''));
function bankIdentityExpiryHeading(question:string,context:string){
 const latest=headingKey(question);
 const previous=context.split("\nCâu hỏi tiếp: ")[0].split("\n\n").at(-1)||"";
 const full=headingKey(previous+" "+question);
 const bankHeading=headingKey('Khi giấy tờ tùy thân hết hạn trong lúc đang sử dụng tài khoản');
 const notice=/\bngan hang\b/.test(full)&&/\bgiay to(?: tuy than)?\b/.test(full)
  &&/\b(?:bao truoc|thong bao|giao dich nao bi dung)\b/.test(latest)
  &&/\b(?:qua han|het han|het hieu luc)\b/.test(full);
 const electronic=/\bngan hang\b/.test(full)&&/\b(?:can cuoc|cccd)\b/.test(full)
  &&/\b(?:chuyen tien|ung dung|giao dich dien tu|atm)\b/.test(latest)
  &&/\b(?:doi chieu|sinh trac|atm)\b/.test(latest);
 if(notice||electronic)return {key:bankHeading,includeUpdate:false,direct:true};
 const expiredBankID=/\b(?:can cuoc|giay to tuy than|cccd)\b/.test(full)
  &&/\b(?:qua han|het han|het hieu luc)\b/.test(full)&&/\b(?:tai khoan|ngan hang)\b/.test(full);
 const asksEffects=/\b(?:qua han|het han|het hieu luc)\b/.test(latest)&&/\b(?:anh huong|giao dich|rut tien|tai khoan|bi khoa)\b/.test(latest);
 const asksUpdate=/\b(?:the moi|the thay the|can cuoc moi|cccd moi)\b/.test(latest)&&/\b(?:cap nhat|giao dich lai|rut tien lai|buoc tiep theo)\b/.test(latest);
 if(expiredBankID&&(asksEffects||asksUpdate))return {key:bankHeading,includeUpdate:asksUpdate,direct:false};
}
function identityCorrectionHeading(question:string,context:string){
 const latest=headingKey(question);
 const previous=headingKey(context.split('\nCâu hỏi tiếp: ')[0].split('\n\n').at(-1)||'');
 const asksWhere=/\bo dau\b/.test(latest)&&/\b(?:sua|dieu chinh|cap doi)\b/.test(latest);
 if(asksWhere&&/\bgiay khai sinh (?:ghi )?dung\b/.test(latest)
  &&/\b(?:can cuoc|cccd)\b/.test(previous+' '+latest)&&!/\bho chieu\b/.test(latest)){
  return headingKey('Điều chỉnh thông tin và cấp đổi thẻ căn cước');
 }
}
function notarizedIdentityHeading(question:string,context:string){
 const latest=headingKey(question);
 const previous=headingKey(context.split('\nCâu hỏi tiếp: ')[0].split('\n\n').at(-1)||'');
 if(!/\bcong chung\b/.test(previous+' '+latest))return;
 const asksElectronic=/\b(?:dinh danh dien tu|giay to tuy than dien tu|can cuoc dien tu)\b/.test(latest);
 const asksFormat=/\b(?:giay|ban sao)\b.*\b(?:dang nao|dinh dang)\b/.test(latest)
  &&/\bgiay to tuy than dien tu\b/.test(previous);
 if(asksElectronic||asksFormat){
  return headingKey('Công chứng hợp đồng mua bán, ủy quyền cần xuất trình giấy tờ tùy thân nào?');
 }
}
function identityDocumentComparison(question:string,context:string){
 const latest=headingKey(question);
 const previous=headingKey(context.split('\nCâu hỏi tiếp: ')[0].split('\n\n').at(-1)||'');
 const distinction=/\bnoi sinh\b/.test(latest)&&/\bnoi dang ky khai sinh\b/.test(latest);
 const compareAgain=/\bdoi chieu\b/.test(latest)&&/\b(?:hai muc|hai thong tin)\b/.test(latest)
  &&/\bnoi sinh\b/.test(previous)&&/\bnoi dang ky khai sinh\b/.test(previous);
 if(distinction||compareAgain)return headingKey('Những thông tin cần đối chiếu');
 const wrongPassport=/\bho chieu viet nam\b/.test(latest)&&/\b(?:ghi sai|bi sai)\b/.test(latest)
  &&/\b(?:lam thu tuc gi|xu ly the nao|cap lai|cap moi)\b/.test(latest);
 const agencyAbroad=/\b(?:co quan nao|nop o dau)\b/.test(latest)&&/\b(?:o duc|tai duc)\b/.test(latest)
  &&/\bho chieu viet nam\b/.test(previous)&&/\b(?:ghi sai|bi sai)\b/.test(previous);
 if(wrongPassport||agencyAbroad)return headingKey('Đề nghị cấp hộ chiếu mới khi hộ chiếu ghi sai');
}
function estateNotarizationHeading(question:string,context:string){
 const latest=headingKey(question);
 const previous=headingKey(context.split('\nCâu hỏi tiếp: ')[0].split('\n\n').at(-1)||'');
 const heading=headingKey('Công chứng văn bản phân chia di sản');
 const asksDocuments=/\b(?:giay to gi|giay to nao|ho so gom|ho so can)\b/.test(latest);
 const asksDraft=/\b(?:du thao|soan thao)\b/.test(latest)&&/\b(?:chua soan|chua co|khong co|khong soan)\b/.test(latest);
 if((latest.includes(heading)&&asksDocuments)||(previous.includes(heading)&&asksDraft))return heading;
}
async function exactArticleSection(question:string,scopes:string[],context:string):Promise<Retrieval|null>{
 if(!scopes.length||question.length>300||question.includes('\n'))return null;
 const bankMatch=bankIdentityExpiryHeading(question,context);
 const correction=identityCorrectionHeading(question,context);
 const notary=notarizedIdentityHeading(question,context);
 const identity=identityDocumentComparison(question,context);
 const estateNotary=scopes.includes('VN')&&scopes.length<3?estateNotarizationHeading(question,context):undefined;
 const alias=bankMatch?.key??correction??notary??identity??estateNotary;
 if(!alias&&!/[?？]\s*$/.test(question))return null;
 const key=alias??headingKey(question.replace(/？\s*$/,'?'));
 if(key.length<20)return null;
 const rows=(await pool.query(`SELECT k.*,j.indexed_revision FROM knowledge k
  JOIN lvd_rag_jobs j ON j.source_id=k.id AND j.status='ready' AND j.indexed_revision IS NOT NULL
  WHERE k.article_origin_id IS NOT NULL AND k.jurisdiction=ANY($2::enum_knowledge_jurisdiction[])
    AND k.entry_type='knowledge' AND k.approved AND k._status='published'
    AND k.effective_from<=now() AND k.review_due_at>now() AND (k.expires_at IS NULL OR k.expires_at>now())
    AND position($1 in lvd_question_key(regexp_replace(k.body,'<[^>]+>','','g')))>0
  ORDER BY k.id LIMIT 16`,[key,scopes])).rows as (Faq&{indexed_revision:string})[];
 const matches=rows.flatMap(source=>{
  if(!eligible(source)||faqRevision(source)!==source.indexed_revision||!validSourceURL(source))return [];
  const text=articleSection(source.body,heading=>headingKey(heading)===key);
  if(!text)return [];
  // The expiry subsection describes suspension. The same article explains
  // what to do with the replacement card in its conclusion.
  const update=bankMatch?.includeUpdate?articleSection(source.body,heading=>headingKey(heading)==='ket luan')?.split(/\n\s*\n/)
   .find(paragraph=>/\bsau khi cap doi the\b.*\bcap nhat thong tin voi ngan hang\b/.test(normalizeQuestion(paragraph))):undefined;
  if(bankMatch?.includeUpdate&&!update)return [];
  const excerpt=update||text;
  return excerpt.length<=MAX_EVIDENCE_CHARS?[{source,text:excerpt,direct: update||((correction||notary||identity||bankMatch?.direct)&&excerpt.length<=7000?excerpt:undefined)}]:[];
 });
 if(matches.length!==1)return null;
 const {source,text,direct}=matches[0];
 return {sources:[source],...(direct?{directExcerpt:direct}:{}),evidence:[{key:'source-'+source.id,sourceId:source.id,title:source.title,text,revision:source.indexed_revision,score:1}]};
}
export function findExactArticleSection(question:string,country:string,context=question){
 return exactArticleSection(question,sourceScopes(country,context),context);
}
function validSourceURL(source:Faq){
 try{const url=new URL(source.source_url);return url.protocol==='https:'&&!url.username&&!url.password;}catch{return false;}
}
type PreviousCitation={id:number;revision:string};

async function retrievePreviousSources(citations:readonly PreviousCitation[],scopes:string[]):Promise<Retrieval>{
 const sources:Faq[]=[],evidence:Evidence[]=[];
 if(!citations.length)return {sources,evidence};
 const verified=(await pool.query(`SELECT k.*,j.indexed_revision FROM knowledge k
  JOIN lvd_rag_jobs j ON j.source_id=k.id AND j.status='ready' AND j.indexed_revision IS NOT NULL
  WHERE k.id=ANY($1::int[]) AND k.jurisdiction=ANY($2::enum_knowledge_jurisdiction[])
   AND k.article_origin_id IS NOT NULL AND k.entry_type='knowledge' AND k.approved AND k._status='published'`,
 [citations.map(citation=>citation.id),scopes])).rows as (Faq&{indexed_revision:string})[];
 let remaining=MAX_EVIDENCE_CHARS;
 for(const source of verified){
  if(!eligible(source)||!validSourceURL(source)||faqRevision(source)!==source.indexed_revision)continue;
  const revision=new Date(source.updated_at).toISOString()+'#'+source.indexed_revision.slice(0,12);
  if(!citations.some(citation=>citation.id===source.id&&citation.revision===revision))continue;
  const text=faqBody(source);
  if(!text.trim()||text.length>remaining)continue;
  remaining-=text.length;
  sources.push(source);
  evidence.push({key:'source-'+source.id,sourceId:source.id,title:source.title,text,revision:source.indexed_revision,score:MIN_SCORE});
 }
 return {sources,evidence};
}
// A second lexical search is limited to clear public lookups. It uses the
// same approved and currently indexed rows as vector retrieval.
const commonTerms=new Set('hoi cho the nao nhung khong co ve va la tren trong tai cua voi khi neu khi nao mot cac ve dang da can hay viet nam duc o bi bang duoc nay do gi theo'.split(' '));
async function retrieveLexical(question:string,scopes:string[]):Promise<Retrieval>{
 const input=normalizeQuestion(retrievalText(question));
 const terms=[...new Set(input.match(/[a-z0-9]+/g)||[])].filter(term=>term.length>1&&!commonTerms.has(term)).slice(-24);
 if(terms.length<4)return {sources:[],evidence:[]};
 const rows=(await pool.query(`SELECT k.*,best.body AS matched_passage,j.indexed_revision FROM knowledge k
  JOIN lvd_rag_jobs j ON j.source_id=k.id AND j.status='ready' AND j.indexed_revision IS NOT NULL
  JOIN LATERAL (
    SELECT c.body, overlap.count FROM lvd_rag_chunks c
    CROSS JOIN LATERAL (
     SELECT count(*) AS count FROM unnest($1::text[]) AS term
     WHERE term=ANY(string_to_array(lvd_question_key(c.body),' '))
    ) overlap
    WHERE c.source_id=k.id AND c.revision=j.indexed_revision AND overlap.count >= $3
    ORDER BY overlap.count DESC,c.ordinal LIMIT 1
  ) best ON true
  WHERE k.jurisdiction=ANY($2::enum_knowledge_jurisdiction[]) AND k.article_origin_id IS NOT NULL
    AND k.entry_type='knowledge' AND k.approved AND k._status='published'
    AND k.effective_from<=now() AND k.review_due_at>now() AND (k.expires_at IS NULL OR k.expires_at>now())
  ORDER BY best.count DESC,k.id LIMIT 3`,
 [terms,scopes,Math.max(4,Math.ceil(terms.length*.4))])).rows as (Faq&{matched_passage:string;indexed_revision:string})[];
 const sources:Faq[]=[],evidence:Evidence[]=[];
 let remaining=MAX_EVIDENCE_CHARS;
 for(const source of rows){
  if(!eligible(source)||!validSourceURL(source)||faqRevision(source)!==source.indexed_revision)continue;
  const text=articleSectionForPassage(source.body,source.matched_passage)||faqBody(source);
  if(!text.trim()||text.length>remaining)continue;
  remaining-=text.length;
  sources.push(source);
  evidence.push({key:'source-'+source.id,sourceId:source.id,title:source.title,text,revision:source.indexed_revision,score:MIN_SCORE});
 }
 return {sources,evidence};
}
export async function retrieve(question:string,country:string,connection:Values,previous:readonly PreviousCitation[]=[],publicLookup=false):Promise<Retrieval>{
 const scopes=sourceScopes(country,question);
 if(!scopes.length)return {sources:[],evidence:[]};
 const exact=await findExactArticleSection(question,country);
 if(exact)return exact;
 const hits=await searchVectors(await embed(retrievalText(question),'RETRIEVAL_QUERY',connection),scopes);
 const fallback=async()=>{
  const prior=await retrievePreviousSources(previous,scopes);
  return prior.evidence.length||!publicLookup?prior:retrieveLexical(question,scopes);
 };
 if(!hits.length)return fallback();
 const rows=(await pool.query("SELECT k.*,c.id AS point_id,c.body AS matched_passage,c.revision AS indexed_revision FROM lvd_rag_chunks c JOIN knowledge k ON k.id=c.source_id JOIN lvd_rag_jobs j ON j.source_id=k.id AND j.status='ready' AND j.indexed_revision=c.revision WHERE c.id=ANY($1::uuid[]) AND k.jurisdiction=ANY($2::enum_knowledge_jurisdiction[]) AND k.entry_type='knowledge' AND k.approved AND k._status='published' AND k.effective_from<=now() AND k.review_due_at>now() AND (k.expires_at IS NULL OR k.expires_at>now())",[hits.map(h=>h.id),scopes])).rows;
 const sources:Faq[]=[],evidence:Evidence[]=[];
 let remainingChars=MAX_EVIDENCE_CHARS;
 for(const hit of hits){
  const source=rows.find(r=>r.point_id===hit.id) as (Faq&{indexed_revision:string;matched_passage?:string})|undefined;
  if(!source||!eligible(source)||faqRevision(source)!==source.indexed_revision||hit.score<MIN_SCORE||sources.some(s=>s.id===source.id))continue;
  if(!validSourceURL(source))continue;
  // Keep the entire matching section when the hit maps to it unambiguously.
  const text=(source.matched_passage&&articleSectionForPassage(source.body,source.matched_passage))||faqBody(source);if(!text.trim()||text.length>remainingChars)continue;
  remainingChars-=text.length;
  sources.push(source);evidence.push({key:'source-'+source.id,sourceId:source.id,title:source.title,text,revision:source.indexed_revision,score:hit.score});
  if(sources.length===3)break;
 }
 return evidence.length?{sources,evidence}:fallback();
}
