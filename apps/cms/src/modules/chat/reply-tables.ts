import {eligible,faqRevision,type Faq} from '../assistant/faq';
import {articleTables} from '../content/article-body';
import {pool} from '../shared/db';
import type {ReplyTable} from './contracts';

type MessageRow={id:number|string;role:string;body:string;metadata?:{kind?:string;sources?:{id:number;revision?:string}[]}};

export async function replyTablesForMessages(messages:MessageRow[]){
 const candidates=messages.filter(message=>message.role==='assistant'&&message.metadata?.kind==='ai'&&/[^\n]\s{2,}[^\n]/.test(message.body));
 const ids=[...new Set(candidates.flatMap(message=>message.metadata?.sources?.map(source=>source.id)||[]))]
  .filter(id=>Number.isSafeInteger(id)&&id>0);
 const result=new Map<MessageRow['id'],ReplyTable[]>();
 if(!ids.length)return result;
 const sources=(await pool.query('SELECT * FROM knowledge WHERE id=ANY($1::int[]) AND article_origin_id IS NOT NULL',[ids])).rows as Faq[];
 const tables=new Map(sources.filter(eligible).map(source=>[source.id,{
  revision:new Date(source.updated_at).toISOString()+'#'+faqRevision(source).slice(0,12),
  tables:articleTables(source.body),
 }]));
 for(const message of candidates){
  const matches=(message.metadata?.sources||[]).flatMap(citation=>{
   const source=tables.get(citation.id);
   if(!source||source.revision!==citation.revision)return [];
   return source.tables.flatMap(table=>{
    const start=message.body.indexOf(table.text);
    if(start<0||message.body.indexOf(table.text,start+1)>=0)return [];
    return [{start,end:start+table.text.length,rows:table.rows}];
   });
  }).sort((a,b)=>a.start-b.start);
  const nonOverlapping=matches.filter((table,index)=>index===0||table.start>=matches[index-1].end);
  if(nonOverlapping.length)result.set(message.id,nonOverlapping);
 }
 return result;
}
