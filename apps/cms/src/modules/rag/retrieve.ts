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
 const expiredBankID=/\b(?:can cuoc|giay to tuy than|cccd)\b/.test(full)
  &&/\b(?:qua han|het han|het hieu luc)\b/.test(full)&&/\b(?:tai khoan|ngan hang)\b/.test(full);
 const asksEffects=/\b(?:qua han|het han|het hieu luc)\b/.test(latest)&&/\b(?:anh huong|giao dich|rut tien|tai khoan|bi khoa)\b/.test(latest);
 const asksUpdate=/\b(?:the moi|the thay the|can cuoc moi|cccd moi)\b/.test(latest)&&/\b(?:cap nhat|giao dich lai|rut tien lai|buoc tiep theo)\b/.test(latest);
 if(expiredBankID&&(asksEffects||asksUpdate))return {key:headingKey('Khi giấy tờ tùy thân hết hạn trong lúc đang sử dụng tài khoản'),includeUpdate:asksUpdate};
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
async function exactArticleSection(question:string,scopes:string[],context:string):Promise<Retrieval|null>{
 if(!/[?？]\s*$/.test(question)||question.length>300||question.includes('\n'))return null;
 const bankMatch=bankIdentityExpiryHeading(question,context);
 const correction=identityCorrectionHeading(question,context);
 const key=bankMatch?.key??correction??headingKey(question.replace(/？\s*$/,'?'));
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
  return excerpt.length<=MAX_EVIDENCE_CHARS?[{source,text:excerpt,direct: update||(correction&&excerpt.length<=7000?excerpt:undefined)}]:[];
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
export async function retrieve(question:string,country:string,connection:Values):Promise<Retrieval>{
 const scopes=sourceScopes(country,question);
 const exact=await findExactArticleSection(question,country);
 if(exact)return exact;
 const hits=await searchVectors(await embed(retrievalText(question),'RETRIEVAL_QUERY',connection),scopes);
 if(!hits.length)return {evidence:[],sources:[]};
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
 return {sources,evidence};
}
