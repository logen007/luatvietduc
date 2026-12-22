import {commitTransaction,createLocalReq,initTransaction,killTransaction,type Payload} from 'payload';
import {HttpError} from '../http/errors';
import {ACCOUNT_TERMS_REQUIRED,ACCOUNT_TERMS_VERSION} from './account-terms';

export async function registerAccount(payload:Payload,{method,termsVersion,credentials,context}:{
 method:'email'|'google';
 termsVersion:unknown;
 credentials:{name:string;email:string;password:string};
 context?:{accountLanguage:'vi'|'de';conversation:string};
}){
 if(termsVersion!==ACCOUNT_TERMS_VERSION)throw new HttpError(400,ACCOUNT_TERMS_REQUIRED);
 const req=await createLocalReq({context:{...context,...(method==='email'?{publicMember:true}:{googleMember:true})}},payload);
 if(!await initTransaction(req))throw new Error('Account registration transaction unavailable');
 try{
  const user=await payload.create({collection:'users',req,overrideAccess:true,data:{...credentials,role:'member'}});
  await payload.create({collection:'audit-events',req,overrideAccess:true,data:{
   action:'users.accept-terms',recordId:String(user.id),actor:user.id,details:{termsVersion,method},
  }});
  await commitTransaction(req);
  return user;
 }catch(error){
  await killTransaction(req);
  throw error;
 }
}
