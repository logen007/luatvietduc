import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {mediaFilenameType,mediaMimeTypes,unsupportedMediaFormat} from '../src/modules/storage/media-formats.ts';
import {validateMediaUpload} from '../src/modules/storage/validate-media-upload.ts';

const source=sharp({create:{width:12,height:8,channels:3,background:'#d5a97f'}});
const upload=(name,data,mimetype='application/octet-stream')=>({req:{file:{name,data,mimetype,size:data.length}}});
const validate=args=>validateMediaUpload({operation:'create',args});

test('real WebP, GIF and AVIF are detected and normalized even with a generic browser MIME',async()=>{
 for(const [format,mime] of [['webp','image/webp'],['gif','image/gif'],['avif','image/avif']]){
  const bytes=await source.clone().toFormat(format).toBuffer();
  const args=upload('test.'+format.toUpperCase(),bytes);
  assert.equal(mediaFilenameType(args.req.file.name),mime);
  assert.ok(mediaMimeTypes.includes(mime));
  await validate(args);
  assert.equal(args.req.file.mimetype,mime);
  assert.equal(args.req.file.data,bytes);
 }
});

test('rejects unsupported extensions, misleading image extensions and broken files with useful errors',async()=>{
 const png=await source.clone().png().toBuffer();
 await assert.rejects(validate(upload('test.heic',png)),error=>error.status===415&&/\.heic.*WebP/.test(error.message));
 await assert.rejects(validate(upload('fake.webp',png)),error=>error.status===415&&/không khớp.*PNG/.test(error.message));
 await assert.rejects(validate(upload('broken.webp',Buffer.from('invalid'))),error=>error.status===415&&/Không đọc được ảnh/.test(error.message));
 assert.match(unsupportedMediaFormat('no-extension'),/thiếu đuôi/);
});

test('accepts an image at 5 MB and rejects one byte more',async()=>{
 const png=await source.clone().png().toBuffer();
 const limit=5*1024*1024;
 const bytes=Buffer.concat([png,Buffer.alloc(limit-png.length)]);
 const args=upload('exact.png',bytes);
 await validate(args);
 assert.equal(args.req.file.size,limit);
 assert.equal(args.req.file.mimetype,'image/png');
 await assert.rejects(validate(upload('too-large.png',Buffer.concat([bytes,Buffer.alloc(1)]))),
  error=>error.status===413&&error.message==='Ảnh vượt quá 5 MB.');
});

test('normalizes image filenames before storage and preserves the display title',async()=>{
 const png=await source.clone().png().toBuffer();
 const args=upload('Ảnh bài 2 – Đề mục.PNG',png);
 args.req.context={};
 await validate(args);
 assert.equal(args.req.file.name,'anh-bai-2-de-muc.png');
 assert.equal(args.req.context.mediaUploadTitle,'Ảnh bài 2 – Đề mục');
});
