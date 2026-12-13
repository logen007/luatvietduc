'use client';

import {useAuth} from '@payloadcms/ui';
import {useRouter} from 'next/navigation';
import {useEffect,useRef,useState} from 'react';
import type {DefaultCellComponentProps} from 'payload';
import {roleLabel} from './roles';

export function UserRoleCell({cellData,rowData}:DefaultCellComponentProps){
 const {user}=useAuth(),router=useRouter();
 const [role,setRole]=useState(String(cellData||''));
 const [saving,setSaving]=useState(false),[error,setError]=useState('');
 const inFlight=useRef(false);
 useEffect(()=>{setRole(String(cellData||''));},[cellData,rowData.id]);

 const id=Number(rowData.id);
 if(user?.role!=='owner'||!Number.isSafeInteger(id)||id<1||(role!=='member'&&role!=='support')){
  return <span>{roleLabel(role)}</span>;
 }
 const next=role==='member'?'support':'member';

 async function changeRole(){
  if(inFlight.current)return;
  inFlight.current=true;
  setSaving(true);
  setError('');
  try{
   const where=new URLSearchParams({'where[id][equals]':String(id),'where[role][equals]':role});
   const response=await fetch('/api/users?'+where,{
    method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:next}),
    signal:AbortSignal.timeout(15000),
   });
   const result=await response.json();
   if(!response.ok||result.errors?.length||result.docs?.length!==1||Number(result.docs[0].id)!==id||result.docs[0].role!==next){
    throw new Error('Chưa đổi được vai trò. Hãy kiểm tra lại rồi thử lại.');
   }
   setRole(next);
   router.refresh();
  }catch(failure){
   setError(failure instanceof Error&&failure.message.startsWith('Chưa đổi')
    ? failure.message : 'Chưa xác nhận được vai trò mới. Vui lòng thử lại.');
   router.refresh();
  }finally{
   inFlight.current=false;
   setSaving(false);
  }
 }

 return <div>
  <button type="button" disabled={saving} onClick={()=>void changeRole()}
   title={'Đổi sang '+roleLabel(next)}
   aria-label={roleLabel(role)+' · Đổi sang '+roleLabel(next)}
   style={{background:'none',color:'inherit',font:'inherit',border:0,textDecoration:'underline',textUnderlineOffset:3,cursor:saving?'wait':'pointer'}}>
   {saving?'Đang đổi…':roleLabel(role)}
  </button>
  {error&&<div role="alert">{error}</div>}
 </div>;
}
