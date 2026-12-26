import type {PoolClient} from 'pg';
import {DeleteObjectCommand} from '@aws-sdk/client-s3';
import {pool,transaction} from '../shared/db';
import {isAdmin} from '../identity/permissions';
import {activeValues} from '../integrations/store';
import {r2Client} from '../integrations/check';
import {HttpError,isCustomer,type Actor} from './service';

export async function deleteInboxConversation(actor:Actor,id:string,version:unknown,updatedAt:unknown){
 if(!isAdmin(actor.user))throw new HttpError(403,'Chỉ Admin được xóa hội thoại.');
 return deleteConversation(actor,id,version,updatedAt,false);
}
const conversationId=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const inboxDeleteBatch=4;

export async function emptyInboxBatch(actor:Actor,{cutoff,cursor}:{cutoff?:unknown;cursor?:unknown}){
 if(!isAdmin(actor.user))throw new HttpError(403,'Chỉ Admin được dọn hộp thư.');
 const now=Date.now();
 const through=cutoff===undefined?now:typeof cutoff==='string'?Date.parse(cutoff):NaN;
 if(!Number.isFinite(through)||through>now||(cursor!==undefined&&(typeof cursor!=='string'||!conversationId.test(cursor))))
  throw new HttpError(400,'Yêu cầu dọn hộp thư không hợp lệ.');
 const snapshot=new Date(through).toISOString();
 const {rows}=await pool.query<{id:string;version:number;updated_at:Date}>(
  'SELECT id,version,updated_at FROM lvd_conversations WHERE created_at<=$1 AND ($2::uuid IS NULL OR id>$2) ORDER BY id LIMIT $3',
  [snapshot,cursor??null,inboxDeleteBatch],
 );
 const results=await Promise.allSettled(rows.map(row=>{
  if(row.updated_at.getTime()>through)return Promise.reject(new HttpError(409,'Hội thoại vừa có cập nhật.'));
  return deleteInboxConversation(actor,row.id,row.version,row.updated_at.toISOString());
 }));
 const deleted=results.flatMap(result=>result.status==='fulfilled'?[result.value.id]:[]);
 return {cutoff:snapshot,cursor:rows.length===inboxDeleteBatch?rows.at(-1)!.id:null,deleted,skipped:rows.length-deleted.length};
}

export async function deleteCustomerConversation(actor:Actor,id:string,version:unknown,updatedAt:unknown){
 return deleteConversation(actor,id,version,updatedAt,true);
}
async function deleteConversation(actor:Actor,id:string,version:unknown,updatedAt:unknown,customerOnly:boolean){
 if(!conversationId.test(id)||!Number.isSafeInteger(version)||typeof updatedAt!=='string'||!Number.isFinite(Date.parse(updatedAt)))throw new HttpError(400,'Hội thoại không hợp lệ.');
 return transaction(async db=>{
  // Match upload/backup lock order; the conversation lock also fences replies and AI delivery.
  await db.query('SELECT pg_advisory_xact_lock_shared(73041104)');
  const c=(await db.query('SELECT * FROM lvd_conversations WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(!c)return {id,deleted:true};
  if(customerOnly&&!isCustomer(actor,c))throw new HttpError(403,'Bạn không có quyền xóa hội thoại này.');
  if(c.version!==version||new Date(c.updated_at).getTime()!==Date.parse(updatedAt))throw new HttpError(409,'Hội thoại có cập nhật mới. Kiểm tra lại trước khi xóa.');
  await deleteConversationFiles(db,id);
  // Foreign keys remove messages, pending answer jobs, events and attachment records together.
  // Keep the records if object storage fails, so the exact same deletion can be retried.
  await db.query('DELETE FROM lvd_conversations WHERE id=$1',[id]);
  return {id,deleted:true};
 });
}

// Caller holds the backup advisory lock and conversation row lock.
export async function deleteConversationFiles(db:PoolClient,id:string){
  const files=(await db.query('SELECT id,object_key,ready FROM lvd_chat_files WHERE conversation_id=$1 FOR UPDATE',[id])).rows;
  if(files.some(file=>!file.ready))throw new HttpError(409,'Có tệp đang tải lên. Vui lòng thử lại sau.');
  if(files.length){
   if((await db.query('SELECT media_locked_until>now() AS locked FROM lvd_backup_runtime WHERE id=1')).rows[0]?.locked)throw new HttpError(409,'Đang sao lưu tệp. Vui lòng thử lại sau.');
   if(files.some(file=>file.object_key!=='private-chat/'+id+'/'+file.id))throw new HttpError(409,'Không xác định được tệp của hội thoại.');
   const values=await activeValues('r2',db);
   if(!values)throw new HttpError(503,'Lưu trữ tệp đang tạm dừng. Vui lòng thử lại sau.');
   const client=r2Client(values),abortSignal=AbortSignal.timeout(15000);
   try{
    for(let i=0;i<files.length;i+=5){
     const results=await Promise.allSettled(files.slice(i,i+5).map(file=>client.send(new DeleteObjectCommand({Bucket:values.bucket,Key:file.object_key}),{abortSignal})));
     if(results.some(result=>result.status==='rejected'))throw Error('Attachment cleanup failed');
    }
   }catch{throw new HttpError(503,'Chưa xóa hết tệp đính kèm. Vui lòng thử lại.');}
   finally{client.destroy();}
  }
}
