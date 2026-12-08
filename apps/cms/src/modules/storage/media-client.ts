import {imageFormatLabel,mediaFilenameType} from './media-formats';
type MediaReceipt={id:number;filename:string;updatedAt?:string;[key:string]:unknown};
export function mediaReceipt(value:unknown,expectedId?:number):MediaReceipt{
 const wrapper=value as {doc?:unknown}|null,doc=(wrapper?.doc??value) as MediaReceipt|null;
 if(!doc||typeof doc!=='object'||Array.isArray(doc)||!Number.isSafeInteger(doc.id)||doc.id<1||typeof doc.filename!=='string'||!doc.filename.trim()||(expectedId!==undefined&&(doc.id!==expectedId||typeof doc.updatedAt!=='string'||!Number.isFinite(Date.parse(doc.updatedAt)))))throw new Error('Chưa xác nhận được tệp đã lưu. Tải lại thư viện để kiểm tra.');
 return doc;
}

function uploadError(status:number,response:{errors?:{message?:string}[];message?:string;error?:string}|null){
 if(status===401||status===403)return 'Phiên đăng nhập đã hết hạn, tài khoản thiếu quyền tải hoặc kho lưu trữ chưa bật.';
 const detail=response?.errors?.[0]?.message||response?.message||response?.error;
 if(status===413)return detail||'Tệp hoặc kích thước ảnh vượt giới hạn tải lên.';
 if(status===415)return detail||`Định dạng tệp chưa được hỗ trợ. Ảnh hỗ trợ ${imageFormatLabel}.`;
 if(detail)return detail;
 return 'Máy chủ chưa lưu được tệp. Vui lòng thử lại.';
}

// A successful HTTP status alone is not an upload receipt. This transport
// never retries an ambiguous write and stops when its owning view is closed.
export function uploadMediaFile(file:File,signal:AbortSignal,onProgress:(value:number)=>void,createRequest=()=>new XMLHttpRequest(),visibility?:'private'|'public',purpose?:'article'):Promise<MediaReceipt>{
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(new Error('Đã dừng tải tệp.'));return;}
  const xhr=createRequest();let settled=false;
  const abort=()=>xhr.abort();
  const finish=(error?:Error,doc?:MediaReceipt)=>{
   if(settled)return;settled=true;signal.removeEventListener('abort',abort);
   xhr.onload=xhr.onerror=xhr.ontimeout=xhr.onabort=null;xhr.upload.onprogress=null;
   if(error)reject(error);else resolve(doc!);
  };
  try{
   xhr.open('POST','/api/media');
   if(purpose)xhr.setRequestHeader('x-lvd-media-purpose',purpose);
   xhr.timeout=90000;xhr.responseType='json';
   xhr.upload.onprogress=event=>{if(!settled&&event.lengthComputable&&event.total>0)onProgress(Math.min(99,Math.round(event.loaded/event.total*100)));};
   xhr.onload=()=>{
    if(xhr.status<200||xhr.status>=300){finish(new Error(uploadError(xhr.status,xhr.response)));return;}
    try{finish(undefined,mediaReceipt(xhr.response));}catch(error){finish(error as Error);}
   };
   xhr.onerror=xhr.ontimeout=()=>finish(new Error('Chưa xác nhận tải xong. Kiểm tra thư viện trước khi thử lại.'));
   xhr.onabort=()=>finish(new Error('Đã dừng tải tệp.'));
   signal.addEventListener('abort',abort,{once:true});
   const form=new FormData();const type=mediaFilenameType(file.name);
   const upload=type&&(!file.type||file.type==='application/octet-stream')?new File([file],file.name,{type}):file;
   form.append('file',upload);form.append('_payload',JSON.stringify({title:file.name.replace(/\.[^.]+$/,'').slice(0,200),alt:'',...(visibility?{visibility}:{})}));xhr.send(form);
  }catch(error){finish(error instanceof Error?error:new Error('Chưa tải được tệp.'));}
 });
}
