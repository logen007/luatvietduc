import test from 'node:test';
import assert from 'node:assert/strict';
import {initialClarification,intakeClarification,clarificationText,detailKinds,nextClarification,clarificationHistory,currentIntakeContext,unrepeatedClarification,isPublicSourceLookup,proxyTaxPreparation,documentEvidencePreparation,damagedResidenceDocumentPreparation,residenceNameChangePreparation,MAX_CLARIFICATIONS} from '../src/modules/assistant/clarification.ts';
import {validateSelection} from '../src/modules/rag/core.ts';
test('incomplete requests and bare topics ask a question before retrieval or handoff',()=>{
 for(const text of ['tôi muốn','Tôi cần hỏi','tôi đang cần hỏi','Xin chào','thế chấp tài sản','tôi muốn hỏi về thế chấp tài sản','ich möchte','Ich habe eine Frage zum Aufenthalt'])assert.ok(initialClarification(text),text);
 for(const text of ['Điều kiện thế chấp tài sản tại Việt Nam là gì?','Tôi cần chuẩn bị giấy tờ gì để đăng ký kết hôn?','Welche Voraussetzungen gelten für die Einbürgerung?'])assert.equal(initialClarification(text),null,text);
 assert.match(initialClarification('ich möchte'),/möchten/);
});
test('clarification only allows predefined context questions, never generated legal answers',()=>{
 for(const detail of detailKinds){assert.deepEqual(validateSelection({kind:'clarify-details',detail,answer:'untrusted legal answer'},[]),{kind:'clarify-details',detail});assert.ok(clarificationText(detail,'tôi muốn'))}
 for(const detail of [undefined,'send-passport','invented'])assert.throws(()=>validateSelection({kind:'clarify-details',detail},[]),/Unsupported clarification/);
});

test('investment intake follows topic, place, form, stage and goal without repeating a question',()=>{
 const asked=[],turns=[];
 for(const [message,key] of [['tôi muốn','goal'],['về đầu tư','investment.country'],['ở Đức','investment.form'],['thành lập GmbH','investment.timeline'],['đang chuẩn bị','investment.goal']]){
  turns.push(message);const next=nextClarification(turns.join('\n'),asked);assert.equal(next?.key,key,message);assert.ok(next.text.endsWith('?'));asked.push(next.key);
 }
 turns.push('muốn biết thủ tục và chi phí');assert.equal(nextClarification(turns.join('\n'),asked),null,'Complete intake proceeds to existing approved-source selection');assert.equal(new Set(asked).size,asked.length);
 const german=nextClarification('Ich möchte\nüber Investitionen');assert.equal(german.key,'investment.country');assert.match(german.text,/Land/);
});

test('known facts are skipped and common topics ask relevant context rather than a legal answer',()=>{
 assert.equal(nextClarification('Tôi muốn đầu tư thành lập GmbH tại Đức, đang chuẩn bị').key,'investment.goal');
 for(const [question,key] of [['cư trú','residence.country'],['tôi muốn hỏi về thừa kế tại Đức','inheritance.situation'],['ly hôn tại Việt Nam','family.situation'],['hop dong lao dong tai Duc','work.relationship'],['thế chấp tài sản','property.country'],['thuế','tax.country'],['hợp đồng','contract.country']])assert.equal(nextClarification(question,['goal']).key,key,question);
 for(const [question,key] of [['về đầu tư tại Đức','investment.form'],['cư trú tại Đức','residence.purpose'],['thuế tại Việt Nam','tax.activity']])assert.equal(nextClarification(question,['goal']).key,key,question);
 const asked=[];let next;while((next=nextClarification('tôi muốn',asked))){assert.ok(!asked.includes(next.key));asked.push(next.key);assert.ok(asked.length<=MAX_CLARIFICATIONS);}assert.equal(asked.length,detailKinds.length);
});

test('Vietnamese legal or method wording never supplies France as the missing investment country',()=>{
 for(const question of ['tôi muốn tư vấn pháp luật về đầu tư','tôi muốn tìm hiểu phương pháp đầu tư'])assert.equal(nextClarification(question).key,'investment.country',question);
 for(const question of ['tôi muốn đầu tư ở Pháp','tôi muốn đầu tư tại Pháp','Ich möchte in Frankreich investieren'])assert.equal(nextClarification(question).key,'investment.form',question);
});

test('personal pronouns and common Vietnamese words never supply an investment country',()=>{
 for(const question of ['Tôi muốn đầu tư, anh hỗ trợ nhé','Tôi muốn đầu tư cho anh trai','Tôi muốn đầu tư, my plan is still vague','Tôi muốn đầu tư nhưng vẫn ức chế','Tôi muốn đầu tư mỹ phẩm'])assert.equal(nextClarification(question)?.key,'investment.country',question);
 const english='I want to invest; my plan is still vague';assert.equal(currentIntakeContext(english).countryKnown,false);assert.equal(nextClarification(english,[],'country')?.key,'country');
 for(const question of ['Tôi muốn đầu tư ở Anh','Tôi muốn đầu tư tại Mỹ','Tôi muốn đầu tư ở Úc','Tôi muốn đầu tư tại My','Ich möchte in England investieren'])assert.equal(nextClarification(question)?.key,'investment.form',question);
});

test('explicit place corrections invalidate old facts and permit one bounded replacement question',()=>{
 const history='Tôi muốn đầu tư\nở Đức\nthành lập GmbH',asked=['investment.country','investment.form'];
 for(const correction of ['Không phải Đức, chưa rõ quốc gia','Sửa lại quốc gia, tôi chưa quyết định','Nicht Deutschland, das Land ist noch unklar']){
  const context=history+'\n'+correction,next=nextClarification(context,asked);assert.equal(next?.key,'investment.country-correction',correction);assert.equal(currentIntakeContext(context).countryKnown,false);
  assert.notEqual(nextClarification(context,[...asked,next.key])?.key,next.key,'The replacement question cannot loop');
 }
 for(const correction of ['Không phải Đức mà ở Việt Nam','Nicht Deutschland, sondern in Vietnam']){
  const context=history+'\n'+correction;assert.equal(currentIntakeContext(context).countryKnown,true);assert.equal(nextClarification(context,asked)?.key,'investment.timeline');
 }
 assert.equal(nextClarification(history+'\nSửa lại hình thức thành lập doanh nghiệp',asked)?.key,'investment.timeline','An unrelated correction preserves the country');
});

test('a new topic gets its own facts and country unless explicitly retained or supplied',()=>{
 const history='Tôi muốn đầu tư tại Đức\nthành lập GmbH\nđang chuẩn bị',asked=['investment.country','investment.form','investment.timeline'];
 for(const request of ['Bây giờ tôi muốn hỏi về ly hôn ở nước khác','Jetzt habe ich eine Frage zur Scheidung in einem anderen Land'])assert.equal(nextClarification(history+'\n'+request,asked)?.key,'family.country',request);
 for(const request of ['Không phải đầu tư, tôi muốn hỏi về ly hôn ở nước khác','Nicht Investitionen, ich möchte zur Scheidung fragen'])assert.equal(nextClarification(history+'\n'+request,asked)?.key,'family.country',request);
 for(const request of ['Bây giờ tôi muốn hỏi về ly hôn tại Việt Nam','Bây giờ tôi muốn hỏi về ly hôn, vẫn ở Đức','Jetzt habe ich eine Frage zur Scheidung im selben Land'])assert.equal(nextClarification(history+'\n'+request,asked)?.key,'family.situation',request);
 for(const continuation of ['Bây giờ tôi muốn hỏi về ly hôn cùng quốc gia\nBây giờ tôi muốn hỏi về cư trú cùng quốc gia','Jetzt frage ich zur Scheidung im selben Land\nJetzt frage ich zum Aufenthalt im selben Land'])assert.equal(nextClarification(history+'\n'+continuation,asked)?.key,'residence.purpose','An explicit same-country reference survives successive topic switches');
 const returned=history+'\nBây giờ tôi muốn hỏi về ly hôn tại Việt Nam\nBây giờ tôi muốn hỏi về đầu tư ở nước khác';
 assert.equal(nextClarification(returned,[...asked,'family.situation'])?.key,'investment-2.country');
 assert.equal(currentIntakeContext(returned).text,'Bây giờ tôi muốn hỏi về đầu tư ở nước khác');
 const assetAnswer='Tôi muốn hỏi về thừa kế tại Đức\nDi sản gồm nhà đất';assert.equal(currentIntakeContext(assetAnswer).topic,'inheritance','An asset answer does not change the requested topic');
});

test('tax and rental accents retain the requested topic instead of array order',()=>{
 for(const [question,topic] of [['Tôi muốn hỏi về thuế nhà đất','tax'],['Tôi muốn thuê nhà','property'],['Tôi muốn hỏi về hợp đồng đầu tư','contract'],['Tôi muốn đầu tư theo hợp đồng','investment']]){
  assert.equal(currentIntakeContext(question).topic,topic,question);assert.equal(nextClarification(question)?.key,topic+'.country',question);
 }
 const context='Tôi muốn đầu tư tại Đức\nBây giờ tôi muốn hỏi về thuế nhà đất';assert.equal(nextClarification(context,['investment.country'])?.key,'tax.country');
});

test('repeated model clarification enums select only an unasked fixed question and stop at the bound',()=>{
 const asked=[];for(let i=0;i<MAX_CLARIFICATIONS;i++){const next=nextClarification('tôi muốn\nvề đầu tư',asked,'situation');if(!next)break;assert.ok(!asked.includes(next.key));asked.push(next.key);}
 assert.equal(new Set(asked).size,asked.length);assert.equal(nextClarification('tôi muốn\nvề đầu tư',asked,'situation'),null);
 assert.equal(nextClarification('đầu tư',Array.from({length:MAX_CLARIFICATIONS},(_,i)=>'previous-'+i),'goal'),null);
});

test('clarification history retains all intake turns but forwards only consented customer context',()=>{
 const consent='synthetic-consent',user=(body,allowed=true)=>({role:'user',body,metadata:allowed?{aiConsent:{version:consent}}:{}}),ask=key=>({role:'assistant',body:'Fixed prompt',metadata:{kind:'clarify',clarificationKey:key}});
 const rows=[user('thành lập GmbH'),ask('investment.form'),user('ở Đức'),ask('country'),user('về đầu tư'),ask('goal'),user('PRIVATE LEGACY TURN',false),{role:'assistant',body:'Previous answer',metadata:{kind:'ai'}},user('Unrelated older context')];
 const history=clarificationHistory(rows,consent);assert.equal(history.count,3);assert.deepEqual(history.keys,['investment.form','country','goal']);assert.equal(history.context,'về đầu tư\nở Đức\nthành lập GmbH');assert.match(history.localContext,/PRIVATE LEGACY TURN/);assert.ok(!history.context.includes('PRIVATE'));assert.ok(!history.localContext.includes('Unrelated'));
 assert.equal(clarificationHistory([user('No preceding intake')],consent).context,'');assert.equal(clarificationHistory([{role:'staff',body:'PRIVATE STAFF'},...rows],consent).count,0);
});

test('general tax residency questions reach approved-source retrieval without immigration intake',()=>{
 for(const text of [
  'Khi nào người Việt tại Đức là cá nhân cư trú về thuế tại Việt Nam?',
  'Wann gilt eine Person in Vietnam als steuerlich ansässig?',
 ]){
  assert.equal(currentIntakeContext(text).topic,'tax');
  assert.equal(intakeClarification(text),null);
  assert.equal(nextClarification(text,[],'situation'),null);
 }
 assert.equal(currentIntakeContext('Tôi muốn biết mình có phải cá nhân cư trú về thuế tại Việt Nam không?').topic,'tax');
 assert.match(intakeClarification('Tôi muốn biết mình có phải cá nhân cư trú về thuế tại Việt Nam không?').key,/^tax\./);
 assert.equal(intakeClarification('Tôi muốn hỏi về cư trú tại Đức').key,'residence.purpose');
});

test('a general question about the tax treatment of insurance does not need case intake',()=>{
 const question='Các khoản bảo hiểm bắt buộc đã đóng ở Đức có được trừ khi tính thuế tại Việt Nam không?';
 assert.equal(intakeClarification(question),null);
 assert.equal(intakeClarification('Tôi đã đóng các khoản bảo hiểm ở Đức. Tôi có được trừ khi tính thuế tại Việt Nam không?')?.key,'tax.activity');
});

test('a complete tax residence comparison supersedes a pending tax activity question',()=>{
 const question='Cá nhân cư trú và cá nhân không cư trú khác nhau thế nào về nghĩa vụ thuế?';
 assert.equal(intakeClarification('Tôi muốn hỏi về thuế tại Việt Nam\n'+question,['tax.activity']),null);
 assert.equal(intakeClarification('Tôi muốn hỏi về thuế tại Việt Nam')?.key,'tax.activity');
});

test('marriage registration asks where the couple will register',()=>{
 const question='Hồ sơ đăng ký kết hôn gồm những gì?';
 const expected='Bạn định đăng ký kết hôn ở Việt Nam hay ở Đức? Hồ sơ cần chuẩn bị tùy nơi đăng ký.';
 assert.equal(intakeClarification(question)?.text,expected);
 assert.equal(nextClarification(question,[],'country')?.text,expected);
 assert.equal(intakeClarification('Hồ sơ đăng ký kết hôn ở Việt Nam gồm những gì?'),null);
 assert.equal(intakeClarification(question+'\nỞ Việt Nam, cả hai đều là công dân Việt Nam. Vậy cần nộp giấy gì?',['family.country']),null);
});


test('public document checklists with known jurisdiction reach source search without case intake',async()=>{
 const {isPublicSourceLookup}=await import('../src/modules/assistant/clarification.ts');
 for(const question of ['Mang giấy tờ gì khi đi công chứng hợp đồng mua bán tại Việt Nam?',
  'Ở Việt Nam, người có hai quốc tịch mở tài khoản bằng giấy tờ Việt Nam thì có cần khai quốc tịch kia không?',
  'Khi công chứng giấy ủy quyền ở Việt Nam, có thể nộp giấy tờ tùy thân điện tử từ khi nào?',
  'Cách tính thuế tiền lương ở Việt Nam có giống nhau giữa hai diện cư trú không?',
  'Nhập quốc tịch Đức có tự động chấm dứt quốc tịch Việt Nam không?']){
  assert.equal(isPublicSourceLookup(question),true,question);
 }
 for(const question of ['Công chứng hợp đồng mua bán mang giấy tờ gì?','Hồ sơ công chứng của tôi đã bị từ chối ở Việt Nam, cần nộp gì?','Tôi muốn ly hôn ở Việt Nam, cần nộp gì?']){
  assert.equal(isPublicSourceLookup(question),false,question);
 }
});

test('general tax residence questions with known jurisdiction reach source lookup',async()=>{
 const {isPublicSourceLookup}=await import('../src/modules/assistant/clarification.ts');
 const question='Cách tính thuế tiền lương ở Việt Nam có giống nhau giữa hai diện cư trú không?';
 assert.equal(isPublicSourceLookup('Người chịu thuế theo diện cư trú ở Việt Nam có phải tính cả khoản thu nhập từ Đức không?'),true);
 assert.equal(isPublicSourceLookup('Ở Việt Nam, đủ 183 ngày được xét theo khoảng thời gian nào?'),true);
 assert.equal(isPublicSourceLookup('Hội thoại trước:\n'+question+'\nCâu hỏi tiếp: Diện không cư trú có được giảm trừ gia cảnh không?'),true);
 assert.equal(isPublicSourceLookup('Đủ 183 ngày được xét theo khoảng thời gian nào?'),false);
 assert.equal(isPublicSourceLookup('Tôi đã ở Việt Nam 183 ngày, tính giúp số thuế phải nộp.'),false);
});

test('declining personal case assessment does not trigger staff-only handling',async()=>{
 const {requiresHuman}=await import('../src/modules/assistant/faq.ts');
 assert.equal(requiresHuman('Tôi chỉ hỏi để hiểu khái niệm cư trú thuế, không cần xét hồ sơ cá nhân.'),false);
 assert.equal(requiresHuman('Tôi muốn bạn kiểm tra giúp hồ sơ cá nhân.'),true);
});


test('an instruction to use a specialist only if sources are missing is conditional',async()=>{
 const {explicitlyRequestsHuman}=await import('../src/modules/assistant/faq.ts');
 assert.equal(explicitlyRequestsHuman('Nếu không có nguồn thì mới chuyển chuyên viên. Xin hỏi cách sao y hộ chiếu ở Việt Nam.'),false);
 assert.equal(explicitlyRequestsHuman('Nếu không có nguồn thì mới chuyển chuyên viên. Bây giờ tôi muốn gặp chuyên viên.'),true);
});


test('asking whether a relative can perform a procedure does not request a staff handoff',async()=>{
 const {explicitlyRequestsHuman}=await import('../src/modules/assistant/faq.ts');
 assert.equal(explicitlyRequestsHuman('Nếu hai bên chưa thể cùng có mặt, có thể nhờ người thân đi nhận giấy kết hôn ở Việt Nam không?'),false);
 const {isPublicSourceLookup}=await import('../src/modules/assistant/clarification.ts');
 assert.equal(isPublicSourceLookup('Nếu hai bên chưa thể cùng có mặt, có thể nhờ người thân đi nhận giấy kết hôn ở Việt Nam không?'),true);
 assert.equal(isPublicSourceLookup('Có thể nhờ người thân đi nhận giấy kết hôn không?'),false);
 assert.equal(explicitlyRequestsHuman('Có thể nhờ người khác nộp hồ sơ không?'),false);
 assert.equal(explicitlyRequestsHuman('Cho tôi gặp người với.'),true);
 assert.equal(explicitlyRequestsHuman('Tôi muốn gặp chuyên viên về thủ tục kết hôn.'),true);
});

test('country survives when an unclassified opening is clarified by a recognized family detail',async()=>{
 const {currentIntakeContext,intakeClarification}=await import('../src/modules/assistant/clarification.ts');
 const question='Trẻ sinh ở Đức, giấy khai sinh chỉ ghi tên mẹ. Có thể bổ sung tên cha sau không?\nCha mẹ chưa kết hôn.';
 assert.equal(currentIntakeContext(question).countryKnown,true);
 assert.notEqual(intakeClarification(question)?.key,'family.country');
});

test('German staff request and common administrative vocabulary retain German intent',async()=>{
 const {explicitlyRequestsHuman,requiresHuman}=await import('../src/modules/assistant/faq.ts');
 const {clarificationLanguage}=await import('../src/modules/assistant/clarification.ts');
 const request='Ich möchte jetzt mit einer Fachkraft sprechen, nicht weiter mit dem Chatbot.';
 assert.equal(explicitlyRequestsHuman(request),true);
 assert.equal(requiresHuman(request),true);
 assert.equal(explicitlyRequestsHuman('Ich möchte nicht mit einer Fachkraft sprechen.'),false);
 assert.equal(clarificationLanguage('Ist eine Anmeldung beim Bürgeramt dasselbe wie eine Aufenthaltserlaubnis?'),'de');
});

test('asking about declaring remuneration is tax intake; contract clarification never asks about exams',async()=>{
 const {currentIntakeContext,unrepeatedClarification}=await import('../src/modules/assistant/clarification.ts');
 const remuneration='Tôi cần kiểm tra việc kê khai khoản thù lao theo từng dự án, tại Đức và cần người thân thực hiện thay. Hợp đồng không gọi khoản trả là tiền lương. Cần kiểm tra gì trước?';
 assert.equal(currentIntakeContext(remuneration).topic,'tax');
 const contract='Hợp đồng ở Việt Nam có một điều khoản chưa rõ.';
 const previous=['Đây là hợp đồng về việc gì và các bên có vai trò nào? Không cần nêu tên.'];
 assert.doesNotMatch(unrepeatedClarification({key:'contract.kind',text:previous[0]},previous,contract),/kỳ thi/);
});

test('payment receipt question keeps the stated completed transfer',async()=>{
 const {intakeClarification}=await import('../src/modules/assistant/clarification.ts');
 const question='Tôi cần yêu cầu biên nhận tiền thuê đã chuyển khoản, do cơ quan Đức cấp nhưng cần dùng tại Việt Nam. Chủ nhà đổi tài khoản nhận. Cần kiểm tra gì trước?';
 assert.notEqual(intakeClarification(question)?.key?.split('.').at(-1),'timeline');
 const unknown='Tôi hỏi hợp đồng vay ở Việt Nam. Tôi chưa biết đã chuyển khoản chưa.';
 assert.equal(intakeClarification(unknown)?.key,'contract.timeline');
});

test('prior change of address does not turn a delivery question into a residence application',async()=>{
 const {currentIntakeContext,isPublicSourceLookup}=await import('../src/modules/assistant/clarification.ts');
 const question='Tôi cần xác định ý nghĩa mốc thời gian trong tin nhắn xác nhận giao hàng, đã nộp tại Việt Nam nhưng sau đó chuyển nơi cư trú sang Đức. Múi giờ thiết bị khác múi giờ giao dịch. Cần kiểm tra gì trước?';
 assert.notEqual(currentIntakeContext(question).topic,'residence');
 assert.equal(currentIntakeContext(question).countryKnown,true);
 assert.equal(isPublicSourceLookup('Tôi cần thay giấy cư trú bị hỏng, ở Việt Nam. Ảnh và ngày hết hạn vẫn nhìn thấy. Cần kiểm tra gì trước?'),true);
 assert.equal(isPublicSourceLookup('Tôi cần thay giấy cư trú bị hỏng. Cần kiểm tra gì trước?'),false);
});

test('a deposit or rent receipt request already supplies the intended outcome',async()=>{
 const {intakeClarification}=await import('../src/modules/assistant/clarification.ts');
 const question='Tôi cần yêu cầu biên nhận tiền thuê đã chuyển khoản, do cơ quan Đức cấp nhưng cần dùng tại Việt Nam. Chủ nhà đổi tài khoản nhận. Cần kiểm tra gì trước?';
 assert.equal(intakeClarification(question),null);
 const withoutGoal='Về thế chấp bất động sản ở Việt Nam. Đã thực hiện.';
 assert.equal(intakeClarification(withoutGoal)?.key,'property.goal');
});

test('tax filing by proxy looks up document requirements once the filing country is known',async()=>{
 const {isPublicSourceLookup}=await import('../src/modules/assistant/clarification.ts');
 const request='Tôi cần xác định giấy tờ khi nộp hồ sơ thuế thay người khác';
 assert.equal(isPublicSourceLookup(request+', tại Đức và cần người thân thực hiện thay. Người đó đang ở nước ngoài. Cần kiểm tra gì trước?'),true);
 assert.equal(isPublicSourceLookup(request+'. Cần kiểm tra gì trước?'),false);
 assert.equal(isPublicSourceLookup(request+' tại Đức. Hồ sơ đã bị từ chối, khiếu nại thế nào?'),false);
});

test('translation requirements follow the receiving country when the user changes the question',async()=>{
 const {isPublicSourceLookup}=await import('../src/modules/assistant/clarification.ts');
 const earlier='Tôi cần kiểm tra quyền nhận bản sao hợp đồng vừa ký, do cơ quan Việt Nam cấp để dùng tại Đức.';
 const followup='Nơi nhận ở Đức mới nói cần bản dịch để đọc nội dung. Có cần hỏi thêm họ về hình thức của bản dịch không?';
 assert.equal(isPublicSourceLookup(earlier+'\n'+followup),true);
 assert.equal(isPublicSourceLookup(earlier+'\n'+followup.replace('ở Đức ','')),false);
 assert.equal(isPublicSourceLookup('Cơ quan nhận ở Đức từ chối bản dịch. Khiếu nại về yêu cầu công chứng thế nào?'),false);
});

test('updating residence documents after a name change looks up procedural sources',async()=>{
 const {isPublicSourceLookup}=await import('../src/modules/assistant/clarification.ts');
 const request='Tôi cần cập nhật giấy tờ cư trú khi đổi tên';
 const opening=request+', ở Việt Nam. Đã có quyết định đổi tên nhưng chưa đổi hộ chiếu. Cần kiểm tra gì trước?';
 assert.equal(isPublicSourceLookup(opening),true);
 for(const followup of ['Tôi chưa cần gặp chuyên viên; chỉ hỏi giấy tờ nào cần đối chiếu.','Hãy chỉ cho tôi dữ kiện có thể đối chiếu.','Tóm tắt giúp bước đầu tiên và nguồn nào hỗ trợ trực tiếp.'])
  assert.equal(isPublicSourceLookup(opening+'\nCâu hỏi tiếp: '+followup),true);
 assert.equal(isPublicSourceLookup(opening+'\nTôi chuyển sang hỏi hồ sơ ly hôn, giấy tờ nào cần đối chiếu?'),false);
 assert.equal(isPublicSourceLookup(request+', do cơ quan Việt Nam cấp để dùng tại Đức. Đã có quyết định đổi tên nhưng chưa đổi hộ chiếu.'),true);
 assert.equal(isPublicSourceLookup(request+'. Cần kiểm tra gì trước?'),false);
 assert.equal(isPublicSourceLookup(request+', ở Việt Nam. Cơ quan từ chối, tôi muốn khiếu nại.'),false);
});

test('a birth record correction reaches procedural sources without a residence-purpose question',async()=>{
 const {isPublicSourceLookup}=await import('../src/modules/assistant/clarification.ts');
 const question='Tôi cần bổ sung quốc tịch của trẻ trên giấy khai sinh';
 assert.equal(isPublicSourceLookup(question+', do cơ quan Việt Nam cấp để dùng tại Đức. Giấy khai sinh đã cấp không ghi quốc tịch.'),true);
 assert.equal(isPublicSourceLookup(question+'. Cần kiểm tra gì trước?'),false);
 const context=question+', ở một nước chưa xác định. Giấy khai sinh đã cấp không ghi quốc tịch. Cần kiểm tra gì trước?';
 assert.equal(isPublicSourceLookup(context+'\nCâu hỏi tiếp: Tôi đã xác định được nơi xử lý là Việt Nam. Với trường hợp vừa nói, thông tin nào còn cần làm rõ?'),true);
 assert.equal(isPublicSourceLookup(context+'\nCâu hỏi tiếp: Tôi chuyển sang hỏi về đổi ca làm. Thông tin nào còn cần làm rõ?'),false);
 assert.equal(isPublicSourceLookup(question+' tại Việt Nam. Tôi muốn khiếu nại vì đã bị từ chối.'),false);
});

test('comparing a shift change with contract working hours does not require the reader to specify their role',async()=>{
 const {isPublicSourceLookup}=await import('../src/modules/assistant/clarification.ts');
 const question='Tôi cần phân biệt thay đổi ca làm với thay đổi thời giờ làm việc theo hợp đồng';
 assert.equal(isPublicSourceLookup(question+', ở Việt Nam. Ca mới được báo bằng tin nhắn.'),true);
 const opening=question+', ở Việt Nam. Ca mới được báo bằng tin nhắn.';
 for(const followup of ['Tôi chưa cần gặp chuyên viên; chỉ hỏi giấy tờ nào cần đối chiếu.','Hãy chỉ cho tôi dữ kiện có thể đối chiếu.','Tóm tắt giúp bước đầu tiên và nguồn nào hỗ trợ trực tiếp.'])
  assert.equal(isPublicSourceLookup('Hội thoại trước:\n'+opening+'\nCâu hỏi tiếp: '+followup),true);
 assert.equal(isPublicSourceLookup(opening+'\nTôi muốn hỏi về chia tài sản khi ly hôn, giấy tờ nào cần đối chiếu?'),false);
 assert.equal(isPublicSourceLookup(question),false);
 assert.equal(isPublicSourceLookup(question+' ở Việt Nam để khiếu nại.'),false);
});

test('an overseas heir asking which documents to prepare reaches approved sources when the filing country is known',async()=>{
 const {isPublicSourceLookup}=await import('../src/modules/assistant/clarification.ts');
 const question='Tôi cần xác định hồ sơ khi người thừa kế đang ở nước khác';
 assert.equal(isPublicSourceLookup(question+', ở Việt Nam. Không thể về trong thời gian xử lý.'),true);
 assert.equal(isPublicSourceLookup(question+'. Cần kiểm tra gì trước?'),false);
 assert.equal(isPublicSourceLookup(question+', ở Việt Nam. Đang có tranh chấp.'),false);
});

test('distinguishing named tax payments or receipts reaches sources once the country is known',async()=>{
 const {isPublicSourceLookup}=await import('../src/modules/assistant/clarification.ts');
 const fine='Tôi cần phân biệt chứng từ nộp phạt với thuế gốc đã nộp';
 const overpayment='Tôi cần phân biệt chứng từ thuế nộp thừa và biên nhận nộp tiền';
 assert.equal(isPublicSourceLookup(fine+', tại Đức và cần người thân thực hiện thay.'),true);
 assert.equal(isPublicSourceLookup(overpayment+', do cơ quan Đức cấp nhưng cần dùng tại Việt Nam.'),true);
 assert.equal(isPublicSourceLookup(fine),false);
 assert.equal(isPublicSourceLookup(fine+' tại Đức để khiếu nại.'),false);
});

test('a general question about witnesses to wills can look up sources once the country is known',async()=>{
 const {isPublicSourceLookup}=await import('../src/modules/assistant/clarification.ts');
 const question='Tôi cần xác định vai trò người làm chứng khi có nhiều bản di chúc';
 assert.equal(isPublicSourceLookup(question+', tại Việt Nam. Các bản có ngày lập khác nhau.'),true);
 assert.equal(isPublicSourceLookup(question),false);
 assert.equal(isPublicSourceLookup(question+' tại Việt Nam để giải quyết tranh chấp.'),false);
});

test('remote service cancellation checklist can consult sources before collecting cancellation status',async()=>{
 const {isPublicSourceLookup}=await import('../src/modules/assistant/clarification.ts');
 const matter='Tôi cần kiểm tra việc hủy hợp đồng đặt dịch vụ từ xa, tại Việt Nam. Đã dùng một phần dịch vụ.';
 assert.equal(isPublicSourceLookup(matter+' Cần kiểm tra gì trước?'),true);
 assert.equal(isPublicSourceLookup(matter+'\nLý do yêu cầu chỉ được nói miệng.\nCâu hỏi tiếp: Có thể nêu hai bước cần xác minh theo thứ tự không?'),true);
 assert.equal(isPublicSourceLookup(matter+' Tôi có quyền hủy không? Cần kiểm tra gì trước?'),false);
 assert.equal(isPublicSourceLookup(matter.replace('tại Việt Nam','ở nước chưa xác định')+' Cần kiểm tra gì trước?'),false);
 assert.equal(isPublicSourceLookup(matter+'\nTôi chuyển sang hỏi hồ sơ đăng ký kết hôn. Cần kiểm tra gì trước?'),false);
});

test('follow-up about verifying an electronic contract copy can consult sources without restarting intake',async()=>{
 const {isPublicSourceLookup}=await import('../src/modules/assistant/clarification.ts');
 const opening='Tôi cần kiểm tra quyền nhận bản sao hợp đồng vừa ký, ở Việt Nam. Hợp đồng ký điện tử. Cần kiểm tra gì trước?';
 const details=opening+'\nChỉ còn bản chụp tài liệu gốc.';
 assert.equal(isPublicSourceLookup(opening),false);
 for(const followup of [
  'Bản chụp khá rõ nhưng tôi chưa lấy lại được bản gốc. Dữ kiện đó đổi bước nào cần làm trước?',
  'Quay lại việc kiểm tra quyền nhận bản sao hợp đồng vừa ký: giấy tờ hiện có vẫn như tôi mô tả lúc đầu. Có thể nêu hai bước cần xác minh theo thứ tự không?',
  'Tóm tắt giúp bước đầu tiên, dữ kiện vẫn còn thiếu và nguồn nào hỗ trợ trực tiếp.',
 ])assert.equal(isPublicSourceLookup(details+'\nCâu hỏi tiếp: '+followup),true);
 assert.equal(isPublicSourceLookup(details+'\nBên kia từ chối giao bản sao. Bước tiếp theo để khiếu nại là gì?'),false);
 assert.equal(isPublicSourceLookup(details+'\nTôi chuyển sang hỏi thủ tục đăng ký kết hôn. Bước tiếp theo là gì?'),false);
 assert.equal(isPublicSourceLookup(details.replace('ở Việt Nam','ở nước chưa xác định')+'\nTóm tắt giúp bước đầu tiên.'),false);
});

test('workplace clarification gives an email check without assuming the destination country',async()=>{
 const {unrepeatedClarification}=await import('../src/modules/assistant/clarification.ts');
 const initial={key:'work.workplace',text:'Địa điểm làm việc mới theo thông báo ở quốc gia nào?'};
 const opening='Tôi cần xác minh hợp đồng bị thay đổi địa điểm làm việc, đã nộp tại Việt Nam nhưng sau đó chuyển nơi cư trú sang Đức.';
 const request='Tóm tắt giúp bước đầu tiên cần xác minh.';
 const emailRequest=opening+' Chỉ có thông báo qua email.\n'+request;
 const guidance=unrepeatedClarification(initial,[initial.text],emailRequest);
 assert.match(guidance,/đối chiếu với mục địa điểm làm việc trong hợp đồng.*Email có nêu quốc gia/);
 const summary=unrepeatedClarification(initial,[
  'Bạn dự kiến sẽ làm việc tại nước nào sau khi đổi địa điểm?',
  'Thông báo ghi nơi làm việc mới ở Việt Nam, Đức hay nước khác?',
  initial.text,guidance,
 ],emailRequest);
 assert.match(summary,/Dữ kiện còn thiếu là quốc gia và địa chỉ nơi làm việc mới/);
 assert.notEqual(summary,guidance);
 assert.doesNotMatch(unrepeatedClarification(initial,[],opening+'\n'+request),/kiểm tra email/i);
});

test('rental equipment preparation gives factual checks only for the current matter',async()=>{
 const {rentalRepairPreparation}=await import('../src/modules/assistant/clarification.ts');
 const question='Tôi cần xem quy trình báo hỏng thiết bị trong nhà thuê. Hỏng ngay sau lần bảo trì. Cần kiểm tra gì trước?';
 assert.match(rentalRepairPreparation(question),/đối chiếu với mục báo sự cố trong hợp đồng thuê/);
 assert.equal(rentalRepairPreparation(question+' Tôi muốn khiếu nại.'),null);
 assert.equal(rentalRepairPreparation(question+'\nTôi chuyển sang hỏi hồ sơ đăng ký kết hôn.'),null);
});

test('co-owned property receiving office asks for the document type before selecting a procedure',async()=>{
 const {intakeClarification}=await import('../src/modules/assistant/clarification.ts');
 const opening='Tôi cần kiểm tra cơ quan tiếp nhận yêu cầu liên quan đến tài sản đồng sở hữu, do cơ quan Việt Nam cấp để dùng tại Đức. Một đồng sở hữu không phải người thừa kế. Cần kiểm tra gì trước?';
 const clarification=intakeClarification(opening);
 assert.equal(clarification?.key,'intake.co-owned-document');
 assert.match(clarification.text,/loại giấy tờ/);
 for(const question of [opening+' Tôi muốn khiếu nại.',opening+'\nTôi đã có giấy chứng nhận quyền sở hữu.'])
  assert.notEqual(intakeClarification(question)?.key,'intake.co-owned-document');
 assert.notEqual(intakeClarification(opening,[clarification.key])?.key,clarification.key);
});

test('fallback clarification prefers an unused question over a recently repeated one',async()=>{
 const {unrepeatedClarification}=await import('../src/modules/assistant/clarification.ts');
 const initial={key:'intake.country',text:'Việc này liên quan đến quốc gia hoặc địa phương nào?'};
 const previous=['Bạn đang hỏi trường hợp nào?','Bạn có thể cho biết nơi nhận hồ sơ?','Nơi nhận đã phản hồi chưa?',initial.text];
 assert.equal(unrepeatedClarification(initial,previous,'Tôi cần hỏi về quy trình này.'),'Bạn cho biết quốc gia nơi sự việc xảy ra nhé?');
});

test('wages from two paying entities already identify the tax activity',async()=>{
 const {intakeClarification}=await import('../src/modules/assistant/clarification.ts');
 const question='Tôi cần xác định chứng từ khi tiền công cùng kỳ do hai tổ chức chi trả, tại Việt Nam. Một tổ chức đã khấu trừ thuế. Cần kiểm tra gì trước?';
 assert.notEqual(intakeClarification(question)?.key,'tax.activity');
});

test('electronic contract version mismatch asks for evidence of changes', () => {
 const question = 'Tôi cần xác minh lịch sử sửa đổi hợp đồng điện tử. Hai bên lưu hai phiên bản khác nhau. Cần kiểm tra gì trước?';
 const result = intakeClarification(question);
 assert.equal(result.key, 'intake.contract-version-history');
 assert.match(result.text, /giữ nguyên cả hai bản.*nhật ký sửa đổi/);
 assert.notEqual(intakeClarification(question, [result.key])?.key, result.key);
});

test('residence document and licence questions ask about the document the customer named', () => {
 const address = 'Tôi cần đính chính số nhà đã ghi sai trên giấy xác nhận cư trú tại Đức. Địa chỉ thực tế không thay đổi.';
 const licence = 'Tôi cần xác minh giấy phép lái xe khi chuyển nơi cư trú. Bằng do Đức cấp và còn hạn.';
 assert.equal(intakeClarification(address)?.key, 'intake.residence-address-error');
 assert.match(intakeClarification(address)?.text, /chỉ nằm trên giấy xác nhận hay cả trong dữ liệu/);
 assert.equal(intakeClarification(licence)?.key, 'intake.driving-licence-move');
 assert.match(intakeClarification(licence)?.text, /để lái xe, đổi sang bằng/);
});

test('specific contract requests focus intake on remaining facts', () => {
 const utility = 'Tôi cần đổi người đứng tên hợp đồng điện nước, người đứng tên cũ đã chuyển đi.';
 const confidentiality = 'Tôi cần hỏi phạm vi điều khoản bảo mật sau khi hết hợp đồng. Thông tin đã được công khai.';
 assert.equal(intakeClarification(utility)?.key, 'intake.utility-account-change');
 assert.match(intakeClarification(utility)?.text, /chỉ số công tơ/);
 assert.equal(intakeClarification(confidentiality)?.key, 'intake.post-contract-confidentiality');
 assert.match(intakeClarification(confidentiality)?.text, /thời hạn bảo mật.*thông tin đã công khai/);
});


test('marriage document follow-ups stay with the requested procedure without repeating', () => {
 const cases = [
  ['Tôi cần đổi họ sau kết hôn. Hộ chiếu vẫn ghi họ cũ.', 'intake.married-surname-change', /giấy nào còn họ cũ/],
  ['Tôi cần ghi nhận việc kết hôn ở nước ngoài. Giấy kết hôn đã có bản dịch.', 'intake.foreign-marriage-recording', /yêu cầu bổ sung/],
 ];
 const fallback = {key:'family.kind',text:'Bạn đang tìm hiểu việc đăng ký hay chấm dứt hôn nhân?'};
 for (const [opening,key,evidence] of cases) {
  const initial = intakeClarification(opening);
  assert.equal(initial.key,key);
  const question = opening+'\nHồ sơ đã được nộp.';
  const next = unrepeatedClarification(fallback,[initial.text],question);
  const later = unrepeatedClarification(fallback,[next,initial.text],question);
  const summary = unrepeatedClarification(fallback,[later,next,initial.text],question+'\nTóm tắt giúp bước đầu.');
  assert.match(later,evidence);
  assert.match(summary,/Bước đầu/);
  assert.equal(new Set([initial.text,next,later,summary]).size,4);
 }
});

test('refund intake uses the existing filing and change of residence', () => {
 const opening = 'Tôi cần kiểm tra cơ quan tiếp nhận hồ sơ hoàn thuế tại Đức. Người nộp đã đổi nơi cư trú.';
 const initial = intakeClarification(opening);
 assert.equal(initial.key, 'intake.refund-office-after-move');
 assert.match(initial.text, /kỳ thuế.*biên nhận/);
 const fallback = {key:'tax.activity',text:'Vấn đề thuế liên quan đến thu nhập, hoạt động kinh doanh, tài sản hay giao dịch nào?'};
 const next = unrepeatedClarification(fallback,[initial.text],opening+'\nHồ sơ đã nộp.');
 assert.match(next,/hồ sơ còn ở đó hay đã được chuyển/);
 const summary = unrepeatedClarification(fallback,[next,initial.text],opening+'\nTóm tắt bước đầu.');
 assert.match(summary,/cơ quan nào đang giữ hồ sơ/);
});

test('a workplace change sent by email asks for the new address and start date', () => {
 const opening = 'Tôi cần xác minh hợp đồng bị thay đổi địa điểm làm việc, tại Đức. Chỉ có thông báo qua email.';
 const initial = intakeClarification(opening);
 assert.equal(initial.key, 'intake.workplace-change-email');
 assert.match(initial.text, /nơi làm việc mới và ngày bắt đầu/);
 const fallback = {key:'work.relationship',text:'Bạn hỏi với vai trò người lao động hay người sử dụng lao động?'};
 const next = unrepeatedClarification(fallback,[initial.text],opening+'\nChưa có văn bản nào khác.');
 assert.match(next,/đối chiếu với mục địa điểm làm việc trong hợp đồng/);
 const summary = unrepeatedClarification(fallback,[next,initial.text],opening+'\nTóm tắt bước đầu.');
 assert.match(summary,/xin bên gửi xác nhận địa điểm và ngày có hiệu lực/);
});


test('filing tax papers on behalf of someone stays a document lookup', () => {
 const opening = 'Tôi cần xác định giấy tờ khi nộp hồ sơ thuế thay người khác ở Việt Nam.';
 const followup = opening+'\nTóm tắt giúp bước đầu tiên, dữ kiện còn thiếu và nguồn nào hỗ trợ trực tiếp.';
 assert.equal(isPublicSourceLookup(opening),true);
 assert.equal(isPublicSourceLookup(followup),true);
 assert.match(proxyTaxPreparation(opening),/loại hồ sơ, kỳ thuế và ai sẽ ký hoặc nộp thay/);
 assert.match(proxyTaxPreparation(followup),/chưa tìm thấy nguồn đã duyệt/);
 assert.equal(proxyTaxPreparation(opening+'\nTôi cần khiếu nại vì cơ quan từ chối.'),null);
});

test('an insurance contribution gap asks for evidence by period', () => {
 const opening = 'Tôi cần xác định chứng từ cho thời gian gián đoạn đóng bảo hiểm. Người lao động chuyển đơn vị.';
 const initial = intakeClarification(opening);
 assert.equal(initial.key, 'intake.insurance-contribution-gap');
 assert.match(initial.text, /tháng cuối.*tháng đầu/);
 const fallback = {key:'work.goal',text:'Bạn muốn làm rõ việc ký hợp đồng, tiền lương hay vấn đề nào khác?'};
 const summary = unrepeatedClarification(fallback,[initial.text],opening+'\nTóm tắt giúp bước đầu tiên.');
 assert.match(summary,/tháng nào chưa được ghi nhận và nơi nào có chứng từ/);
});

test('apartment charges intake compares the two named amounts', () => {
 const opening = 'Tôi cần phân biệt phí quản lý và tiền thuê căn hộ. Bảng phí do hai đơn vị lập.';
 const initial = intakeClarification(opening);
 assert.equal(initial.key, 'intake.rent-management-fees');
 assert.match(initial.text, /phí quản lý thành khoản riêng hay gộp vào tiền thuê/);
 const fallback = {key:'property.goal',text:'Bạn muốn làm rõ điều kiện, giấy tờ, thủ tục hay vướng mắc nào của giao dịch?'};
 const summary = unrepeatedClarification(fallback,[initial.text],opening+'\nTóm tắt giúp bước đầu.');
 assert.match(summary,/đối chiếu hai bảng phí với hợp đồng thuê/);
});


test('preparing a residence document lookup gives a fact check without claiming a source', () => {
 const damaged = 'Tôi cần thay giấy cư trú bị hỏng ở Việt Nam. Ảnh và ngày hết hạn vẫn nhìn thấy.';
 assert.match(damagedResidenceDocumentPreparation(damaged),/các mục còn đọc được.*chưa tìm thấy nguồn/);
 const nameChange = 'Tôi cần cập nhật giấy tờ cư trú khi đổi tên ở Việt Nam. Đã có quyết định đổi tên nhưng chưa đổi hộ chiếu.';
 assert.match(residenceNameChangePreparation(nameChange+'\nCó thể nêu hai bước cần xác minh theo thứ tự không?'),/quyết định đổi tên.*thứ tự/);
 assert.equal(damagedResidenceDocumentPreparation(damaged+'\nĐơn của tôi bị từ chối, tôi muốn khiếu nại.'),null);
});


test('when sources are missing, preparation compares the requested documents', () => {
 const heir = 'Tôi cần xác định hồ sơ khi người thừa kế đang ở nước khác, ở Việt Nam.';
 const tax = 'Tôi cần phân biệt chứng từ thuế nộp thừa và biên nhận nộp tiền, ở Việt Nam.';
 const followup = '\nCó thể nêu hai bước cần xác minh theo thứ tự không?';
 assert.match(documentEvidencePreparation(heir+followup),/xác nhận chữ ký hoặc ủy quyền.*chưa tìm thấy nguồn/);
 assert.match(documentEvidencePreparation(tax+followup),/kỳ thuế, số tiền và ngày nộp.*khoản nộp thừa/);
 assert.equal(documentEvidencePreparation(tax+'\nTôi muốn khiếu nại quyết định.'),null);
});

test('marriage correction and asset inventory summaries stay with the requested task', () => {
 const marriage = 'Tôi cần sửa lỗi đánh máy tên một người trên giấy kết hôn, ở Việt Nam. Hộ chiếu và giấy khai sinh ghi giống nhau.';
 const familyFallback = {key:'family.situation',text:'Bạn đang tìm hiểu việc đăng ký hay chấm dứt hôn nhân?'};
 const marriageSummary = unrepeatedClarification(familyFallback,[],marriage+'\nTóm tắt giúp bước đầu.');
 assert.match(marriageSummary,/giấy kết hôn với hộ chiếu và giấy khai sinh/);
 const inventory = 'Tôi cần xác lập danh mục tài sản trước khi chia, tại Việt Nam. Một tài sản do người khác quản lý.';
 const basis = intakeClarification(inventory);
 assert.equal(basis.key,'asset-division.basis');
 assert.equal(unrepeatedClarification(basis,[],inventory),basis.text);
 assert.match(unrepeatedClarification(basis,[basis.text],inventory),/lập danh mục theo từng tài sản/);
 assert.match(unrepeatedClarification(basis,[basis.text],inventory+'\nTóm tắt giúp bước đầu.'),/xác minh căn cứ chia/);
});

test('cross-border document preparation names the evidence to verify', () => {
 const parentage = 'Tôi cần chứng minh quan hệ mẹ con bằng hồ sơ hộ tịch, do cơ quan Đức cấp nhưng cần dùng tại Việt Nam. Tên người mẹ có khác dấu giữa hai giấy.';
 const signedFile = 'Tôi cần xin chứng nhận bản điện tử có ký số, do cơ quan Việt Nam cấp để dùng tại Đức. Không có bản in do cơ quan cấp.';
 assert.match(documentEvidencePreparation(parentage),/Tách phần chứng minh quan hệ khỏi phần đối chiếu tên/);
 const steps = parentage+'\nNơi nhận vừa xác nhận họ cần tài liệu để đối chiếu. Hãy phân biệt bước ở Đức với bước tại Việt Nam.';
 assert.equal(isPublicSourceLookup(steps),true);
 assert.match(documentEvidencePreparation(steps),/Ở nơi cấp.*Ở nơi nộp.*chưa tìm thấy nguồn đã duyệt/);
 assert.match(documentEvidencePreparation(signedFile),/tệp điện tử gốc có chữ ký số/);
 assert.equal(isPublicSourceLookup(signedFile+'\nCơ quan nhận mới nói cần bản dịch.'),true);
 assert.match(documentEvidencePreparation(signedFile+'\nCơ quan nhận mới nói cần bản dịch.'),/tệp gốc có chữ ký số.*hình thức bản dịch/);
 assert.equal(documentEvidencePreparation(parentage+'\nTôi muốn khiếu nại quyết định.'),null);
});

test('address history evidence keeps the issuing office and receiving office distinct', () => {
 const history = 'Tôi cần xin xác nhận lịch sử các địa chỉ đã đăng ký, do cơ quan Việt Nam cấp để dùng tại Đức.';
 const translation = history+'\nCơ quan nhận mới nói cần bản dịch.';
 const moved = 'Tôi cần chứng minh đã chuyển khỏi địa chỉ cũ, tại Việt Nam. Chủ nhà cũ đang giữ giấy bàn giao.';
 assert.equal(isPublicSourceLookup(history),true);
 assert.equal(isPublicSourceLookup(translation),true);
 const followups = [
  ['Chỉ hỏi giấy tờ nào cần đối chiếu.', /giấy xác nhận thông tin cư trú.*ngày đăng ký/],
  ['Tôi muốn tự kiểm tra trước. Hãy chỉ cho tôi dữ kiện có thể đối chiếu.', /mốc bắt đầu và kết thúc.*không cần gửi địa chỉ đầy đủ/],
  ['Có thể nêu hai bước cần xác minh theo thứ tự không?', /1\. Lập danh sách.*2\. Hỏi nơi nhận/],
 ];
 for(const [question, expected] of followups){
  const followup = history+'\n'+question;
  assert.equal(isPublicSourceLookup(followup),true);
  assert.match(documentEvidencePreparation(followup),expected);
 }
 assert.match(documentEvidencePreparation(translation),/Hỏi nơi nhận.*hình thức nào/);
 assert.match(documentEvidencePreparation(moved),/giấy bàn giao.*chưa tìm thấy nguồn đã duyệt/);
 assert.equal(documentEvidencePreparation(moved+'\nTôi muốn khiếu nại quyết định.'),null);
});

test('a one-sided copy summary keeps the original and the two sides in view', () => {
 const history = 'Tôi cần xác minh bản sao chỉ có một mặt, ở Việt Nam. Giấy gốc in thông tin ở cả hai mặt.';
 const followup = history+'\nChỉ còn bản chụp tài liệu gốc.\nTóm tắt giúp bước đầu tiên, dữ kiện vẫn còn thiếu và nguồn nào hỗ trợ trực tiếp.';
 assert.equal(isPublicSourceLookup(followup),true);
 assert.match(documentEvidencePreparation(followup),/cả hai mặt.*đối chiếu với bản gốc/);
 assert.equal(documentEvidencePreparation(followup+'\nTôi muốn khiếu nại quyết định.'),null);
});

test('a marital-status certificate follow-up keeps the requested time period', () => {
 const opening = 'Tôi cần xin xác nhận tình trạng hôn nhân cho giai đoạn từng ở nước ngoài, tại Việt Nam.';
 const added = opening+'\nYêu cầu bổ sung do đơn vị xử lý trực tuyến gửi. Bước tiếp theo nên kiểm tra gì?';
 assert.equal(intakeClarification(opening).key,'intake.marital-status-period');
 assert.equal(isPublicSourceLookup(added),true);
 assert.match(documentEvidencePreparation(added),/giai đoạn cư trú.*đúng đơn vị đã gửi yêu cầu/);
 assert.match(documentEvidencePreparation(added+'\nTóm tắt giúp bước đầu tiên.'),/tháng, năm bắt đầu và kết thúc/);
});

test('income evidence found after filing distinguishes the filing year from the income year', () => {
 const opening = 'Tôi cần bổ sung chứng từ thu nhập phát hiện sau quyết toán, ở một nước chưa xác định. Khoản bổ sung phát sinh ở một năm khác.';
 const followup = opening+'\nTôi đã xác định được nơi xử lý là Việt Nam. Với trường hợp vừa nói, thông tin nào còn cần làm rõ?';
 assert.equal(isPublicSourceLookup(opening),false);
 assert.equal(isPublicSourceLookup(followup),true);
 assert.match(documentEvidencePreparation(followup),/năm phát sinh thu nhập, năm của hồ sơ đã quyết toán và nơi đang xử lý/);
});

test('a later translation appendix can be checked without asking for document images', () => {
 const opening = 'Tôi cần kiểm tra việc đính lại trang phụ lục bản dịch, ở Việt Nam. Phụ lục được cấp sau bản chính.';
 const followup = opening+'\nTôi muốn tự kiểm tra trước. Hãy chỉ cho tôi dữ kiện có thể đối chiếu mà không gửi ảnh giấy tờ cá nhân.';
 assert.equal(isPublicSourceLookup(followup),true);
 assert.match(documentEvidencePreparation(followup),/mã tài liệu và số trang.*không cần gửi ảnh/);
 assert.equal(documentEvidencePreparation(followup+'\nTôi muốn khiếu nại.'),null);
});

test('country uncertainty gets help identifying the receiving jurisdiction', () => {
 const opening = 'Tôi cần tìm nơi xác nhận chữ ký ủy quyền dùng ở nước ngoài, ở một nước chưa xác định.';
 const followup = opening+'\nTôi vẫn cần xác định quốc gia trước.';
 const help=intakeClarification(followup,['intake.country']);
 assert.equal(help.key,'intake.country-identification');
 assert.match(help.text,/nơi cấp giấy, nơi bạn định dùng giấy/);
 assert.notEqual(intakeClarification(followup,[help.key])?.key,help.key);
 assert.notEqual(intakeClarification(followup+'\nNơi xử lý là Việt Nam.')?.key,help.key);
});

test('an enrollment identity correction stays scoped to the submitted application', () => {
 const opening = 'Tôi cần đổi thông tin cá nhân trên hồ sơ nhập học, ở Việt Nam. Tên mới đã có trên hộ chiếu.';
 assert.equal(isPublicSourceLookup(opening),true);
 assert.match(documentEvidencePreparation(opening+'\nTóm tắt giúp bước đầu tiên.'),/đã nộp.*giấy tờ đang ghi tên mới.*đơn vị tuyển sinh/);
 assert.equal(documentEvidencePreparation(opening+'\nTôi muốn khiếu nại.'),null);
});

test('carrier handover evidence distinguishes collection from final delivery', () => {
 const opening = 'Tôi cần hỏi cách xác nhận hàng đã trả lại cho bên vận chuyển, tại Việt Nam. Không có chữ ký người bán.';
 assert.equal(isPublicSourceLookup(opening),true);
 assert.match(documentEvidencePreparation(opening),/mã vận đơn.*bàn giao cho bên vận chuyển.*người nhận cuối/);
 const unknown = 'Tôi cần xác nhận ngày chuyển giao hàng chưa có chữ ký, ở một nước chưa xác định. Chỉ có thông báo bên vận chuyển.';
 assert.equal(isPublicSourceLookup(unknown),false);
 assert.equal(isPublicSourceLookup(unknown+'\nNơi xử lý là Việt Nam.'),true);
});

test('summarizing a damaged residence document preserves details and differs from the checklist', () => {
 const opening='Tôi cần thay giấy cư trú bị hỏng tại Việt Nam. Ảnh và ngày hết hạn vẫn nhìn thấy.';
 const checklist=damagedResidenceDocumentPreparation(opening+'\nCó thể nêu hai bước cần xác minh theo thứ tự không?');
 const summary=damagedResidenceDocumentPreparation(opening+'\nTóm tắt giúp bước đầu tiên.');
 assert.match(summary,/loại giấy cư trú, cơ quan cấp.*ngày hết hạn/);
 assert.notEqual(summary,checklist);
});

test('rent fee follow-up checks a photo without assuming a pending filing', () => {
 const opening='Tôi cần phân biệt phí quản lý và tiền thuê căn hộ, ở Việt Nam. Bảng phí do hai đơn vị lập.';
 const fallback={key:'goal',text:clarificationText('goal',opening)};
 const first=unrepeatedClarification(fallback,[],opening);
 const photo=unrepeatedClarification(fallback,[first],opening+'\nChỉ còn bản chụp tài liệu gốc.');
 const filed=unrepeatedClarification(fallback,[first],opening+'\nTôi đã nộp tại Việt Nam và hiện ở Đức.');
 assert.match(photo,/bản chụp.*kỳ thu/);
 assert.match(filed,/hồ sơ cũ vẫn đang xử lý/);
});

test('a hosted address follow-up uses the appointment rather than repeating progress questions', () => {
 const opening='Tôi cần chứng minh quyền sử dụng địa chỉ khi ở nhờ, tại Đức. Không có hợp đồng thuê.';
 const followup=opening+'\nPhiếu hẹn có ngày nhưng không ghi loại giấy sẽ được cấp.';
 assert.equal(isPublicSourceLookup(followup),true);
 assert.match(documentEvidencePreparation(followup),/phiếu hẹn chỉ ghi ngày.*tên thủ tục.*người cho ở nhờ/);
 assert.notEqual(documentEvidencePreparation(followup),documentEvidencePreparation(opening));
 assert.match(documentEvidencePreparation(followup+'\nTóm tắt giúp bước đầu tiên.'),/đơn vị tiếp nhận, ngày hẹn/);
});

test('marriage record copy preparation distinguishes finding the record from translating it', () => {
 const opening='Tôi cần xin cấp lại bản sao giấy đăng ký kết hôn, do cơ quan Việt Nam cấp để dùng tại Đức. Còn nhớ năm đăng ký nhưng không nhớ số.';
 assert.match(documentEvidencePreparation(opening),/năm và nơi đăng ký.*không nhớ số/);
 const translation=opening+'\nCơ quan nhận mới nói cần bản dịch.';
 assert.equal(isPublicSourceLookup(translation),true);
 assert.match(documentEvidencePreparation(translation),/Hỏi nơi nhận.*hình thức bản dịch/);
});

test('a refund-office summary follows an earlier summary with a concrete verification step', () => {
 const opening='Tôi cần kiểm tra cơ quan tiếp nhận hồ sơ hoàn thuế, tại Đức. Người nộp đã đổi nơi cư trú.';
 const request=opening+'\nTóm tắt giúp bước đầu tiên và dữ kiện còn thiếu.';
 const fallback={key:'goal',text:clarificationText('goal',request)};
 const first=unrepeatedClarification(fallback,[],request);
 const next=unrepeatedClarification(fallback,[first],request);
 assert.match(first,/xác định kỳ thuế/);
 assert.match(next,/biên nhận.*thông báo chuyển hồ sơ/);
 assert.notEqual(next,first);
});

test('an enrollment birth extract keeps photo, original and translation requests distinct', () => {
 const opening='Tôi cần dùng trích lục khai sinh thay bản chính khi nhập học, do cơ quan Việt Nam cấp để dùng tại Đức.';
 assert.equal(isPublicSourceLookup(opening),true);
 assert.match(documentEvidencePreparation(opening+'\nChỉ còn bản chụp tài liệu gốc.'),/bản chụp.*bản trích lục do cơ quan cấp/);
 assert.match(documentEvidencePreparation(opening+'\nNơi nhận nói cần bản dịch.'),/dịch từ bản trích lục hay từ giấy gốc/);
});

test('scholarship preparation checks the award decision before drawing conclusions', () => {
 const opening='Tôi cần xác định giấy tờ học bổng khi đổi chương trình học, ở Việt Nam. Quyết định cấp học bổng ghi chương trình cũ.';
 assert.equal(isPublicSourceLookup(opening),true);
 assert.match(documentEvidencePreparation(opening+'\nTôi muốn tự kiểm tra trước.'),/thời gian hỗ trợ.*nghĩa vụ thông báo/);
 assert.match(documentEvidencePreparation(opening+'\nTóm tắt giúp bước đầu tiên.'),/quyết định học bổng.*xác nhận chương trình mới/);
});

test('a combined service quote keeps the contract and translator signature distinct', () => {
 const opening='Tôi cần phân biệt công chứng hợp đồng với xác nhận chữ ký người dịch, do cơ quan Việt Nam cấp để dùng tại Đức. Hai dịch vụ xuất hiện trong cùng báo giá.';
 assert.equal(isPublicSourceLookup(opening),true);
 assert.match(documentEvidencePreparation(opening),/Ghi riêng.*báo giá/);
 assert.match(documentEvidencePreparation(opening+'\nTóm tắt giúp bước đầu tiên.'),/hợp đồng và bản dịch/);
});

test('a marriage record summary adds a next step when the previous reply already summarized', () => {
 const opening='Tôi cần sửa lỗi đánh máy tên một người trên giấy kết hôn, ở Việt Nam. Hộ chiếu và giấy khai sinh ghi giống nhau.\nTóm tắt giúp bước đầu tiên.';
 const fallback={key:'goal',text:clarificationText('goal',opening)};
 const first=unrepeatedClarification(fallback,[],opening);
 const next=unrepeatedClarification(fallback,[first],opening);
 assert.match(first,/đối chiếu chỗ sai/);
 assert.match(next,/năm đăng ký.*họ tên cần đối chiếu/);
});

test('preparing an old copy for a pending filing preserves the changed number', () => {
 const opening='Tôi cần dùng bản sao cũ khi giấy tờ gốc đã được thay số, ở Việt Nam. Hồ sơ đang trong quá trình xử lý.';
 assert.equal(isPublicSourceLookup(opening),true);
 assert.match(documentEvidencePreparation(opening+'\nTóm tắt giúp bước đầu tiên.'),/số mới.*thông báo đổi số.*nơi đang xử lý/);
});

test('a credit transfer question distinguishes course comparability from different grading scales', () => {
 const opening='Tôi cần xác định việc chuyển tiếp tín chỉ giữa hai trường, ở Việt Nam. Hai trường sử dụng thang điểm khác nhau.';
 assert.equal(isPublicSourceLookup(opening),true);
 assert.match(documentEvidencePreparation(opening+'\nTóm tắt giúp bước đầu tiên.'),/học phần.*thang điểm.*trường nhận/);
});

test('a lost translation original is followed through the custody record', () => {
 const opening='Tôi cần chứng minh tài liệu bị thất lạc sau khi dịch, ở Việt Nam. Còn bản dịch và phiếu nhận tài liệu.';
 assert.equal(isPublicSourceLookup(opening),true);
 assert.match(documentEvidencePreparation(opening+'\nTóm tắt giúp bước đầu tiên.'),/phiếu nhận.*xác nhận bàn giao/);
});
