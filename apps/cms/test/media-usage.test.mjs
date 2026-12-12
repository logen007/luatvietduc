import test from 'node:test';
import assert from 'node:assert/strict';
import {isUnreferencedMedia, findUnreferencedMedia} from '../src/modules/storage/media-usage.ts';

const file={id:12,filename:'ảnh bìa.webp',sizes_thumbnail_filename:'ảnh bìa-150.webp',sizes_medium_filename:null,sizes_large_filename:null};

test('recognizes relationship IDs, escaped links and generated sizes',()=>{
 for(const usage of [
  {media_id:12,value:null},
  {value:'/api/media/file/'+encodeURIComponent(file.filename)+'?v=1'},
  {value:'<img src="/files/ảnh bìa-150.webp">'},
 ])assert.equal(isUnreferencedMedia(file,[usage]),false);
 assert.equal(isUnreferencedMedia(file,[{media_id:23,value:'other-file.webp'}]),true);
 assert.equal(isUnreferencedMedia({...file,filename:'avatar-member.webp'},[]),false);
});

test('checks versions and settings arrays in the read-only inventory',async()=>{
 const queries=[];
 const db={query:async sql=>{
  queries.push(sql);
  if(sql.includes('FROM media'))return {rows:[file]};
  if(sql.includes('information_schema'))return {rows:[{table_name:'site_settings_navigation'}]};
  if(sql.includes('site_settings_navigation'))return {rows:[{value:'https://luatvietduc.com/api/media/file/'+encodeURIComponent(file.filename)}]};
  return {rows:[]};
 }};
 assert.deepEqual(await findUnreferencedMedia(db,[12]),[]);
 assert.match(queries.join('\n'), /_articles_v[\s\S]+_knowledge_v/);
});
