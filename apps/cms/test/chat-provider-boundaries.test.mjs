import test from 'node:test';
import assert from 'node:assert/strict';
import {selectPassages,embed} from '../src/modules/rag/provider.ts';
import {formatFaq} from '../src/modules/assistant/format.ts';
import {pool} from '../src/modules/shared/db.ts';
import {DIMENSIONS} from '../src/modules/rag/core.ts';
import {QuickReplies} from '../src/modules/quick-replies/collection.ts';
import {findExactArticleSection,retrieve} from '../src/modules/rag/retrieve.ts';
import {faqRevision} from '../src/modules/assistant/faq.ts';

const connection={apiKey:'synthetic-mock-only-key',model:'synthetic-model'};
const evidence=[{key:'source-1',sourceId:1,title:'Synthetic approved source',text:'Synthetic approved answer for this question.\n\nSynthetic mandatory exception must remain.',revision:'approved-revision',score:0.95,customerRecord:'PRIVATE-FIELD-MUST-NOT-LEAVE',objectKey:'PRIVATE-OBJECT-KEY'}];
const selection={kind:'answer',passages:evidence[0].text.split('\n\n').map(quote=>({key:'source-1',quote}))};
const indexedSelection={kind:'answer',passages:selection.passages.map(({key},paragraphIndex)=>({key,paragraphIndex}))};
const generated=(value,finishReason='STOP')=>({candidates:[{finishReason,content:{parts:[{text:JSON.stringify(value)}]}}]});

test('mocked RAG request includes only the consented question and whitelisted evidence; rules remain instructions',async t=>{
 let calls=0;
 const rule={id:8,title:'Synthetic policy',body:'Handoff when approved sources conflict.'};
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  calls++;assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/models/synthetic-model:generateContent');
  assert.equal(options.redirect,'error');assert.equal(options.headers['x-goog-api-key'],connection.apiKey);assert.ok(options.signal instanceof AbortSignal);
  const body=JSON.parse(options.body),instruction=body.systemInstruction.parts[0].text,prompt=JSON.parse(body.contents[0].parts[0].text);
  assert.deepEqual(prompt,{question:'Synthetic consented question',sources:[{key:'source-1',title:evidence[0].title,paragraphs:evidence[0].text.split('\n\n')}]});
  assert.ok(instruction.includes(rule.body));assert.ok(!body.contents[0].parts[0].text.includes(rule.body));
  assert.ok(!options.body.includes('PRIVATE-'));assert.equal(body.generationConfig.maxOutputTokens,2000);
  return Response.json(generated(indexedSelection));
 });
 assert.deepEqual(await selectPassages('Synthetic consented question',evidence,connection,99999,[rule]),selection);assert.equal(calls,1);
});

test('provider quotas and outages fail once without exposing response diagnostics or automatic retry',async t=>{
 for(const status of [401,403,429,500,503]){
  let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;return new Response('SYNTHETIC-PRIVATE-UPSTREAM-DIAGNOSTICS',{status});});
  await assert.rejects(selectPassages('Synthetic question',evidence,connection,700),error=>error.message===(status===429?'Provider quota':'Provider unavailable')&&!error.message.includes('PRIVATE'));
  assert.equal(calls,1);t.mock.restoreAll();
 }
});

test('malformed, truncated, invented and incomplete model answers fail closed before becoming chat text',async t=>{
 for(const response of [null,{},generated(selection,'MAX_TOKENS'),generated({kind:'answer',passages:[]}),generated({kind:'answer',passages:[{key:'source-1',paragraphIndex:99}]}),generated({kind:'answer',passages:[{key:'source-1',quote:'Invented unsupported legal conclusion.'}]}),generated({kind:'answer',passages:[{key:'source-1',quote:'approved answer'}]})]){
  let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;return Response.json(response);});
  await assert.rejects(selectPassages('Synthetic question',evidence,connection,700));assert.equal(calls,1);t.mock.restoreAll();
 }
});

test('explicit handoff and country clarification discard unsolicited generated answer fields',async t=>{
 for(const kind of ['handoff','clarify-country']){
  t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind,answer:'Invented legal claim must not become a response.',passages:selection.passages})));
  assert.deepEqual(await selectPassages('Synthetic question',evidence,connection,700),{kind});t.mock.restoreAll();
 }
});

test('mocked document embedding sends only explicit content and rejects malformed vectors',async t=>{
 const values=Array.from({length:DIMENSIONS},(_,index)=>index===0?1:0);let calls=0;
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  calls++;assert.ok(url.endsWith(':embedContent'));assert.equal(options.redirect,'error');
  const body=JSON.parse(options.body);assert.deepEqual(body.content,{parts:[{text:'Synthetic approved document'}]});assert.equal(body.title,'Synthetic public title');assert.equal(body.taskType,'RETRIEVAL_DOCUMENT');assert.equal(body.outputDimensionality,DIMENSIONS);
  return Response.json({embedding:{values}});
 });
 assert.deepEqual(await embed('Synthetic approved document','RETRIEVAL_DOCUMENT',connection,'Synthetic public title'),values);assert.equal(calls,1);
 t.mock.restoreAll();t.mock.method(globalThis,'fetch',async()=>Response.json({embedding:{values:[1]}}));
 await assert.rejects(embed('Synthetic query','RETRIEVAL_QUERY',connection),/Invalid embedding/);
});

test('native retrieval rejects malformed vector HTTP hits before loading any approved source rows',async t=>{
 const point='11111111-2222-4333-8444-555555555555',source={id:41,title:'Synthetic approved source',body:'Synthetic approved answer with its complete conditions.',question_aliases:null,jurisdiction:'BOTH',source_url:'https://example.invalid/approved',updated_at:new Date('2026-11-01'),effective_from:new Date('2020-01-01'),review_due_at:new Date('2030-01-01'),expires_at:null,approved:true,_status:'published',entry_type:'knowledge'};
 const row={...source,point_id:point,indexed_revision:faqRevision(source)},values=Array.from({length:DIMENSIONS},(_,index)=>index===0?1:0);
 for(const hits of [[{id:point}],[{id:point,score:'0.99'}],[{id:41,score:0.99}],[{id:'invalid-point',score:0.99}]]){
  let queries=0,calls=0;
  t.mock.method(pool,'query',async()=>{queries++;return {rows:[row]};});
  t.mock.method(globalThis,'fetch',async url=>{calls++;if(url.endsWith(':embedContent'))return Response.json({embedding:{values}});assert.ok(url.startsWith('http://vectors:6333/collections/'));return Response.json({result:{points:hits}});});
  await assert.rejects(retrieve('Synthetic consented question','BOTH',connection),/Vector index unavailable/);
  assert.equal(queries,0,'Malformed remote scores/IDs must not be promoted through otherwise valid SQL source rows');assert.equal(calls,2,'No hidden vector or provider retry');t.mock.restoreAll();
 }
 let queries=0;
 t.mock.method(pool,'query',async sql=>{queries++;assert.match(sql,/lvd_rag_chunks/);return {rows:[row]};});
 t.mock.method(globalThis,'fetch',async url=>url.endsWith(':embedContent')?Response.json({embedding:{values}}):Response.json({result:{points:[{id:point,score:0.9}]}}));
 const found=await retrieve('Synthetic consented question','BOTH',connection);assert.equal(queries,1);assert.equal(found.sources[0].id,source.id);assert.equal(found.evidence[0].score,0.9);
});

test('a copied article heading uses its verified section without depending on vector similarity',async t=>{
 const question='Khi nào người Việt tại Đức là cá nhân cư trú về thuế tại Việt Nam?';
 const introduction='Đoạn mở đầu không thuộc đề mục được hỏi.';
 const answer='Văn bản đã duyệt trong đề mục được hỏi.';
 const exception='Ngoại lệ trong tiểu mục được giữ nguyên để kiểm tra.';
 const unrelated='Ngoại lệ của đề mục kế tiếp không thuộc câu hỏi.';
 const source={id:41,title:'Bài viết đã duyệt',body:`<div data-lvd-richtext="1"><p>${introduction}</p><h2>1. <strong>${question}</strong></h2><p>${answer}</p><h3>1.1. Tiểu mục</h3><p>${exception}</p><h2>2. Vấn đề khác</h2><p>${unrelated}</p></div>`,question_aliases:null,jurisdiction:'VN',source_url:'https://example.invalid/approved',updated_at:new Date('2026-11-01'),effective_from:new Date('2020-01-01'),review_due_at:new Date('2099-01-01'),expires_at:null,approved:true,_status:'published',entry_type:'knowledge',article_origin_id:4};
 const row={...source,indexed_revision:faqRevision(source)};
 t.mock.method(pool,'query',async(sql,args)=>{
  assert.match(sql,/j.status='ready'/);
  assert.match(sql,/k.approved/);
  assert.deepEqual(args[1],['VN','DE','BOTH']);
  return {rows:[row]};
 });
 t.mock.method(globalThis,'fetch',async()=>assert.fail('An exact indexed heading does not require vector search'));
 const result=await retrieve(question,'BOTH',connection);
 assert.deepEqual(result.sources,[row]);
 const [evidence]=result.evidence;
 assert.ok(evidence.text.includes(answer)&&evidence.text.includes(exception));
 assert.ok(!evidence.text.includes(introduction)&&!evidence.text.includes(unrelated));
});

test('bank ID expiry paraphrases and contextual follow-ups use the same approved subsection',async t=>{
 const heading='Khi giấy tờ tùy thân hết hạn trong lúc đang sử dụng tài khoản';
 const body='Ngân hàng yêu cầu cập nhật giấy tờ tùy thân còn hiệu lực.';
 const update='Sau khi cấp đổi thẻ, bạn nên cập nhật thông tin với ngân hàng.';
 const source={id:42,title:'Giấy tờ khi giao dịch',body:`<div data-lvd-richtext="1"><h3>3.2. ${heading}</h3><p>${body}</p><h2>Kết luận</h2><p>${update}</p></div>`,question_aliases:null,jurisdiction:'VN',source_url:'https://example.invalid/bank',updated_at:new Date('2026-11-01'),effective_from:new Date('2020-01-01'),review_due_at:new Date('2099-01-01'),expires_at:null,approved:true,_status:'published',entry_type:'knowledge',article_origin_id:4};
 t.mock.method(pool,'query',async(_sql,[key])=>({rows:key==='khi giay to tuy than het han trong luc dang su dung tai khoan'?[{...source,indexed_revision:faqRevision(source)}]:[]}));
 const first='Ở Việt Nam, thẻ căn cước hết hạn thì tài khoản ngân hàng đang dùng có bị ảnh hưởng không?';
 const next='Có thẻ mới rồi thì cần làm gì để giao dịch lại?';
 assert.equal((await findExactArticleSection(first,'VN')).evidence[0].text,body);
 assert.equal((await findExactArticleSection(next,'VN',`Hội thoại trước:\n${first}\nCâu hỏi tiếp: ${next}`)).directExcerpt,update);
 assert.equal(await findExactArticleSection(next,'VN'),null);
 const paraphrase='Ở Việt Nam, căn cước quá hạn thì tiền trong tài khoản có bị khóa luôn không?';
 const shortFollowup='Thẻ thay thế đã có rồi, bước tiếp theo với ngân hàng là gì?';
 assert.equal((await findExactArticleSection(paraphrase,'VN')).evidence[0].text,body);
 assert.equal((await findExactArticleSection(shortFollowup,'VN',`Hội thoại trước:\n${paraphrase}\nCâu hỏi tiếp: ${shortFollowup}`)).directExcerpt,update);
 const notice='Ngân hàng có báo trước khi giấy tờ trong hồ sơ sắp hết hạn không?';
 assert.equal((await findExactArticleSection('Tôi chưa cần gặp chuyên viên, chỉ muốn hiểu vì sao căn cước hết hạn ảnh hưởng giao dịch ngân hàng ở Việt Nam.','VN')).evidence[0].text,body);
 assert.equal((await findExactArticleSection(notice,'VN')).directExcerpt,body);
 const suspend='Trong thời gian giấy tờ hết hạn, những giao dịch nào bị dừng?';
 assert.equal((await findExactArticleSection(suspend,'VN',`Hội thoại trước:\n${notice}\nCâu hỏi tiếp: ${suspend}`)).directExcerpt,body);
 const electronic='Đã có căn cước còn hạn thì chuyển tiền qua ứng dụng ngân hàng có cần đối chiếu gì nữa không?';
 const atm='Còn rút bằng thẻ vật lý ở máy ATM?';
 assert.equal((await findExactArticleSection(electronic,'VN')).directExcerpt,body);
 assert.equal((await findExactArticleSection(atm,'VN',`Hội thoại trước:\n${electronic}\nCâu hỏi tiếp: ${atm}`)).directExcerpt,body);

});

test('identity correction follow-up uses the approved card subsection with its qualifications',async t=>{
 const heading='Điều chỉnh thông tin và cấp đổi thẻ căn cước';
 const body='Nộp tại cơ quan tiếp nhận có thẩm quyền nếu đã triển khai.';
 const source={id:43,title:'Giấy tờ không khớp',body:`<div data-lvd-richtext="1"><h3>4.1. ${heading}</h3><p>${body}</p></div>`,question_aliases:null,jurisdiction:'VN',source_url:'https://example.invalid/identity',updated_at:new Date('2026-11-01'),effective_from:new Date('2020-01-01'),review_due_at:new Date('2099-01-01'),expires_at:null,approved:true,_status:'published',entry_type:'knowledge',article_origin_id:7};
 t.mock.method(pool,'query',async(_sql,[key])=>({rows:key==='dieu chinh thong tin va cap doi the can cuoc'?[{...source,indexed_revision:faqRevision(source)}]:[]}));
 const next='Nếu giấy khai sinh đúng thì sửa thông tin trên thẻ ở đâu?';
 const context=`Hội thoại trước:\nNăm sinh trên căn cước và giấy khai sinh khác nhau.\nCâu hỏi tiếp: ${next}`;
 assert.equal((await findExactArticleSection(next,'VN',context)).directExcerpt,body);
 assert.equal(await findExactArticleSection(next,'VN'),null);
});

test('a follow-up can recover its previous published article only at the cited revision',async t=>{
 const source={id:52,title:'Hồ sơ đã duyệt',body:'Synthetic approved passage from the same conversation topic.',question_aliases:null,jurisdiction:'VN',source_url:'https://example.invalid/source',updated_at:new Date('2026-11-01'),effective_from:new Date('2020-01-01'),review_due_at:new Date('2099-01-01'),expires_at:null,approved:true,_status:'published',entry_type:'knowledge',article_origin_id:8};
 const indexed_revision=faqRevision(source),revision=source.updated_at.toISOString()+'#'+indexed_revision.slice(0,12);
 const values=Array.from({length:DIMENSIONS},(_,index)=>index===0?1:0);
 t.mock.method(globalThis,'fetch',async url=>url.endsWith(':embedContent')?Response.json({embedding:{values}}):Response.json({result:{points:[]}}));
 t.mock.method(pool,'query',async(sql,args)=>{
  assert.match(sql,/j.status='ready'/);
  assert.deepEqual(args,[[52],['VN','BOTH']]);
  return {rows:[{...source,indexed_revision}]};
 });
 const followup='Hội thoại trước:\nQuy trình tại Việt Nam.\nCâu hỏi tiếp: Cần chuẩn bị giấy tờ nào?';
 assert.equal((await retrieve(followup,'VN',connection,[{id:52,revision}])).evidence[0].text,source.body);
 assert.equal((await retrieve(followup,'VN',connection,[{id:52,revision:'stale'}])).evidence.length,0);
 assert.equal((await retrieve(followup,'VN',connection)).evidence.length,0);
});

test('a contextual electronic ID question retains both date-dependent notary rules',async t=>{
 const heading='Công chứng hợp đồng mua bán, ủy quyền cần xuất trình giấy tờ tùy thân nào?';
 const current='Quy định hiện hành về giấy tờ tùy thân.';
 const later='Quy định mới áp dụng từ ngày có hiệu lực.';
 const source={id:53,title:'Giấy tờ khi công chứng',body:`<div data-lvd-richtext="1"><h2>4. ${heading}</h2><h3>4.1. Hiện hành</h3><p>${current}</p><h3>4.2. Thay đổi</h3><p>${later}</p></div>`,question_aliases:null,jurisdiction:'VN',source_url:'https://example.invalid/notary',updated_at:new Date('2026-11-01'),effective_from:new Date('2020-01-01'),review_due_at:new Date('2099-01-01'),expires_at:null,approved:true,_status:'published',entry_type:'knowledge',article_origin_id:9};
 const fallback='dinh danh dien tu duoc tinh den the nao';
 t.mock.method(pool,'query',async(_sql,[key])=>({rows:key===fallback?[]:[{...source,indexed_revision:faqRevision(source)}]}));
 const next='Định danh điện tử được tính đến thế nào?';
 const context=`Hội thoại trước:\nMang giấy tờ gì khi đi công chứng hợp đồng mua bán tại Việt Nam?\nCâu hỏi tiếp: ${next}`;
 const found=await findExactArticleSection(next,'VN',context);
 assert.ok(found.directExcerpt.includes(current)&&found.directExcerpt.includes(later));
 assert.equal(await findExactArticleSection(next,'VN'),null);
});

test('a public lookup can recover strong term matches but never a stale approved index revision',async t=>{
 const heading='Tiền lương trong và ngoài Việt Nam';
 const body='Synthetic approved paragraph about cross-border wages and income tax.';
 const article={id:54,title:'Thuế tiền lương',body:`<div data-lvd-richtext="1"><h2>${heading}</h2><p>${body}</p></div>`,question_aliases:null,jurisdiction:'VN',source_url:'https://example.invalid/tax',updated_at:new Date('2026-11-01'),effective_from:new Date('2020-01-01'),review_due_at:new Date('2099-01-01'),expires_at:null,approved:true,_status:'published',entry_type:'knowledge',article_origin_id:10};
 const values=Array.from({length:DIMENSIONS},(_,index)=>index===0?1:0);
 t.mock.method(globalThis,'fetch',async url=>url.endsWith(':embedContent')?Response.json({embedding:{values}}):Response.json({result:{points:[]}}));
 let checked=0,revision=faqRevision(article);
 t.mock.method(pool,'query',async(sql,args)=>{
  if(sql.includes('position($1'))return {rows:[]};
  checked++;
  assert.match(sql,/c.revision=j.indexed_revision/);
  assert.deepEqual(args[1],['VN','BOTH']);
  assert.ok(args[0].includes('thue')&&args[2]>=4);
  return {rows:[{...article,matched_passage:body,indexed_revision:revision}]};
 });
 const question='Ở Việt Nam, cá nhân cư trú tính thuế tiền lương phát sinh ngoài lãnh thổ?';
 assert.deepEqual((await retrieve(question,'VN',connection)).evidence,[]);
 assert.equal(checked,0);
 assert.ok((await retrieve(question,'VN',connection,[],true)).evidence[0].text.includes(body));
 revision='stale';
 assert.equal((await retrieve(question,'VN',connection,[],true)).evidence.length,0);
});

test('questions about birthplace and passport correction select distinct approved sections',async t=>{
 const compare='Synthetic approved comparison between birthplace and registration place.';
 const passport='Synthetic approved guidance for replacing a passport containing incorrect data.';
 const source={id:55,title:'Đối chiếu giấy tờ',body:`<div data-lvd-richtext="1"><h3>2.3. Những thông tin cần đối chiếu</h3><p>${compare}</p><h3>4.2. Đề nghị cấp hộ chiếu mới khi hộ chiếu ghi sai</h3><p>${passport}</p></div>`,question_aliases:null,jurisdiction:'BOTH',source_url:'https://example.invalid/identity',updated_at:new Date('2026-11-01'),effective_from:new Date('2020-01-01'),review_due_at:new Date('2099-01-01'),expires_at:null,approved:true,_status:'published',entry_type:'knowledge',article_origin_id:11};
 t.mock.method(pool,'query',async()=>({rows:[{...source,indexed_revision:faqRevision(source)}]}));
 const first='Hộ chiếu ghi nơi sinh khác mục nơi đăng ký khai sinh trên căn cước. Có phải có sai sót không?';
 const second='Cần đối chiếu hai mục với giấy nào?';
 assert.equal((await findExactArticleSection(first,'BOTH')).directExcerpt,compare);
 assert.equal((await findExactArticleSection(second,'BOTH',`Hội thoại trước:\n${first}\nCâu hỏi tiếp: ${second}`)).directExcerpt,compare);
 assert.equal(await findExactArticleSection(second,'BOTH'),null);
 assert.equal((await findExactArticleSection('Họ trên hộ chiếu Việt Nam bị ghi sai nhưng giấy khai sinh đúng. Làm thủ tục gì?','BOTH')).directExcerpt,passport);
});

test('estate notarization checklist and draft follow-up select the same approved subsection',async t=>{
 const checklist='Synthetic approved checklist for notarization and the exception if no draft exists.';
 const source={id:56,title:'Thừa kế theo di chúc',body:`<div data-lvd-richtext="1"><h3>3.2. Phân chia theo di chúc</h3><p>Other inheritance material.</p><h3>3.3. Công chứng văn bản phân chia di sản</h3><p>${checklist}</p></div>`,question_aliases:null,jurisdiction:'VN',source_url:'https://example.invalid/estate',updated_at:new Date('2026-11-01'),effective_from:new Date('2020-01-01'),review_due_at:new Date('2099-01-01'),expires_at:null,approved:true,_status:'published',entry_type:'knowledge',article_origin_id:12};
 t.mock.method(pool,'query',async(_sql,[key])=>{
  if(key!=='cong chung van ban phan chia di san')return {rows:[]};
  return {rows:[{...source,indexed_revision:faqRevision(source)}]};
 });
 const first='Muốn công chứng văn bản phân chia di sản tại Việt Nam cần giấy tờ gì?';
 const next='Nếu người yêu cầu chưa soạn dự thảo thì sao?';
 assert.equal((await findExactArticleSection(first,'BOTH')).evidence[0].text,checklist);
 assert.equal((await findExactArticleSection(next,'BOTH',`Hội thoại trước:\n${first}\nCâu hỏi tiếp: ${next}`)).evidence[0].text,checklist);
 assert.equal(await findExactArticleSection(next,'BOTH'),null);
});

test('retrieval keeps complete long approved articles within the total evidence budget',async t=>{
 const values=Array.from({length:DIMENSIONS},(_,index)=>index===0?1:0);
 const rows=[1,2,3].map(id=>{
  const body=('Synthetic approved paragraph with conditions.\n\n').repeat(475)+'Final exception for source '+id+'.';
  const source={id,title:'Synthetic long article '+id,body,question_aliases:null,jurisdiction:'BOTH',source_url:'https://example.invalid/article-'+id,updated_at:new Date('2026-11-01'),effective_from:new Date('2020-01-01'),review_due_at:new Date('2099-01-01'),expires_at:null,approved:true,_status:'published',entry_type:'knowledge',article_origin_id:id};
  assert.ok(body.length>16_000&&body.length<24_000);
  return {...source,point_id:'11111111-2222-4333-8444-55555555555'+id,indexed_revision:faqRevision(source)};
 });
 t.mock.method(pool,'query',async()=>({rows}));
 t.mock.method(globalThis,'fetch',async url=>url.endsWith(':embedContent')?Response.json({embedding:{values}}):Response.json({result:{points:rows.map(row=>({id:row.point_id,score:0.9}))}}));
 const found=await retrieve('Synthetic question about an approved article','BOTH',connection);
 assert.deepEqual(found.sources.map(row=>row.id),[1,2]);
 assert.deepEqual(found.evidence.map(item=>item.text),rows.slice(0,2).map(row=>row.body));
});

test('legacy FAQ formatting never transmits customer fields and rule revisions invalidate the format cache',async t=>{
 const faq={id:6110601,title:'Synthetic canonical FAQ',body:'Synthetic approved first paragraph.\n\nSynthetic mandatory second paragraph.',jurisdiction:'VN',question_aliases:'Synthetic approved alias',source_url:'https://example.invalid/source',updated_at:new Date('2026-11-01'),effective_from:new Date('2026-01-01'),review_due_at:new Date('2030-01-01'),expires_at:null,approved:true,_status:'published',customerQuestion:'PRIVATE-CUSTOMER-QUESTION',transcript:'PRIVATE-TRANSCRIPT',files:['PRIVATE-FILE']};
 let requests=0;
 t.mock.method(pool,'query',async()=>assert.fail('Chat formatting must not use a daily request counter'));
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  requests++;const body=JSON.parse(options.body),prompt=JSON.parse(body.contents[0].parts[0].text);
  assert.deepEqual(prompt,{title:faq.title,jurisdiction:'VN',paragraphs:faq.body.split('\n\n')});assert.ok(!options.body.includes('PRIVATE-'));
  return Response.json(generated({sections:[{title:'Giải đáp',paragraphs:[0,1]}]}));
 });
 const first=await formatFaq(faq,connection,700),same=await formatFaq(faq,connection,700);
 assert.equal(first,same);assert.equal(requests,1);
 const rule={id:1,title:'Policy',body:'Synthetic changed rule',updated_at:new Date('2026-11-06')};
 await formatFaq(faq,connection,700,[rule]);assert.equal(requests,2);
});

test('quick reply catalog permits enabled templates to specialists and reserves every write for Admin',()=>{
 const request=role=>({req:{user:role?{id:1,role}:null}});
 assert.equal(QuickReplies.access.read(request('owner')),true);assert.deepEqual(QuickReplies.access.read(request('support')),{enabled:{equals:true}});
 for(const role of [undefined,'member','editor','reviewer'])assert.equal(QuickReplies.access.read(request(role)),false);
 for(const action of ['create','update','delete']){
  assert.equal(QuickReplies.access[action](request('owner')),true);
  for(const role of [undefined,'member','support'])assert.equal(QuickReplies.access[action](request(role)),false);
 }
 assert.deepEqual(QuickReplies.fields.map(field=>field.name),['title','body','enabled']);
});

test('a correct model paragraph can restore the exact mandatory exception without a second provider request',async t=>{
 let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;return Response.json(generated({...indexedSelection,passages:indexedSelection.passages.slice(0,1)}));});
 assert.deepEqual(await selectPassages('Synthetic question',evidence,connection,700),selection);assert.equal(calls,1);
});

test('a vector hit uses the full matching article section with its nested qualifiers',async t=>{
 const point='11111111-2222-4333-8444-555555555555';
 const passage='Nội dung trọng tâm về thời gian cư trú trong năm. '.repeat(10).trim();
 const exception='Điều kiện bổ sung nằm trong tiểu mục của cùng đề mục.';
 const unrelated='Ngoại lệ về một vấn đề khác.';
 const source={id:41,title:'Bài viết đã duyệt',body:`<div data-lvd-richtext="1"><h2>Mục 1</h2><p>${passage}</p><h3>Tiểu mục</h3><p>${exception}</p><h2>Mục 2</h2><p>${unrelated}</p></div>`,question_aliases:null,jurisdiction:'VN',source_url:'https://example.invalid/approved',updated_at:new Date('2026-11-01'),effective_from:new Date('2020-01-01'),review_due_at:new Date('2099-01-01'),expires_at:null,approved:true,_status:'published',entry_type:'knowledge',article_origin_id:4};
 t.mock.method(pool,'query',async()=>({rows:[{...source,point_id:point,indexed_revision:faqRevision(source),matched_passage:passage.slice(5,-5)}]}));
 const values=Array.from({length:DIMENSIONS},(_,index)=>index===0?1:0);
 t.mock.method(globalThis,'fetch',async url=>url.endsWith(':embedContent')?Response.json({embedding:{values}}):Response.json({result:{points:[{id:point,score:0.89}]}}));
 const found=await retrieve('Synthetic paraphrased question','VN',connection);
 assert.ok(found.evidence[0].text.includes(exception));
 assert.ok(!found.evidence[0].text.includes(unrelated));
});

test('a failed selection can quote the whole exact section, while an explicit handoff stays intact',async t=>{
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated(selection,'MAX_TOKENS')));
 assert.deepEqual(await selectPassages('Exact heading?',evidence,connection,700,[],undefined,true),selection);
 await assert.rejects(selectPassages('Related question?',evidence,connection,700),/Incomplete response/);
 const longSection={...evidence[0],text:Array.from({length:9},(_,i)=>'Synthetic approved paragraph number '+i+'.').join('\n\n')};
 const restored=await selectPassages('Exact heading?',[longSection],connection,700,[],undefined,true);
 assert.equal(restored.passages.map(entry=>entry.quote).join('\n\n'),longSection.text);
 t.mock.restoreAll();
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'handoff'})));
 assert.deepEqual(await selectPassages('Exact heading?',evidence,connection,700,[],undefined,true),{kind:'handoff'});
});

test('tax residency certificate question rejects passages about physical residence',async t=>{
 const question='Giấy chứng nhận cư trú thuế ở Đức dùng để làm gì khi có thu nhập thuộc diện xem xét tại Việt Nam?';
 const wrong='Nơi thường trú là nơi cá nhân sinh sống ổn định.';
 const matching='Mục đích của giấy chứng nhận cư trú thuế được nêu tại đây.';
 const source={...evidence[0],text:wrong};
 t.mock.method(globalThis,'fetch',async()=>{throw Error('Unrelated evidence should not reach selection');});
 assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 t.mock.restoreAll();
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex:0}]})));
 assert.deepEqual(await selectPassages(question,[{...source,text:wrong+'\n\n'+matching}],connection,700),{kind:'handoff'});
 assert.deepEqual(await selectPassages(question,[{...source,text:matching}],connection,700),{kind:'answer',passages:[{key:source.key,quote:matching}]});
});

test('quota logs differentiate time windows without emitting provider details',async t=>{
 const log=t.mock.method(console,'info',()=>{});
 const response={error:{message:'PRIVATE-DIAGNOSTICS',details:[
  {violations:[{quotaId:'GenerateContentRequestsPerProjectPerDay',secret:'PRIVATE-DIAGNOSTICS'}]},
 ]}};
 t.mock.method(globalThis,'fetch',async()=>Response.json(response,{status:429}));
 await assert.rejects(selectPassages('Synthetic question',evidence,connection,700),/Provider quota/);
 assert.deepEqual(log.mock.calls.map(call=>call.arguments),[['Gemini quota limit','generation','day']]);
});

test('overtime and performance bonus comparisons require evidence for both payments',async t=>{
 const question='Phân biệt tiền làm thêm với khoản thưởng theo hiệu quả ở Việt Nam.';
 const unrelated='Tiền thù lao cung cấp dịch vụ được phân loại theo đăng ký kinh doanh.';
 const overtime='Tiền làm thêm giờ có căn cứ xác định riêng.';
 const bonus='Khoản thưởng theo hiệu quả được đối chiếu riêng.';
 const source={...evidence[0],text:[unrelated,overtime,bonus].join('\n\n')};
 let indexes=[0];
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:indexes.map(paragraphIndex=>({key:source.key,paragraphIndex}))})));
 assert.deepEqual(await selectPassages(question,[{...source,text:unrelated}],connection,700),{kind:'handoff'});
 assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 const followup='Hội thoại trước:\n'+question+'\nCâu hỏi tiếp: Tôi đã xác định được nơi xử lý là Việt Nam. Với trường hợp vừa nói, thông tin nào còn cần làm rõ?';
 assert.deepEqual(await selectPassages(followup,[source],connection,700),{kind:'handoff'});
 indexes=[1,2];
 const result=await selectPassages(question,[source],connection,700);
 assert.equal(result.kind,'answer');
 assert.deepEqual(result.passages.map(p=>p.quote),[overtime,bonus]);
});

test('co-ownership questions cannot be answered with a general passage about publishing a will',async t=>{
 const question='Tôi cần kiểm tra cơ quan tiếp nhận yêu cầu liên quan đến tài sản đồng sở hữu. Một đồng sở hữu không phải người thừa kế.';
 const unrelated='Công chứng viên có thể công bố nội dung di chúc.';
 const matching='Khi tài sản thuộc sở hữu chung, phạm vi của từng chủ sở hữu cần được xác định.';
 const source={...evidence[0],text:unrelated+'\n\n'+matching};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 assert.deepEqual(await selectPassages(question,[{...source,text:unrelated}],connection,700),{kind:'handoff'});
 assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.equal((await selectPassages(question,[source],connection,700)).kind,'answer');
});

test('a marriage record follow-up cannot receive headings or excerpts about identity cards alone',async t=>{
 const inquiry='Hội thoại trước:\nTôi cần sửa lỗi đánh máy tên trên giấy kết hôn tại Việt Nam.\nCâu hỏi tiếp: Chỉ hỏi giấy tờ nào cần đối chiếu.';
 const heading='5.2. Hồ sơ và cách nộp, kể cả khi đang ở Đức';
 const identity='Thông tin trên thẻ căn cước phải được đối chiếu với giấy tờ có liên quan.';
 const marriage='Khi tên trên giấy chứng nhận kết hôn ghi sai, cần xác minh hồ sơ đăng ký.';
 const source={...evidence[0],text:[heading,identity,marriage].join('\n\n')};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 assert.deepEqual(await selectPassages(inquiry,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.deepEqual(await selectPassages(inquiry,[source],connection,700),{kind:'handoff'});
 paragraphIndex=2;
 assert.equal((await selectPassages(inquiry,[source],connection,700)).kind,'answer');
});

test('proxy tax filing rejects an excerpt about ordinary personal filing credentials',async t=>{
 const question='Quay lại việc xác định giấy tờ khi nộp hồ sơ thuế thay người khác. Có thể nêu hai bước cần xác minh không?';
 const ordinary='Đăng ký cùng hồ sơ khai thuế. Điều kiện là bạn có tài khoản và xác thực được theo lộ trình của cơ quan thuế.';
 const proxy='Người đại diện cần đối chiếu giấy ủy quyền với thủ tục của cơ quan tiếp nhận.';
 const source={...evidence[0],text:ordinary+'\n\n'+proxy};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 assert.deepEqual(await selectPassages(question,[{...source,text:ordinary}],connection,700),{kind:'handoff'});
 assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.equal((await selectPassages(question,[source],connection,700)).kind,'answer');
});

test('residence document updates reject excerpts only about name changes in identity records',async t=>{
 const opening='Tôi cần cập nhật giấy tờ cư trú khi đổi tên tại Việt Nam. Đã có quyết định đổi tên.';
 const inquiry='Hội thoại trước:\n'+opening+'\nCâu hỏi tiếp: Tôi muốn biết giấy tờ nào cần đối chiếu.';
 const identity='Thông tin trên thẻ căn cước phải được đối chiếu với cơ sở dữ liệu quốc gia.';
 const residence='Để cập nhật thẻ cư trú sau khi đổi tên, hãy đối chiếu hồ sơ với nơi cấp thẻ.';
 const source={...evidence[0],text:identity+'\n\n'+residence};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 for(const question of [opening,inquiry])assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.equal((await selectPassages(inquiry,[source],connection,700)).kind,'answer');
});

test('proof of a parent-child relationship is distinct from proof that two names identify the same person',async t=>{
 const opening='Tôi cần chứng minh quan hệ mẹ con bằng hồ sơ hộ tịch tại Việt Nam. Tên người mẹ có khác dấu giữa hai giấy.';
 const inquiry='Hội thoại trước:\n'+opening+'\nCâu hỏi tiếp: Nơi nhận cần tài liệu để đối chiếu.';
 const identity='Thông tin trên hai giấy tờ khác nhau cần được đối chiếu để xác định cùng một người.';
 const relationship='Thông tin đăng ký khai sinh có thể được đối chiếu khi xác minh quan hệ mẹ con.';
 const source={...evidence[0],text:identity+'\n\n'+relationship};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 for(const question of [opening,inquiry])assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.equal((await selectPassages(inquiry,[source],connection,700)).kind,'answer');
});

test('a general excerpt about wills is insufficient for a question about the witness role',async t=>{
 const question='Vai trò người làm chứng khi có nhiều bản di chúc là gì?';
 const general='Người lập có thể thay đổi nội dung di chúc.';
 const witness='Vai trò người làm chứng phải được xem xét theo hình thức lập di chúc.';
 const source={...evidence[0],text:general+'\n\n'+witness};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.equal((await selectPassages(question,[source],connection,700)).kind,'answer');
});

test('admission record corrections cannot be answered by excerpts about name changes after marriage',async t=>{
 const inquiry='Hội thoại trước:\nTôi cần đổi thông tin cá nhân trên hồ sơ nhập học, ở Việt Nam. Tên mới đã có trên hộ chiếu.\nCâu hỏi tiếp: Tôi chỉ hỏi giấy tờ nào cần đối chiếu.';
 const unrelated='Khi thay đổi họ tên do kết hôn, người yêu cầu có thể làm thủ tục hộ tịch.';
 const matching='Khi sửa họ tên trên hồ sơ nhập học, đơn vị tiếp nhận đối chiếu giấy tờ đã nộp.';
 const source={...evidence[0],text:unrelated+'\n\n'+matching};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 assert.deepEqual(await selectPassages(inquiry,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.equal((await selectPassages(inquiry,[source],connection,700)).kind,'answer');
});

test('work schedule follow-ups reject identity-record excerpts',async t=>{
 const inquiry='Hội thoại trước:\nTôi cần phân biệt thay đổi ca làm với thay đổi thời giờ làm việc theo hợp đồng, ở Việt Nam.\nCâu hỏi tiếp: Hãy chỉ cho tôi dữ kiện có thể đối chiếu mà không gửi ảnh giấy tờ cá nhân.';
 const identity='Đối chiếu họ tên, ngày sinh và số định danh trên căn cước.';
 const schedule='Đối chiếu ca làm mới với thời giờ làm việc ghi trong hợp đồng.';
 const source={...evidence[0],text:identity+'\n\n'+schedule};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 assert.deepEqual(await selectPassages(inquiry,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.equal((await selectPassages(inquiry,[source],connection,700)).kind,'answer');
});

test('co-owned property summary cannot cite an unrelated testament procedure',async t=>{
 const inquiry='Hội thoại trước:\nTôi cần kiểm tra cơ quan tiếp nhận yêu cầu liên quan đến tài sản đồng sở hữu tại Việt Nam. Một đồng sở hữu không phải người thừa kế.\nCâu hỏi tiếp: Tóm tắt giúp bước đầu tiên, dữ kiện vẫn còn thiếu và nguồn nào hỗ trợ trực tiếp.';
 const testament='Xác định thời điểm mở thừa kế và công bố di chúc.';
 const coOwnership='Đối chiếu loại giấy tờ liên quan đến tài sản đồng sở hữu.';
 const source={...evidence[0],text:testament+'\n\n'+coOwnership};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 assert.deepEqual(await selectPassages(inquiry,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.equal((await selectPassages(inquiry,[source],connection,700)).kind,'answer');
});

test('a question about a seal across copied pages rejects generic copy certification excerpts',async t=>{
 const question='Tôi cần kiểm tra dấu giáp lai bản sao nhiều trang, đã nộp tại Việt Nam. Trang bổ sung không có dấu. Cần kiểm tra gì trước?';
 const generic='Bạn xuất trình bản chính giấy tờ làm cơ sở chứng thực và bản sao cần chứng thực.';
 const directlyRelated='Kiểm tra dấu giáp lai trên các tờ của bản sao nhiều trang.';
 const source={...evidence[0],text:generic+'\n\n'+directlyRelated};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.equal((await selectPassages(question,[source],connection,700)).kind,'answer');
});

test('birth extract for enrollment rejects civil registry name-change excerpts',async t=>{
 const question='Tôi cần dùng trích lục khai sinh thay bản chính khi nhập học, do cơ quan Việt Nam cấp để dùng tại Đức. Cần kiểm tra gì trước?';
 const identity='Giấy khai sinh Việt Nam là giấy tờ hộ tịch gốc. Đối chiếu họ tên cũ và mới.';
 const enrollment='Đối với hồ sơ nhập học, cần hỏi trường chấp nhận trích lục khai sinh hay yêu cầu bản chính.';
 const source={...evidence[0],text:identity+'\n\n'+enrollment};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.equal((await selectPassages(question,[source],connection,700)).kind,'answer');
});

test('an address history request requires evidence about prior addresses',async t=>{
 const question='Tôi cần xin xác nhận lịch sử các địa chỉ đã đăng ký để dùng tại Đức.';
 const general='Khi cần bản dịch, hãy hỏi cơ quan nhận về hình thức bản dịch.';
 const matching='Giấy xác nhận quá trình cư trú ghi địa chỉ trước đây và thời gian cư trú.';
 const source={...evidence[0],text:general+'\n\n'+matching};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.equal((await selectPassages(question,[source],connection,700)).kind,'answer');
});

test('authority granted before the death needs evidence about validity after death',async t=>{
 const opening='Tôi cần kiểm tra phạm vi ủy quyền quản lý di sản để dùng tại Việt Nam. Ủy quyền được ký trước thời điểm người để lại di sản mất.';
 const question='Hội thoại trước:\n'+opening+'\nCâu hỏi tiếp: Nơi nhận cần tài liệu để đối chiếu.';
 const general='Người thừa kế có thể lập giấy ủy quyền để người khác thực hiện thủ tục tại Việt Nam.';
 const relevant='Cần đối chiếu hiệu lực của văn bản ủy quyền sau khi người ủy quyền qua đời.';
 const source={...evidence[0],text:general+'\n\n'+relevant};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.equal((await selectPassages(question,[source],connection,700)).kind,'answer');
});

test('comparison of estate preservation costs and obligations excludes unrelated wills',async t=>{
 const opening='Tôi cần phân biệt chi phí bảo quản di sản và nghĩa vụ của người mất, ở Việt Nam.';
 const question='Hội thoại trước:\n'+opening+'\nCâu hỏi tiếp: Tôi muốn tự kiểm tra các dữ kiện.';
 const unrelated='Di chúc có thể được lập bằng tiếng nước ngoài.';
 const relevant='Đối chiếu riêng chi phí bảo quản di sản và nghĩa vụ tài sản của người mất.';
 const source={...evidence[0],text:unrelated+'\n\n'+relevant};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.equal((await selectPassages(question,[source],connection,700)).kind,'answer');
});

test('comparisons of notarization and translator signatures need both services in the selected evidence',async t=>{
 const opening='Tôi cần phân biệt công chứng hợp đồng với xác nhận chữ ký người dịch, ở Việt Nam.';
 const question='Hội thoại trước:\n'+opening+'\nCâu hỏi tiếp: Tôi muốn tự kiểm tra các dữ kiện.';
 const contract='Hãy xem thông tin về công chứng hợp đồng trong mục hồ sơ.';
 const translation='Mục tiếp theo nói về chứng thực chữ ký người dịch.';
 const source={...evidence[0],text:contract+'\n\n'+translation};
 let indices=[0];
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:indices.map(paragraphIndex=>({key:source.key,paragraphIndex}))})));
 assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 indices=[0,1];
 assert.equal((await selectPassages(question,[source],connection,700)).kind,'answer');
});

test('proxy filing follow-ups reject payroll-only authorization rows',async t=>{
 const question='Hội thoại trước:\nTôi cần xác định giấy tờ khi nộp hồ sơ thuế thay người khác, ở Việt Nam.\nCâu hỏi tiếp: Tóm tắt giúp bước đầu tiên.';
 const payroll='3 Văn bản ủy quyền mẫu số 41/UQ-ĐKT (đăng ký qua tổ chức chi\n trả thu nhập).';
 const employer='Tổ chức chi trả thu nhập đăng ký thuế thay cho bạn trên cơ sở văn bản ủy quyền theo mẫu.';
 const representative='Người đại diện cần đối chiếu giấy ủy quyền với thủ tục của cơ quan tiếp nhận.';
 const source={...evidence[0],text:payroll+'\n\n'+employer+'\n\n'+representative};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 paragraphIndex=2;
 assert.equal((await selectPassages(question,[source],connection,700)).kind,'answer');
});

test('renamed administrative places need evidence about the rename rather than general ID corrections',async t=>{
 const question='Tôi cần sửa địa danh hành chính đã đổi tên trong giấy tờ. Thông tin đúng ở thời điểm cấp.';
 const general='Nếu dữ liệu nguồn chưa đúng thì cần đối chiếu thông tin trên thẻ căn cước.';
 const relevant='Cần đối chiếu địa danh hành chính ghi trên giấy tờ với tên sau khi sáp nhập.';
 const source={...evidence[0],text:general+'\n\n'+relevant};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.equal((await selectPassages(question,[source],connection,700)).kind,'answer');
});

test('signature authentication for an authorization requires evidence about that document',async t=>{
 const question='Tôi cần tìm nơi xác nhận chữ ký ủy quyền, do cơ quan Việt Nam cấp để dùng tại Đức.';
 const general='Cơ quan khác được ủy quyền thực hiện chức năng lãnh sự có thể chứng thực chữ ký người dịch.';
 const relevant='Hỏi cơ quan tiếp nhận về chứng thực chữ ký trên văn bản ủy quyền.';
 const source={...evidence[0],text:general+'\n\n'+relevant};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.equal((await selectPassages(question,[source],connection,700)).kind,'answer');
});

test('mediation authority is not established by generic court representation evidence',async t=>{
 const question='Người đại diện có được ký biên bản hòa giải nếu giấy ủy quyền không ghi nội dung này?';
 const general='Người đại diện theo ủy quyền có thể nhận văn bản của tòa.';
 const relevant='Xem phạm vi ủy quyền trước khi người đại diện ký biên bản hòa giải.';
 const source={...evidence[0],text:general+'\n\n'+relevant};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.equal((await selectPassages(question,[source],connection,700)).kind,'answer');
});

test('multi-payer withholding evidence must mention the records and multiple payers',async t=>{
 const question='Tôi cần xác định chứng từ khi tiền công cùng kỳ do hai tổ chức chi trả.';
 const general='Cách khấu trừ thuế phụ thuộc vào từng loại hợp đồng.';
 const relevant='Khi có hai tổ chức chi trả, đối chiếu chứng từ khấu trừ của từng bên.';
 const source={...evidence[0],text:general+'\n\n'+relevant};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.equal((await selectPassages(question,[source],connection,700)).kind,'answer');
});

test('an old copy with a changed document number needs evidence about the number change',async t=>{
 const question='Tôi cần dùng bản sao cũ khi giấy tờ gốc đã được thay số, ở Việt Nam.';
 const general='Nơi tiếp nhận có thể yêu cầu bản sao hoặc bản chính để đối chiếu.';
 const relevant='Đối chiếu số cũ và số mới trên giấy tờ với bản sao đã nộp.';
 const source={...evidence[0],text:general+'\n\n'+relevant};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.equal((await selectPassages(question,[source],connection,700)).kind,'answer');
});

test('documents for inherited company interests require evidence about the capital contribution',async t=>{
 const question='Tôi cần xác minh giấy sở hữu khi di sản là phần góp vốn.';
 const general='Trước khi chia di sản theo di chúc, cần xác định người thừa kế.';
 const relevant='Đối chiếu giấy tờ thể hiện phần vốn góp thuộc di sản.';
 const source={...evidence[0],text:general+'\n\n'+relevant};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.equal((await selectPassages(question,[source],connection,700)).kind,'answer');
});

test('tax filing for another person does not use registration or civil registry procedures',async t=>{
 const question='Tôi cần xác định giấy tờ khi nộp hồ sơ thuế thay người khác, ở Việt Nam.';
 const registration='Đăng ký cùng hồ sơ khai thuế hoặc ủy quyền cho cá nhân làm thay.';
 const civilRegistry='Thủ tục hộ tịch chấp nhận giấy ủy quyền kèm theo hồ sơ.';
 const filing='Khi nộp hồ sơ khai thuế thay, người đại diện nộp giấy ủy quyền theo thủ tục tiếp nhận.';
 const source={...evidence[0],text:[registration,civilRegistry,filing].join('\n\n')};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 paragraphIndex=2;
 assert.equal((await selectPassages(question,[source],connection,700)).kind,'answer');
});

test('a missing original after translation needs evidence about the loss',async t=>{
 const question='Tôi cần chứng minh tài liệu bị thất lạc sau khi dịch. Còn bản dịch và phiếu nhận tài liệu.';
 const general='Chứng thực chữ ký của người dịch xác nhận chữ ký trên bản dịch.';
 const relevant='Nếu giấy tờ bị thất lạc khi giao nhận, đối chiếu phiếu bàn giao bản gốc.';
 const source={...evidence[0],text:general+'\n\n'+relevant};
 let paragraphIndex=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(generated({kind:'answer',passages:[{key:source.key,paragraphIndex}]})));
 assert.deepEqual(await selectPassages(question,[source],connection,700),{kind:'handoff'});
 paragraphIndex=1;
 assert.equal((await selectPassages(question,[source],connection,700)).kind,'answer');
});
