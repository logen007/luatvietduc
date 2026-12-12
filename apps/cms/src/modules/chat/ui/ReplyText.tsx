"use client";
import {useLayoutEffect,useRef,useState} from 'react';
import type {ReplyTable} from '../contracts';

const readableText=(text:string)=>text.replace(/[ \t]*\[LIÊN KẾT:\s*[A-Z0-9]+(?:-[A-Z0-9]+)+\]/gi,'');

function AnswerParagraphs({text,grounded}:{text:string;grounded?:boolean}){
 return <>{text.split(/\n\n+/).filter(value=>value.trim()).map((paragraph,index)=>{
  const display=grounded?readableText(paragraph):paragraph;
  const tabular=grounded&&paragraph.split('\n').filter(line=>/\S {3,}\S/.test(line)).length>=2;
  return tabular?<pre key={index} className="chat-answer-table">{display}</pre>:<p key={index}>{display}</p>;
 })}</>;
}

/** Reveal new replies once; expose complete text to assistive technology. */
export function ReplyText({text,animate,grounded,tables}:{text:string;animate:boolean;grounded?:boolean;tables?:ReplyTable[]}){
 const formatted=Boolean(tables?.length);
 const [visible,setVisible]=useState(text.length),started=useRef(false),root=useRef<HTMLDivElement>(null),following=useRef(false);
 useLayoutEffect(()=>{
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  if(formatted||!animate||started.current||motion.matches||typeof Intl.Segmenter!=='function'){setVisible(text.length);return;}
  started.current=true;
  const segments=Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text));
  const duration=Math.min(2800,Math.max(180,segments.length*8));
  const log=root.current?.closest<HTMLElement>('.chat-log');
  const track=()=>{following.current=Boolean(log&&log.scrollHeight-log.scrollTop-log.clientHeight<120);};
  track();log?.addEventListener('scroll',track,{passive:true});
  let frame=0,start:number|undefined;
  const cleanup=()=>{cancelAnimationFrame(frame);log?.removeEventListener('scroll',track);motion.removeEventListener('change',reduced);};
  const reduced=()=>{if(motion.matches){cleanup();setVisible(text.length);}};
  const tick=(now:number)=>{
   start??=now;
   const count=Math.min(segments.length,Math.floor((now-start)/duration*segments.length));
   setVisible(count===segments.length?text.length:(segments[count]?.index??0));
   if(count<segments.length)frame=requestAnimationFrame(tick);else cleanup();
  };
  setVisible(0);frame=requestAnimationFrame(tick);motion.addEventListener('change',reduced);
  return cleanup;
 },[animate,text,formatted]);
 useLayoutEffect(()=>{
  if(visible>=text.length||!animate||!started.current||!following.current)return;
  const log=root.current?.closest<HTMLElement>('.chat-log');
  if(log){const previous=log.style.scrollBehavior;log.style.scrollBehavior='auto';log.scrollTop=log.scrollHeight;log.style.scrollBehavior=previous;}
 },[animate,text.length,visible]);
 if(formatted&&tables){
  let offset=0;
  return <div ref={root}>{tables.map(table=>{
   const before=text.slice(offset,table.start);
   offset=table.end;
   return <div key={table.start}>
    <AnswerParagraphs text={before} grounded={grounded}/>
    <div className="chat-answer-table" tabIndex={0}><table><tbody>{table.rows.map((row,index)=><tr key={index}>{row.map((cell,column)=>{
     const Cell=cell.header?'th':'td';
     return <Cell key={column} colSpan={cell.colSpan} rowSpan={cell.rowSpan}>{readableText(cell.text)}</Cell>;
    })}</tr>)}</tbody></table></div>
   </div>;
  })}<AnswerParagraphs text={text.slice(offset)} grounded={grounded}/></div>;
 }
 return <div ref={root} data-revealing={visible<text.length}>
  <span className="sr-only">{grounded?readableText(text):text}</span>
  <div aria-hidden="true"><AnswerParagraphs text={text.slice(0,visible)} grounded={grounded}/></div>
 </div>;
}
