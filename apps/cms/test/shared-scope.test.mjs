import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sourceScopes,sourceInScope,passageInScope} from '../src/modules/assistant/scope.ts';
import {questionWithHistory} from '../src/modules/assistant/conversation-context.ts';
test('shared articles may cover both laws without mandatory visitor classification',()=>{
 assert.deepEqual(sourceScopes('BOTH'),['VN','DE','BOTH']);assert.ok(sourceInScope('BOTH','VN'));assert.ok(sourceInScope('BOTH','DE'));assert.equal(sourceInScope('VN','DE'),false);
 assert.deepEqual(sourceScopes('BOTH','Pháp luật Việt Nam'),['VN','BOTH']);assert.deepEqual(sourceScopes('BOTH','Quốc tịch Đức'),['DE','BOTH']);assert.deepEqual(sourceScopes('BOTH','Việt Nam và Đức'),['VN','DE','BOTH']);
});
test('education in Vietnamese does not imply German law',()=>assert.deepEqual(sourceScopes('BOTH','Giáo dục và lao động'),['VN','DE','BOTH']));

test('a person named Đức cannot widen Vietnamese evidence scope, including short follow-ups',()=>{
 for(const name of ['anh Đức','ông Đức','chị Đức','bạn Duc']){
  const question='Tôi muốn hỏi hợp đồng với '+name+' tại Việt Nam';assert.deepEqual(sourceScopes('BOTH',question),['VN','BOTH'],name);assert.equal(sourceInScope('DE','BOTH',question),false);
  assert.deepEqual(sourceScopes('BOTH',questionWithHistory('Còn chi phí?',question)),['VN','BOTH'],name);
  assert.deepEqual(sourceScopes('BOTH',questionWithHistory('Với '+name+' thì sao?','Hợp đồng tại Việt Nam')),['VN','BOTH'],name);
 }
 assert.deepEqual(sourceScopes('BOTH','Hợp đồng với anh Đức tại Đức'),['DE','BOTH']);
 assert.deepEqual(sourceScopes('BOTH','So sánh Việt Nam và Đức'),['VN','DE','BOTH']);
 assert.deepEqual(sourceScopes('BOTH','Không phải Việt Nam mà tại Đức'),['DE','BOTH']);
});

test('explicit Austria does not fall back to Vietnam or Germany evidence',()=>{
 for(const question of ['Thủ tục tại Áo, không phải Đức','Wie beantrage ich das in Österreich?','Tôi xác nhận lại là Áo.']){
  assert.deepEqual(sourceScopes('BOTH',question),[]);
  assert.deepEqual(sourceScopes('BOTH',questionWithHistory(question,'Hồ sơ tại Đức')),[]);
  assert.deepEqual(sourceScopes('BOTH',questionWithHistory('Hỏi thêm về giấy tờ',question)),[]);
 }
 assert.deepEqual(sourceScopes('BOTH','Mua áo tại Việt Nam'),['VN','BOTH']);
});

test('shared article excerpts cannot cite Vietnamese regulations for a German filing request',()=>{
 const passage='Tổ chức chi trả thu nhập đăng ký thuế thay theo Nghị định 252/2026/NĐ-CP và Thông tư 90/2026/TT-BTC.';
 const question=questionWithHistory('Có thể nêu hai bước cần xác minh không?','Tôi cần giấy tờ nộp hồ sơ thuế thay người khác tại Đức.');
 assert.equal(passageInScope(passage,'BOTH',question),false);
 assert.equal(passageInScope(passage,'BOTH','Hồ sơ tại Việt Nam'),true);
 assert.equal(passageInScope(passage,'BOTH','So sánh hồ sơ Việt Nam và Đức'),true);
 assert.equal(passageInScope('Die Erklärung ist nach dem EStG einzureichen.','BOTH',question),true);
});

test('a scholarship follow-up cannot cite unrelated bank account authorization', () => {
 const question='Hội thoại trước:\nTôi cần đổi chương trình học và cập nhật giấy tờ học bổng tại Đức.\nCâu hỏi tiếp: Tóm tắt giúp giấy ủy quyền cần kiểm tra.';
 assert.equal(passageInScope('Chủ tài khoản gửi ngân hàng văn bản ủy quyền theo Thông tư 17/2024/TT-NHNN.', '', question),false);
 assert.equal(passageInScope('Hỏi đơn vị cấp học bổng về yêu cầu đối với người nộp hộ.', '', question),true);
});
