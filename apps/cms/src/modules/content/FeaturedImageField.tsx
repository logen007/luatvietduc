'use client';

import {useEffect,useState} from 'react';
import {useField,useListDrawer} from '@payloadcms/ui';
import type {FilterOptionsResult,UploadFieldClientProps} from 'payload';
import {mediaPreviewURL} from '../storage/media-view';
import type {MediaItem} from '../storage/MediaDetails';

const imageFilter:FilterOptionsResult = {
 media:{and:[{mimeType:{like:'image/'}},{visibility:{equals:'public'}}]},
};

export function FeaturedImageField({path,readOnly}:UploadFieldClientProps){
 const {value,setValue,disabled,showError,errorMessage}=useField<number|null>({path});
 const [selected,setSelected]=useState<MediaItem|null>(null);
 const [error,setError]=useState('');
 const [Drawer,,{openDrawer,closeDrawer}]=useListDrawer({collectionSlugs:['media'],filterOptions:imageFilter,uploads:true});
 const id=typeof value==='number'?value:null;
 useEffect(()=>{
  if(!id)return;
  const controller=new AbortController();
  fetch('/api/media/'+id+'?depth=0',{signal:controller.signal,cache:'no-store'})
   .then(response=>{if(!response.ok)throw new Error('Ảnh không còn khả dụng.');return response.json();})
   .then(doc=>{if(!controller.signal.aborted)setSelected(doc);})
   .catch(()=>{if(!controller.signal.aborted)setSelected(null);});
  return ()=>controller.abort();
 },[id]);
 const image=selected?.id===id?mediaPreviewURL(selected):'';
 const editable=!readOnly&&!disabled;
 return <div className="field-type lvd-featured-image">
  <strong>Ảnh đại diện bài viết</strong>
  {image&&<img src={image} alt={selected?.alt||''}/>}
  {editable&&<div className="lvd-featured-image-actions">
   <button type="button" onClick={()=>{setError('');openDrawer();}}>{id?'Đổi ảnh':'Chọn hoặc tải ảnh'}</button>
   {id&&<button type="button" onClick={()=>{setSelected(null);setValue(null);setError('');}}>Bỏ ảnh</button>}
  </div>}
  <small>Ảnh dùng trên thẻ bài viết và phần đầu bài.</small>
  {(error||showError)&&<p role="alert">{error||errorMessage}</p>}
  <Drawer allowCreate filterOptions={imageFilter} onSelect={({doc})=>{
   if(typeof doc.id!=='number'||!doc.mimeType?.startsWith('image/')||doc.visibility!=='public'){
    setError('Ảnh đại diện cần là tệp ảnh đã công khai.');
    closeDrawer();
    return;
   }
   setSelected({...doc,id:doc.id});
   setValue(doc.id);
   setError('');
   closeDrawer();
  }}/>
 </div>;
}
