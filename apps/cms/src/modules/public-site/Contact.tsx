'use client';
import {AppLink} from '../shared/AppLink';
import {useRef,useState} from 'react';
import {Arrow,usePublicCopy} from './ui';
export function Contact(){
 const l=usePublicCopy(),gate=useRef(false),pending=useRef<{snapshot:string;key:string}|null>(null),statusRef=useRef<HTMLParagraphElement>(null),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState(false);
 async function send(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();if(gate.current)return;const form=event.currentTarget;if(!form.reportValidity())return;
  gate.current=true;setBusy(true);setStatus('');const data=Object.fromEntries(new FormData(form)),snapshot=JSON.stringify(data);
  if(!pending.current||pending.current.snapshot!==snapshot)pending.current={snapshot,key:crypto.randomUUID()};
  try{
   const response=await fetch('/service/contact',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...data,key:pending.current.key}),signal:AbortSignal.timeout(15000)}),result=await response.json();
   if(!response.ok||result?.ok!==true)throw new Error(result?.error||'Chưa gửi được lời nhắn. Vui lòng thử lại.');
   pending.current=null;form.reset();setError(false);setStatus('Cảm ơn bạn. Lời nhắn đã được gửi đi.');
  }catch(error){setError(true);setStatus(error instanceof Error&&error.name==='Error'?error.message:'Kết nối bị gián đoạn. Vui lòng thử lại hoặc dùng trò chuyện trực tuyến.');}
  finally{gate.current=false;setBusy(false);requestAnimationFrame(()=>statusRef.current?.focus());}
 }
 return <div className="container page lvd-contact-email-page"><header className="contact-email-heading"><div className="contact-email-heading-copy"><h1>{l('Bạn cần hỗ trợ điều gì?','Wie können wir helfen?')}</h1><p>{l('Chúng tôi phản hồi lần đầu qua email trong vòng 1 ngày làm việc. Thời gian tư vấn tùy vào nội dung, tài liệu và thỏa thuận.','Sie erhalten innerhalb eines Arbeitstags eine erste Antwort per E-Mail. Die Dauer der Beratung hängt vom Anliegen, den Unterlagen und der Vereinbarung ab.')}</p><p><AppLink href="/hoi-dap">{l('Trò chuyện trực tuyến','Zum Online-Chat')}</AppLink></p></div><div className="contact-email-heading-image"><img src="/media/benefits/clarity.webp" width={1200} height={800} alt="" decoding="async"/></div></header><div className="contact-email-layout"><form className="contact-email-form" method="post" onSubmit={send} aria-busy={busy}><p>{l('Vui lòng điền tất cả các trường.','Bitte füllen Sie alle Felder aus.')}</p><div className="contact-email-row"><label htmlFor="contact-name">{l('Họ và tên','Name')}<input id="contact-name" name="name" required maxLength={120} autoComplete="name" disabled={busy}/></label><label htmlFor="contact-email">Email<input id="contact-email" name="email" type="email" required maxLength={254} autoComplete="email" disabled={busy}/></label></div><label htmlFor="contact-subject">{l('Tiêu đề','Betreff')}<input id="contact-subject" name="subject" required maxLength={160} disabled={busy}/></label><label htmlFor="contact-message">{l('Lời nhắn','Nachricht')}<textarea id="contact-message" name="message" rows={6} required maxLength={3000} disabled={busy}/></label><div className="contact-email-trap" aria-hidden="true"><label htmlFor="contact-website">Website<input id="contact-website" name="website" tabIndex={-1} autoComplete="off" disabled={busy}/></label></div><div className="contact-email-actions"><button type="submit" className="button" disabled={busy}>{busy?l('Đang gửi…','Wird gesendet…'):l('Gửi lời nhắn','Nachricht senden')} <Arrow/></button></div><p ref={statusRef} className={'contact-email-status'+(error?' is-error':'')} role={error?'alert':'status'} tabIndex={-1} hidden={!status}>{l(status,error?'Die Nachricht konnte nicht bestätigt werden. Bitte erneut versuchen oder den Chat nutzen.':'Vielen Dank. Ihre Nachricht wurde versendet.')}</p></form><aside className="contact-email-aside">
 <h2>{l('Thông tin liên hệ','Kontaktinformationen')}</h2>
 <p><a href="mailto:info@bizlawyer.vn">info@bizlawyer.vn</a></p>
 <p>Hotline <a href="tel:+84868881900">086 888 1900</a><br/>{l('Điện thoại bàn','Festnetz')} <a href="tel:+842439690505">024 3969 0505</a></p>
 <p>Số 4 ngõ 10 phố Lưu Quang Vũ, tổ 26, phường Yên Hòa, Hà Nội</p>
 <p>{l('Thứ Hai đến thứ Sáu, 08:30–12:00 và 13:30–17:30 (UTC+7), trừ ngày nghỉ lễ, Tết.','Montag bis Freitag, 08:30–12:00 und 13:30–17:30 Uhr (UTC+7), außer an vietnamesischen Feiertagen.')}</p>
 <p>{l('Biểu mẫu và email nhận bất cứ lúc nào. Yêu cầu ngoài giờ được tính từ đầu khung giờ hỗ trợ kế tiếp.','Formular und E-Mail sind jederzeit verfügbar. Bei Anfragen außerhalb der Servicezeiten beginnt die Frist mit dem nächsten Servicezeitraum.')}</p>
 <div className="contact-email-aside-rule"/>
 <h2>{l('Bạn có câu hỏi pháp luật?','Eine Rechtsfrage?')}</h2><p>{l('Gửi câu hỏi và theo dõi phản hồi trong cùng cuộc trò chuyện.','Fragen stellen und Antworten im selben Gespräch verfolgen.')}</p><AppLink href="/hoi-dap">{l('Mở trò chuyện','Gespräch beginnen')} <Arrow/></AppLink><div className="contact-email-aside-rule"/><h2>{l('Thư viện','Bibliothek')}</h2><AppLink href="/thu-vien">{l('Xem thư viện','Bibliothek öffnen')} <Arrow/></AppLink></aside></div></div>;
}
