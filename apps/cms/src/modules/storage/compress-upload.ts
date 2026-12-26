import sharp from 'sharp';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
const execute=promisify(execFile);
async function probe(file:string){const {stdout}=await execute('ffprobe',['-v','error','-show_entries','format=duration:stream=codec_type,width,height,nb_frames','-of','json',file],{timeout:5000,maxBuffer:65536});return JSON.parse(stdout);}
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {APIError,type CollectionBeforeOperationHook} from 'payload';

// Private documents keep their pixels. Oversized public uploads get a web-sized
// rendition, and other uploads retain their dimensions and only adopt smaller encodings.
const formats:Record<string,string>={'image/jpeg':'jpeg','image/png':'png','image/webp':'webp','video/mp4':'mp4','video/webm':'webm'};
let busy=false;
async function command(binary:string,args:string[],timeout:number){
 await new Promise<void>((resolve,reject)=>{
  const child=spawn(binary,args,{stdio:['ignore','ignore','ignore'],shell:false});
  const timer=setTimeout(()=>{child.kill('SIGKILL');reject(new Error('Compression deadline'));},timeout);
  child.once('error',error=>{clearTimeout(timer);reject(error);});
  child.once('close',code=>{clearTimeout(timer);code===0?resolve():reject(new Error('Compression failed'));});
 });
}
const publicImageMaxEdge=1920;
const publicResizeFormats=new Set(['image/jpeg','image/png','image/webp','image/avif']);
async function encodeArticleImage(data:Buffer,mime:string):Promise<{data:Buffer,mime:string}>{
 try{
  const image=sharp(data,{limitInputPixels:40_000_000,failOn:'error'}).timeout({seconds:10});
  const meta=await image.metadata();
  if((meta.pages??1)>1)return {data,mime};
  const opaque=!meta.hasAlpha||(await image.clone().stats()).isOpaque;
  const resized=image.rotate().resize(publicImageMaxEdge,publicImageMaxEdge,{fit:'inside',withoutEnlargement:true});
  return opaque
   ? {data:await resized.jpeg({quality:83,progressive:true,mozjpeg:true}).toBuffer(),mime:'image/jpeg'}
   : {data:await resized.webp({quality:88}).toBuffer(),mime:'image/webp'};
 }catch{
  throw new APIError('Chưa tối ưu được ảnh. Hãy thử lại với ảnh hợp lệ dưới 40 megapixel.',422);
 }
}
async function encodeUpload(data:Buffer,mime:string,preferJpeg=false,resizePublic=false):Promise<{data:Buffer,mime:string}>{
 const format=formats[mime];
 // One bounded encoder per process. Busy/failed encoders preserve uploads.
 if(!(format||resizePublic&&publicResizeFormats.has(mime))||busy||!data.length||data.length>(mime.startsWith('video/')?50:10)*1024*1024)return {data,mime};
 busy=true;let temporary:string|undefined;
 try{
  if(resizePublic&&publicResizeFormats.has(mime)){
   const image=sharp(data,{limitInputPixels:40_000_000,failOn:'error'}).timeout({seconds:10});
   const meta=await image.metadata();
   if((meta.pages??1)===1&&Math.max(meta.width??0,meta.height??0)>publicImageMaxEdge){
    const opaque=!meta.hasAlpha||(await image.clone().stats()).isOpaque;
    const resized=image.rotate().resize(publicImageMaxEdge,publicImageMaxEdge,{fit:'inside',withoutEnlargement:true});
    const rendition=opaque
     ? {data:await resized.jpeg({quality:85,progressive:true,mozjpeg:true}).toBuffer(),mime:'image/jpeg'}
     : {data:await resized.webp({quality:88}).toBuffer(),mime:'image/webp'};
    if(rendition.data.length<data.length)return rendition;
   }
  }
  if(!format)return {data,mime};
  let result:Buffer;
  if(mime.startsWith('image/')){
   const image=sharp(data,{limitInputPixels:40_000_000,failOn:'error'}),meta=await image.metadata();
   if(meta.format!==format||(meta.pages??1)>1||!meta.width||!meta.height||meta.width*meta.height>40_000_000)return {data,mime};
  }
  if(format==='png'||format==='webp'){
   const image=sharp(data,{limitInputPixels:40_000_000,failOn:'error'}),meta=await image.metadata();
   if(meta.format!==format||(meta.pages??1)>1)return {data,mime};
   const output=image.keepMetadata().timeout({seconds:10});
   result=await (format==='png'?output.png({compressionLevel:9,adaptiveFiltering:true}):output.webp({lossless:true,effort:4})).toBuffer();
   // Compare against the optimized original too: flat artwork may already be
   // smaller as PNG/WebP. Checking pixels also catches alpha in palette PNGs.
   if(preferJpeg&&(await sharp(data,{limitInputPixels:40_000_000,failOn:'error'}).timeout({seconds:10}).stats()).isOpaque){
    const jpeg=await sharp(data,{limitInputPixels:40_000_000,failOn:'error'}).keepMetadata().jpeg({quality:94,progressive:true,mozjpeg:true,chromaSubsampling:'4:4:4'}).timeout({seconds:10}).toBuffer();
    if(jpeg.length<Math.min(data.length,result.length))return {data:jpeg,mime:'image/jpeg'};
   }
  }else{
   temporary=await mkdtemp(path.join(os.tmpdir(),'lvd-upload-'));
   const source=path.join(temporary,'input.'+format),target=path.join(temporary,'output.'+format);
   await writeFile(source,data,{mode:0o600});
   if(format==='jpeg')await command('jpegtran',['-copy','all','-optimize','-outfile',target,source],10000);
   else{
    // Force the declared container and disallow external/network protocols.
    // Lossless codecs frequently cannot improve already efficient videos;
    // those files deliberately retain their original bytes.
    const before=await probe(source),picture=before.streams?.find((stream:any)=>stream.codec_type==='video');
    if(!picture||picture.width*picture.height>8_294_400||!Number.isFinite(Number(before.format?.duration))||Number(before.format.duration)>180)return {data,mime};
    const video=format==='mp4'?['-c:v','libx264','-preset','ultrafast','-crf','0','-movflags','+faststart']:['-c:v','libvpx-vp9','-lossless','1','-deadline','realtime','-cpu-used','4'];
    await command('ffmpeg',['-nostdin','-v','error','-max_alloc','134217728','-threads','1','-protocol_whitelist','file,pipe','-f',format==='mp4'?'mov':'matroska','-i',source,'-map','0','-map_metadata','0',...video,'-c:a','copy','-c:s','copy','-threads','1','-fs',String(data.length),'-y',target],20000);
    const after=await probe(target);
    if(!Number.isFinite(Number(before.format?.duration))||!Number.isFinite(Number(after.format?.duration))||Math.abs(Number(before.format.duration)-Number(after.format?.duration))>0.002||JSON.stringify(before.streams)!==JSON.stringify(after.streams))return {data,mime};
   }
   result=await readFile(target);
  }
  return result.length>0&&result.length<data.length?{data:result,mime}: {data,mime};
 }catch{return {data,mime};}
 finally{if(temporary)await rm(temporary,{recursive:true,force:true}).catch(()=>{});busy=false;}
}
export async function compressUpload(data:Buffer,mime:string):Promise<Buffer>{return (await encodeUpload(data,mime)).data;}
export const compressMediaUpload:CollectionBeforeOperationHook=async({operation,args})=>{
 const file=args.req?.file,user=args.req?.user;
 if((operation==='create'||operation==='update')&&file&&user&&(['owner','support','editor','reviewer'].includes(user.role)||args.overrideAccess===true)){
  const publicUpload=(user.role==='owner'||args.overrideAccess===true)&&(args as {data?:{visibility?:string}}).data?.visibility==='public';
  // The article picker requests web encoding independently of file access.
  const articleImage=operation==='create'&&args.req.headers?.get('x-lvd-media-purpose')==='article';
  const encoded=articleImage&&publicResizeFormats.has(file.mimetype)
   ? await encodeArticleImage(file.data,file.mimetype)
   : await encodeUpload(file.data,file.mimetype,publicUpload,publicUpload&&operation==='create');
  if(encoded.data!==file.data){
   const name=encoded.mime!==file.mimetype?file.name.replace(/\.[^.]+$/,'')+(encoded.mime==='image/jpeg'?'.jpg':'.webp'):file.name;
   args.req.file={...file,data:encoded.data,size:encoded.data.length,name,mimetype:encoded.mime};
  }
 }
 return args;
};
