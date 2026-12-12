import {eligible,faqRevision,type Faq} from '../assistant/faq';
import {articleTables} from '../content/article-body';
import {pool} from '../shared/db';
import type {ReplyTable} from './contracts';

type MessageRow={id:number|string;role:string;body:string;metadata?:{kind?:string;sources?:{id:number;revision?:string}[]}};

// Exact excerpts can lose their spacing and internal editorial placeholders
// before storage. Compare visible words, then use original message offsets.
function visibleTokens(text:string){
 return [...text.matchAll(/\[LIÊN KẾT:\s*[A-Z0-9]+(?:-[A-Z0-9]+)+\]|\S+/gi)]
  .filter(token=>!/^\[LIÊN KẾT:/i.test(token[0]));
}

export async function replyTablesForMessages(messages:MessageRow[]){
 const candidates=messages.filter(message=>message.role==='assistant'&&message.metadata?.kind==='ai');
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
  const tokens=visibleTokens(message.body);
  const normalized=tokens.map(token=>token[0]).join(' ');
  const offsets=new Map<number,number>();
  let offset=0;
  for(const [index,token] of tokens.entries()){
   offsets.set(offset,index);
   offset+=token[0].length+1;
  }
  const matches=(message.metadata?.sources||[]).flatMap(citation=>{
   const source=tables.get(citation.id);
   if(!source||source.revision!==citation.revision)return [];
   return source.tables.flatMap(table=>{
    const tableTokens=visibleTokens(table.text);
    const needle=tableTokens.map(token=>token[0]).join(' ');
    if(!needle)return [];
    const match=(' '+normalized+' ').indexOf(' '+needle+' ');
    const first=offsets.get(match);
    if(first===undefined||(' '+normalized+' ').indexOf(' '+needle+' ',match+1)>=0)return [];
    const last=tokens[first+tableTokens.length-1];
    return [{start:tokens[first].index,end:last.index+last[0].length,rows:table.rows}];
   });
  }).sort((a,b)=>a.start-b.start);
  const nonOverlapping=matches.filter((table,index)=>index===0||table.start>=matches[index-1].end);
  if(nonOverlapping.length)result.set(message.id,nonOverlapping);
 }
 return result;
}
