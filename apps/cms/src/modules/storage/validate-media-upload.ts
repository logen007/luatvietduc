import sharp, {type Metadata} from 'sharp';
import {permalink} from '../taxonomy/slug';
import {APIError,type CollectionBeforeOperationHook} from 'payload';
import {mediaFilenameType,mediaMimeTypes,unsupportedMediaFormat} from './media-formats';
import {mediaUploadLimit,mediaUploadLimitMessage} from './upload-limits';

const rasterMimeTypes: Record<string,string> = {
 jpeg:'image/jpeg', png:'image/png', webp:'image/webp', gif:'image/gif',
};

export const validateMediaUpload:CollectionBeforeOperationHook=async({operation,args})=>{
 const file=args.req?.file;
 if((operation!=='create'&&operation!=='update')||!file)return args;
 const expected=mediaFilenameType(file.name);
 if(!expected)throw new APIError(unsupportedMediaFormat(file.name),415);
 if(!file.size)throw new APIError('Tệp rỗng. Chọn lại tệp có nội dung.',400);
 if(file.size>mediaUploadLimit(expected))throw new APIError(mediaUploadLimitMessage(expected),413);
 if(expected.startsWith('image/')&&expected!=='image/svg+xml'){
  let metadata:Metadata;
  try{metadata=await sharp(file.data,{failOn:'error'}).metadata();}
  catch(error){
   if(error instanceof Error&&/pixel limit/i.test(error.message))throw new APIError('Ảnh có kích thước điểm ảnh quá lớn. Hãy giảm chiều rộng hoặc chiều cao rồi thử lại.',413);
   throw new APIError('Không đọc được ảnh. Tệp có thể bị hỏng hoặc đuôi ảnh không đúng. Hãy mở và xuất lại ảnh rồi thử lại.',415);
  }
  const actual=metadata.format==='heif'&&metadata.compression==='av1'?'image/avif':rasterMimeTypes[metadata.format||''];
  if(actual!==expected)throw new APIError(actual
   ? `Đuôi tệp không khớp với nội dung ảnh (${actual.substring(6).toUpperCase()}). Hãy xuất lại ảnh đúng định dạng.`
   : 'Nội dung tệp không phải định dạng ảnh được hỗ trợ. Hãy xuất lại thành JPG, PNG hoặc WebP.',415);
  if(!metadata.width||!metadata.height)throw new APIError('Không đọc được chiều rộng và chiều cao của ảnh.',415);
  // Browsers and file providers sometimes omit/alias the MIME of a valid WebP.
  args.req.file={...file,mimetype:actual};
 }else if(!mediaMimeTypes.includes(file.mimetype)&&['','application/octet-stream'].includes(file.mimetype)){
  args.req.file={...file,mimetype:expected};
 }
 if(expected.startsWith('image/')){
  const basename=file.name.split(/[\\/]/).at(-1)||file.name;
  const dot=basename.lastIndexOf('.');
  const title=basename.slice(0,dot);
  const name=(permalink(title)||'anh')+basename.slice(dot).toLowerCase();
  args.req.file={...args.req.file!,name};
  if(operation==='create'&&args.req.context)args.req.context.mediaUploadTitle=title;
 }
 return args;
};
