import config from '@payload-config';
import {APIError,getPayload} from 'payload';
import {HttpError} from '../../../../../modules/http/errors';
import {requireSameOrigin} from '../../../../../modules/http/request';
import {canWriteContent} from '../../../../../modules/identity/permissions';

export const dynamic='force-dynamic';
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){
 try{
  requireSameOrigin(request);
  const {id:rawId}=await params;
  if(!/^[1-9]\d{0,9}$/.test(rawId)||Number(rawId)>2147483647)return reply({error:'Mã tệp không hợp lệ.'},400);
  const id=Number(rawId),payload=await getPayload({config});
  const {user}=await payload.auth({headers:request.headers});
  if(!user||!canWriteContent(user))return reply({error:'Bạn không có quyền chèn tệp vào bài viết.'},user?403:401);
  const doc=await payload.findByID({collection:'media',id,user,overrideAccess:false,depth:0});
  if(!doc.filename||/^avatar-/i.test(doc.filename)||doc.legacyParent)return reply({error:'Tệp này không thuộc thư viện bài viết.'},404);
  if(doc.visibility!=='public'){
   await payload.update({
    collection:'media',id,user,overrideAccess:true,depth:0,
    data:{visibility:'public',updatedAt:doc.updatedAt},
   });
  }
  return reply({id,visibility:'public'});
 }catch(error){
  if(error instanceof HttpError||error instanceof APIError)return reply({error:error.message},error.status);
  return reply({error:'Chưa dùng được tệp. Vui lòng thử lại.'},503);
 }
}
