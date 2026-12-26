// Server-use only: the editor keeps HTML in the existing string field; unmarked
// records remain literal legacy text, including text which happens to look like HTML.
import sanitizeHtml from 'sanitize-html';
import {compile} from 'html-to-text';
import {permalink} from '../taxonomy/slug';

const marker='<div data-lvd-richtext="1">';
const richStart=/^\s*<div\s+data-lvd-richtext=(?:"1"|'1')\s*>/i;
const text=(body:unknown)=>typeof body==='string'?body:'';

export function isRichBody(body:unknown):body is string{
 return typeof body==='string'&&richStart.test(body);
}

function safeURL(value:unknown){
 if(typeof value!=='string')return '';
 const url=value.trim();
 // Browsers normalize backslashes/control characters in URLs. Reject those
 // before parsing so an apparent site-relative path cannot become another host.
 if(!url||/[\\\u0000-\u0020\u007f]/.test(url))return '';
 if(url.startsWith('/')&&!url.startsWith('//'))return url;
 if(!/^https?:\/\//i.test(url))return '';
 try{
  const parsed=new URL(url);
  return ['https:','http:'].includes(parsed.protocol)&&!parsed.username&&!parsed.password?url:'';
 }catch{return '';}
}

function boundedInteger(value:unknown,max:number){
 if(typeof value!=='string'||!/^\d{1,6}$/.test(value))return '';
 const number=Number(value);
 return number>=1&&number<=max?String(number):'';
}

const options:sanitizeHtml.IOptions={
 allowedTags:['pre','code','h2','h3','h4','h5','h6','p','br','strong','b','em','i','u','s','blockquote','ul','ol','li','hr','a','img','table','tbody','thead','tr','th','td','span'],
 allowedAttributes:{
  h2:['style'],h3:['style'],h4:['style'],h5:['style'],h6:['style'],p:['style'],span:['style'],
  a:['href','title','target','rel'],
  img:['src','alt','title','width','height','loading','decoding'],
  ol:['start'],th:['colspan','rowspan','colwidth','style'],td:['colspan','rowspan','colwidth','style'],
 },
 allowedStyles:{'*':{'text-align':[/^(?:left|center|right|justify)$/],'color':[/^#(?:[a-f\d]{3}|[a-f\d]{6})$/i]}},
 allowedSchemes:['http','https'],allowProtocolRelative:false,
 allowedSchemesAppliedToAttributes:['href','src'],
 disallowedTagsMode:'discard',
 nonTextTags:['script','style','textarea','option','iframe','object','embed','svg','math','template','noscript'],
 nestingLimit:40,
 transformTags:{
  a:(_tag,attributes)=>{
   const attribs:Record<string,string>={},href=safeURL(attributes.href);
   if(attributes.title)attribs.title=attributes.title;
   if(href){
    attribs.href=href;
    if(attributes.target==='_blank'){attribs.target='_blank';attribs.rel='noopener noreferrer';}
   }
   return {tagName:'a',attribs};
  },
  img:(_tag,attributes)=>{
   const attribs:Record<string,string>={},src=safeURL(attributes.src);
   if(src)attribs.src=src;
   for(const name of ['alt','title'])if(attributes[name])attribs[name]=attributes[name];
   for(const name of ['width','height']){const value=boundedInteger(attributes[name],4096);if(value)attribs[name]=value;}
   attribs.loading='lazy';attribs.decoding='async';
   return {tagName:'img',attribs};
  },
  '*':(tagName,attributes)=>{
   const attribs={...attributes};
   if(tagName==='td'||tagName==='th'){
    for(const name of ['colspan','rowspan']){
     const value=boundedInteger(attribs[name],50);delete attribs[name];if(value)attribs[name]=value;
    }
    const widths=attribs.colwidth?.split(',');
    if(widths&&(widths.length!==Number(attribs.colspan||1)||!widths.every(width=>width==='0'||boundedInteger(width,100000))))delete attribs.colwidth;
   }
   if(tagName==='ol'){const value=boundedInteger(attribs.start,100000);delete attribs.start;if(value)attribs.start=value;}
   return {tagName,attribs};
  },
 },
 exclusiveFilter:frame=>frame.tag==='img'&&!frame.attribs.src,
};

const cleanHTML=(body:string)=>sanitizeHtml(body.trim(),options).trim();
const escapeHTML=(body:string)=>body.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
function legacyHTML(body:string){
 if(!body)return '';
 return body.replace(/\r\n?/g,'\n').split(/\n[\t ]*\n/).map(paragraph=>'<p>'+escapeHTML(paragraph).replaceAll('\n','<br />')+'</p>').join('');
}

/** Safe inner HTML for Tiptap, without the storage-only wrapper. */
export function editorHTML(body:unknown){
 return isRichBody(body)?cleanHTML(body):legacyHTML(text(body));
}

/** Keep old records unchanged; newly marked content has one canonical wrapper. */
export function sanitizeArticleBody(body:unknown){
 return isRichBody(body)?marker+cleanHTML(body)+'</div>':text(body);
}

const plainText=compile({
 wordwrap:false,
 selectors:[
  {selector:'a',format:'inline'},
  {selector:'img',format:'skip'},
  {selector:'h2',options:{uppercase:false}},
  {selector:'h3',options:{uppercase:false}},
  {selector:'h4',options:{uppercase:false}},
  {selector:'table',format:'dataTable',options:{uppercaseHeaderCells:false,colSpacing:2,rowSpacing:0}},
 ],
});

/** Stable paragraph text shared by RAG, exact quotes, summaries and metadata. */
export function articleText(body:unknown){
 return isRichBody(body)?plainText(cleanHTML(body)).replace(/\r\n?/g,'\n').trim():text(body);
}

/** Safe HTML for the public renderer; unmarked markup is displayed literally. */
export function articleHTML(body:unknown){
 return isRichBody(body)?sanitizeArticleBody(body):legacyHTML(text(body));
}

// Run after sanitization so only genuine headings can become navigation targets.
export function articleOutline(body: unknown) {
 const headings: {id:string; label:string; level:number}[]=[];
 const used=new Set<string>();
 const html=articleHTML(body).replace(/<h([2-6])([^>]*)>([\s\S]*?)<\/h\1>/g,(heading,level,attributes,content)=>{
  const label=plainText(content).replace(/\s+/g,' ').trim();
  if(!label)return heading;
  const base='muc-'+(permalink(label)||'noi-dung');
  let id=base;
  for(let suffix=2;used.has(id);suffix++)id=base+'-'+suffix;
  used.add(id);
  headings.push({id,label,level:Number(level)});
  return `<h${level}${attributes} id="${id}">${content}</h${level}>`;
 });
 return {html,headings};
}

/** An exact heading and all its descendants, bounded by the next peer or ancestor. */
export function articleSection(body:unknown,matches:(heading:string)=>boolean){
 if(!isRichBody(body))return null;
 const html=cleanHTML(body);
 const headings=[...html.matchAll(/<h([2-6])(?:\s[^>]*)?>([\s\S]*?)<\/h\1>/g)];
 const matching=headings.filter(heading=>matches(plainText(heading[2])));
 if(matching.length!==1)return null;
 const heading=matching[0],start=heading.index+heading[0].length;
 const end=headings.find(next=>next.index>=start&&Number(next[1])<=Number(heading[1]))?.index;
 return plainText(html.slice(start,end)).replace(/\r\n?/g,'\n').trim()||null;
}

// A vector hit can start or end mid-paragraph. Locate it in the complete
// top-level section so the answer still has that section's qualifications.
export function articleSectionForPassage(body:unknown,passage:string){
 if(!isRichBody(body))return null;
 const html=cleanHTML(body);
 const headings=[...html.matchAll(/<h([2-6])(?:\s[^>]*)?>([\s\S]*?)<\/h\1>/g)];
 if(!headings.length)return null;
 const level=Math.min(...headings.map(heading=>Number(heading[1])));
 const boundaries=headings.filter(heading=>Number(heading[1])===level);
 const normalize=(value:string)=>value.replace(/\s+/g,' ').trim();
 const hit=normalize(passage);
 const probeLength=96;
 if(hit.length<probeLength)return null;
 const anchors=[...new Set([0,Math.floor((hit.length-probeLength)/2),hit.length-probeLength]
  .map(offset=>hit.slice(offset,offset+probeLength)))];
 const matches=boundaries.flatMap((heading,index)=>{
  const section=plainText(html.slice(heading.index+heading[0].length,boundaries[index+1]?.index)).trim();
  const normalized=normalize(section);
  return anchors.filter(anchor=>normalized.includes(anchor)).length>anchors.length/2?[section]:[];
 });
 return matches.length===1?matches[0]:null;
}

export function articleTables(body:unknown){
 if(!isRichBody(body))return [];
 return [...cleanHTML(body).matchAll(/<table(?:\s[^>]*)?>[\s\S]*?<\/table>/g)].map(([table])=>({
  text:plainText(table).trim(),
  rows:[...table.matchAll(/<tr(?:\s[^>]*)?>([\s\S]*?)<\/tr>/g)].map(([,row])=>
   [...row.matchAll(/<(td|th)([^>]*)>([\s\S]*?)<\/\1>/g)].map(([,tag,attributes,content])=>({
    header:tag==='th',
    text:plainText(content).trim(),
    colSpan:Number(attributes.match(/\bcolspan="(\d+)"/)?.[1]||1),
    rowSpan:Number(attributes.match(/\browspan="(\d+)"/)?.[1]||1),
   }))),
 })).filter(table=>table.text&&table.rows.length&&table.rows.every(row=>row.length));
}
