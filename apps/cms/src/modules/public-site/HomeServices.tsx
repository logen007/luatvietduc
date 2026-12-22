'use client';
import Link from 'next/link';
import {useId,useState} from 'react';
import {Arrow,usePublicCopy} from './ui';

const services=[
 {label:['Giấy tờ','Dokumente'],photo:'library',items:[
  ['Ủy quyền và giao dịch','Vollmachten und Rechtsgeschäfte','hop-dong-giao-dich-dan-su','Tìm hiểu cách chuẩn bị giấy tờ khi bạn không thể trực tiếp giải quyết công việc.','Erfahren Sie, welche Unterlagen Sie benötigen, wenn Sie eine Angelegenheit nicht persönlich erledigen können.'],
  ['Cư trú tại Đức','Aufenthalt in Deutschland','xuat-nhap-canh-cu-tru','Làm rõ loại thủ tục, giấy tờ đang có và bước cần chuẩn bị tiếp theo.','Klären Sie Ihr Anliegen, vorhandene Unterlagen und die nächsten Vorbereitungsschritte.'],
  ['Quốc tịch và giấy tờ cá nhân','Staatsangehörigkeit und Ausweispapiere','quoc-tich','Tra cứu thông tin phù hợp với tình trạng quốc tịch và giấy tờ của bạn.','Finden Sie Informationen zu Ihrer Staatsangehörigkeit und Ihren Dokumenten.']]},
 {label:['Gia đình & tài sản','Familie & Vermögen'],photo:'family',items:[
  ['Hôn nhân và gia đình','Ehe und Familie','hon-nhan-gia-dinh','Trao đổi về hôn nhân, con cái và những việc cần thu xếp giữa Việt Nam và Đức.','Besprechen Sie Fragen zu Ehe, Kindern und familiären Angelegenheiten zwischen Vietnam und Deutschland.'],
  ['Thừa kế','Erbschaft','thua-ke','Bắt đầu từ tài sản, quan hệ gia đình và những giấy tờ đang có.','Beginnen Sie mit dem Nachlass, den Familienverhältnissen und den vorhandenen Unterlagen.'],
  ['Nhà ở và đất đai','Wohnen und Grundstücke','nha-o-dat-dai','Làm rõ việc mua bán, tặng cho hoặc quản lý nhà đất của bạn.','Klären Sie Fragen zum Kauf, zur Schenkung oder zur Verwaltung Ihrer Immobilie.']]},
 {label:['Công việc & kinh doanh','Arbeit & Unternehmen'],photo:'work',items:[
  ['Hợp đồng và công việc','Verträge und Arbeit','lao-dong-viec-lam-bhxh','Hiểu những điều cần lưu ý trong hợp đồng và quan hệ lao động.','Erfahren Sie, worauf es bei Verträgen und Arbeitsverhältnissen ankommt.'],
  ['Đầu tư và kinh doanh','Investitionen und Unternehmen','dau-tu-kinh-doanh-thuong-mai','Tìm hiểu các bước chuẩn bị cho hoạt động đầu tư, kinh doanh của bạn.','Informieren Sie sich über die Vorbereitung Ihrer Investition oder Geschäftstätigkeit.'],
  ['Thuế','Steuern','thue','Xác định vấn đề cần tìm hiểu từ hoạt động và hoàn cảnh thực tế của bạn.','Grenzen Sie Ihre Steuerfrage anhand Ihrer Tätigkeit und persönlichen Situation ein.']]},
] as const;

export function HomeServices(){
 const l=usePublicCopy(),id=useId(),[tab,setTab]=useState(0);
 return <section className="container lvd-home-services" aria-labelledby={id}>
  <header><h2 id={id}>{l('Bạn đang cần hỗ trợ việc gì?','Wobei benötigen Sie Unterstützung?')}</h2>
   <div className="lvd-service-tab-scroll"><div className="lvd-service-tabs">
    {services.map(({label},index)=><button key={label[0]} type="button" aria-pressed={tab===index} onClick={()=>setTab(index)}>{l(label[0],label[1])}</button>)}
   </div></div>
  </header>
  <ul className="lvd-service-choices">
   {services[tab].items.map(([vi,de,slug,description,descriptionDe])=><li key={slug}>
    <Link href={'/chu-de/'+slug}>{l(vi,de)} <Arrow/></Link>
    <p>{l(description,descriptionDe)}</p>
   </li>)}
  </ul>
 </section>;
}

const benefits=[
 ['flag','Hiểu rõ trước khi quyết định','Klarheit vor Ihrer Entscheidung','Làm rõ giấy tờ, quyền lợi và những điểm cần cân nhắc trong trường hợp của bạn.','Klären Sie Unterlagen, Rechte und die Punkte, die in Ihrer Situation zu beachten sind.'],
 ['target','Có chuyên viên cùng tháo gỡ','Mit fachkundiger Unterstützung','Trao đổi trực tiếp, bổ sung hồ sơ và nhận hướng xử lý phù hợp ngay trong cuộc trò chuyện.','Besprechen Sie Ihr Anliegen, ergänzen Sie Unterlagen und erhalten Sie passende Handlungsmöglichkeiten direkt im Gespräch.'],
 ['folder','Mọi trao đổi, cùng một nơi','Alle Gespräche an einem Ort','Giữ câu hỏi, tài liệu và phản hồi trong tài khoản để tiếp tục khi cần.','Speichern Sie Fragen, Unterlagen und Antworten in Ihrem Konto, um bei Bedarf daran anzuknüpfen.'],
] as const;
export function HomeBenefits({photos}:{photos:string[]}){
 const l=usePublicCopy();
 return <section className="container lvd-home-benefits" aria-label={l('Đồng hành cùng bạn','An Ihrer Seite')}><div className="lvd-benefit-grid">{benefits.map(([icon,vi,de,description,descriptionDe],index)=><article className="lvd-benefit-card has-photo" key={icon}>
  <img src={photos[index]} alt="" width={1200} height={800} loading="lazy" decoding="async"/>
  <span className="lvd-benefit-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon==='flag'?'M5 21V3m0 1c5-4 9 4 14 0v10c-5 4-9-4-14 0':icon==='target'?'M12 2v3m0 14v3M2 12h3m14 0h3M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0':'M3 7V4h7l2 3h9v13H3ZM3 10h18'}/></svg></span>
  <div className="lvd-benefit-copy"><h2>{l(vi,de)}</h2><p>{l(description,descriptionDe)}</p><Link className="button lvd-benefit-action" href="/hoi-dap" prefetch={true}>{l('Hỏi đáp ngay','Jetzt Frage stellen')}</Link></div>
 </article>)}</div></section>;
}
