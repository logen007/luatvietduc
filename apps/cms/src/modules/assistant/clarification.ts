// Fixed intake questions collect context, never legal facts or identifying documents.
export const detailKinds=['goal','situation','timeline','parties'] as const;
export type DetailKind=typeof detailKinds[number];
export const MAX_CLARIFICATIONS=8;
export type Clarification={key:string;text:string;retracted?:boolean};
type Pair=readonly [string,string];
type FactCheck=((value:string)=>boolean)&{retracted?:(value:string)=>boolean};
type Slot={key:string;text:Pair;retry?:Pair;known?:RegExp|FactCheck};
const normalized=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase().trim().replace(/[.!?…]+$/g,'').replace(/\s+/g,' ');
const hasGerman=(question:string)=>/\b(ich|mochte|brauche|frage|hallo|bitte|burgeramt|aufenthaltserlaubnis|beglaubigung|fachkraft|zum|zur|uber|wissen|deutschland|investition|aufenthalt|arbeitsvertrag|prufung\w*|fuhrerschein\w*|durchgefallen|versicherung\w*|scheidung|erbschaft|mietvertrag|kosten)\b/.test(normalized(question));
export function clarificationLanguage(question:string):'vi'|'de'{
 const marker='\nCâu hỏi tiếp: ',position=question.lastIndexOf(marker);
 const latest=position>=0?question.slice(position+marker.length):question.split('\n').at(-1)||question;
 if(/[đĐ\u031b\u0302\u0306]/.test(latest.normalize('NFD'))||/\b(toi|minh|ban muon|can hoi|giay to|ho so|thu tuc|chi phi|o duc|tai duc)\b/.test(normalized(latest)))return 'vi';
 return hasGerman(latest)||hasGerman(question)?'de':'vi';
}
const german=(question:string)=>clarificationLanguage(question)==='de';

const texts:Record<DetailKind,Pair>={
 goal:['Bạn đang cần tư vấn về việc gì và muốn giải quyết vấn đề nào?','Zu welchem Thema benötigen Sie Beratung und was möchten Sie klären?'],
 situation:['Việc gì đã xảy ra và điều nào đang khiến bạn vướng mắc?','Was ist passiert und wobei besteht die Schwierigkeit?'],
 timeline:['Việc này mới là dự định, đang chuẩn bị hay đã thực hiện?','Ist das Vorhaben noch geplant, in Vorbereitung oder bereits umgesetzt?'],
 parties:['Những bên liên quan có vai trò gì? Không cần nêu tên hay thông tin định danh.','Welche Rollen haben die Beteiligten? Namen oder persönliche Angaben sind nicht erforderlich.'],
};
const placeText=(value:string)=>normalized(value.normalize('NFC').replace(/(?<!\p{L})mỹ(?!\p{L}| thuật| phẩm)/giu,'USA').replace(/(?<!\p{L})úc(?!\p{L})/giu,'Australien').replace(/(?<!\p{L})(ở|tại|sang|nước|là)\s+Áo(?!\p{L})/giu,'Österreich')).replace(/\b(?:anh|ong|chi|ban|chu|cau|bac|co) duc\b/g,'person');
const countryPattern=/\b(viet nam|vietnam|duc|deutschland|germany|berlin|hamburg|munchen|ha noi|sai gon|ho chi minh|ca hai nuoc|beide(?:n)? lander|canada|usa|australia|australien|(?:o|tai|nuoc|sang|in|nach) (?:anh|my|uc|phap)|frankreich|england|nhat ban|japan|han quoc|korea|schweiz|osterreich|austria)\b/;
const countryReset=/\b(khong (?:phai|o|tai|con)|chua (?:biet|ro|quyet dinh)|khong ro|nuoc khac|quoc gia khac|dia phuong khac|dinh chinh|sua lai|nicht|anderes land|anderen land|noch unklar)\b/;
function countryState(value:string){
 let known=false,corrected=false;
 for(const line of value.split('\n')){
  let text=placeText(line).replace(/\bnguoi thua ke (?:dang )?(?:song |cu tru )?o nuoc khac\b/g,'nguoi thua ke o nuoc ngoai');
  if(countryReset.test(text)&&(countryPattern.test(text)||/\b(quoc gia|nuoc|dia phuong|land|ort)\b/.test(text))){known=false;corrected=true;text=text.replace(/\b(?:khong (?:phai|o|tai|con)|nicht(?: mehr)?(?: in)?|not(?: in)?)\b.*?(?=\b(?:ma|nhung|sondern|but|instead|thay vao do)\b|[,;.!?]|$)/g,' ');}
  if(countryPattern.test(text))known=true;
 }
 return {known,corrected};
}
const country:Slot={key:'country',text:['Việc này liên quan đến quốc gia hoặc địa phương nào?','Um welches Land oder welchen Ort geht es?'],known:value=>countryState(value).known};
const marriageRegistration=/\b(?:dang ky ket hon|eheschliessung|heirat)\b/;
const registrationCountry:Pair=['Bạn định đăng ký kết hôn ở Việt Nam hay ở Đức? Hồ sơ cần chuẩn bị tùy nơi đăng ký.','Möchten Sie in Vietnam oder in Deutschland heiraten? Die nötigen Unterlagen hängen vom Ort der Eheschließung ab.'];
const cancellingContract=/\b(?:huy|cham dut) hop dong\b/;
const contractCancellationStage:Pair=['Bạn đã gửi yêu cầu hủy hợp đồng cho bên cung cấp chưa?','Haben Sie dem Anbieter den Widerruf oder die Kündigung bereits mitgeteilt?'];
const hasContractVersionHistory=(text:string)=>/\blich su sua doi hop dong dien tu\b/.test(text)
  &&/\b(?:hai phien ban|phien ban khac nhau|ban hop dong khac nhau)\b/.test(text)
  &&!/\b(?:gia mao|tranh chap|khoi kien)\b/.test(text);
const drivingLicenceMove=(text:string)=>/\bgiay phep lai xe\b[^.!?\n]*\bchuyen noi cu tru\b/.test(text);
const residenceAddressCorrection=(text:string)=>/\b(?:dinh chinh|cai chinh|sua)\b[^.!?\n]*\b(?:so nha|dia chi)\b[^.!?\n]*\bgiay xac nhan cu tru\b/.test(text);
const utilityAccountChange=(text:string)=>/\bdoi nguoi dung ten hop dong dien nuoc\b/.test(text);
const postContractConfidentiality=(text:string)=>/\bdieu khoan bao mat sau khi het hop dong\b/.test(text)&&/\b(?:cong khai|da dang)\b/.test(text);
const marriedSurnameChange=(text:string)=>/\bdoi ho sau ket hon\b/.test(text);
const foreignMarriageRecording=(text:string)=>/\bghi nhan (?:viec )?ket hon o nuoc ngoai\b/.test(text);
const refundOfficeAfterMove=(text:string)=>/\b(?:co quan|noi) tiep nhan ho so hoan thue\b/.test(text)&&/\b(?:doi|chuyen) noi cu tru\b/.test(text);
const multipleWageStatements=(text:string)=>/\bchung tu\b/.test(text)&&/\btien cong\b/.test(text)&&/\bhai (?:to chuc|noi|ben) chi tra\b/.test(text);
const workplaceChangeByEmail=(text:string)=>/\b(?:doi|thay doi) dia diem lam viec\b/.test(text)&&/\b(?:email|thu dien tu)\b/.test(text);
const insuranceContributionGap=(text:string)=>/\b(?:gian doan|thieu) (?:thoi gian )?dong bao hiem\b/.test(text)&&/\b(?:chung tu|xac nhan|doi chieu)\b/.test(text);
const childTravelWithGrandparents=(text:string)=>/\bgiay dong y cua cha me\b/.test(text)
 &&/\btre di (?:nuoc ngoai|cung ong ba)\b/.test(text)&&/\bong ba\b/.test(text);
const rentTransferReceipt=(text:string)=>/\b(?:yeu cau|xin) bien nhan tien thue\b/.test(text)&&/\bchuyen khoan\b/.test(text);
const rentAndManagementFees=(text:string)=>/\b(?:phan biet|so sanh|doi chieu)\b[^.!?\n]*\bphi quan ly\b[^.!?\n]*\btien thue\b/.test(text);
const marriageRecordCorrection=(text:string)=>/\b(?:sua|dinh chinh|cai chinh)\b[^.!?\n]*\bgiay (?:chung nhan )?ket hon\b/.test(text)
  &&/\b(?:danh may|ghi sai|loi ten|ho ten)\b/.test(text)
  &&!/\b(?:khieu nai|tranh chap|tu choi sua)\b/.test(text);
function slotText(slot:Slot,question:string):Pair{
 const text=normalized(question);
 if(slot.key==='country'&&marriageRegistration.test(text))return registrationCountry;
 if(slot.key==='timeline'&&cancellingContract.test(text))return contractCancellationStage;
 if(slot.key==='contract.kind'&&/\b(?:ban sao|ban chup)\b[^.!?]*\bhop dong\b/.test(text))
  return ['Hợp đồng bạn cần bản sao là hợp đồng lao động, thuê nhà, dịch vụ hay loại khác?','Benötigen Sie eine Kopie eines Arbeits-, Miet-, Dienstleistungs- oder eines anderen Vertrags?'];
 if(slot.key==='contract.kind'&&/\blich su sua doi hop dong\b/.test(text))
  return ['Hai bản hợp đồng này liên quan đến việc gì, chẳng hạn thuê nhà, mua bán hay cung cấp dịch vụ?','Geht es bei den Vertragsfassungen um Miete, Kauf, eine Dienstleistung oder etwas anderes?'];
 return slot.text;
}
const timelineStage=/\b(du dinh|du kien|dang tim hieu|chua bat dau|chua (?:thuc hien|ky|nop|trien khai)|(?:vua|moi) (?:thuc hien|ky|nop|mua|ban)|chuan bi|da (?:thuc hien|ky|nop|mua|ban|ket hon|trien khai|chuyen khoan|thanh toan)|dang (?:trien khai|thuc hien|kinh doanh)|geplant|planung|vorbereitung|bereits|noch nicht (?:begonnen|gestartet|unterschrieben|eingereicht))\b/;
const timelineDate=/\b((?:ngay|thang) \d{1,2}|nam 20\d\d|(?:hom|tuan|thang|nam) (?:qua|nay|truoc|sau|toi)|gestern|heute|morgen|(?:am|bis zum|frist bis) \d{1,2}|(?:nachste|letzte)(?:n|r)? (?:woche|monat|jahr))\b/;
function timelineKnown(value:string){
 let stage=false,date=false;
 for(const clause of value.split(/[\n;,]/)){
  const text=normalized(clause.normalize('NFC').replace(/vi[eệ]t nam/giu,'Vietnam'));
  const uncertain=/\b(chua ro|khong ro|chua biet|khong biet|chua xac dinh|weiss nicht|weiß nicht|unklar|unbekannt)\b/.test(text);
  const stageUnclear=uncertain&&/\b(thoi diem|giai doan|bat dau|thuc hien|ky|nop|chuyen khoan|thanh toan|zeitpunkt|beginn|begonnen|stadium|passiert|geschehen)\b/.test(text);
  const dateUnclear=uncertain&&/\b(thoi diem|thoi han|ngay|thang|nam|zeitpunkt|frist|termin)\b/.test(text);
  if(stageUnclear)stage=false;else if(timelineStage.test(text))stage=true;
  if(dateUnclear)date=false;else if(timelineDate.test(text))date=true;
 }
 return stage||date;
}
const timeline:Slot={key:'timeline',text:texts.timeline,known:timelineKnown};
const goalKnown=/\b(?:(?:xin|yeu cau|lay) (?:ban sao|trich luc|bien nhan)|dieu kien|thu tuc|giay to|giay phep|chi phi|rui ro|quyen|nghia vu|muc tieu|muon biet|can biet|quy trinh|voraussetzung\w*|verfahren|genehmigung|kosten|risik\w*|rechte|pflichten|ziel|mochte wissen)\b/;
// A fact is not complete forever: an explicit later uncertainty reopens only
// that fact. Uncertainty about costs/procedure must not erase a known choice.
function orderedFact(pattern:RegExp,subject:string){
 const uncertain='(?:chua ro|khong ro|chua biet|khong biet|chua xac dinh|chua quyet dinh|weiss nicht|weiß nicht|unklar|unbekannt|noch nicht entschieden)';
 const bridge='(?:[, ]+(?:la|ve|nen|chon|se|duoc|ist|sind|noch|welche|welcher|welches|die|der|das|es)){0,4}';
 const withdrawal=new RegExp('\\b'+uncertain+bridge+' (?:'+subject+')\\b|(?:^|[,.:!?]\\s*|\\b(?:aber|sondern|nhung|con) )(?:(?:die|der|das) )?(?:'+subject+')'+bridge+' '+uncertain+'\\b');
 const evaluate=(value:string)=>{
  let known=false,retracted=false;
  for(const clause of value.split(/[\n;]/)){
   const text=normalized(clause);
   if(withdrawal.test(text)){known=false;retracted=true;}
   else if(pattern.test(text)){known=true;retracted=false;}
  }
  return {known,retracted};
 };
 return Object.assign((value:string)=>evaluate(value).known,{retracted:(value:string)=>evaluate(value).retracted});
}
type Topic={id:string;match:RegExp;bare:RegExp;slots:Slot[]};
const topics:Topic[]=[
 {id:'investment',match:/\b(dau tu|gop von|investier\w*|investition\w*)\b/,bare:/^(?:dau tu|gop von|investieren|investition\w*)$/,slots:[
  {...country,text:['Bạn dự định đầu tư ở quốc gia nào?','In welchem Land möchten Sie investieren?']},
  {key:'investment.form',text:['Bạn đang cân nhắc thành lập doanh nghiệp, góp vốn, mua phần vốn hay hình thức đầu tư khác?','Planen Sie eine Unternehmensgründung, eine Beteiligung, einen Anteilskauf oder eine andere Investitionsform?'],known:orderedFact(/\b(thanh lap|mo cong ty|doanh nghiep|gop von|mua (?:phan von|co phan)|bat dong san|co phieu|quy dau tu|gmbh|grundung|unternehmen|beteiligung|anteil|immobilien|aktien|fonds)\b/,'hinh thuc(?: dau tu)?|phuong an(?: dau tu)?|loai hinh|investitionsform|rechtsform|anlageform')},
  timeline,{key:'investment.goal',text:['Bạn muốn làm rõ điều kiện, thủ tục, chi phí hay mục tiêu nào khác của kế hoạch đầu tư?','Möchten Sie Voraussetzungen, Verfahren, Kosten oder ein anderes Ziel Ihrer Investitionsplanung klären?'],known:goalKnown},
 ]},
 {id:'residence',match:/\b(visa|cu tru|dinh cu|quoc tich|aufenthalt\w*|einburger\w*)\b/,bare:/^(?:visa|cu tru|dinh cu|quoc tich|aufenthalt\w*|einburger\w*)$/,slots:[country,
  {key:'residence.purpose',text:['Mục đích dự định là học tập, làm việc, đoàn tụ hay việc khác?','Geht es um Studium, Arbeit, Familiennachzug oder einen anderen Aufenthaltszweck?'],known:orderedFact(/\b(hoc|lam viec|doan tu|du lich|studium|arbeit|familiennachzug|reise)\b/,'muc dich(?: cu tru)?|ly do|aufenthaltszweck|zweck')},timeline,
  {key:'residence.goal',text:['Bạn muốn làm rõ điều kiện, thủ tục hay vướng mắc nào về cư trú hoặc quốc tịch?','Welche Voraussetzungen, Verfahren oder Fragen zu Aufenthalt oder Staatsangehörigkeit möchten Sie klären?'],known:goalKnown}]},
 {id:'inheritance',match:/\b(thua ke|di chuc|di san|erbrecht|erbschaft|testament)\b/,bare:/^(?:thua ke|di chuc|erbrecht|erbschaft|testament)$/,slots:[country,
  {key:'inheritance.situation',text:['Bạn đang tìm hiểu việc lập di chúc hay việc phân chia di sản đã phát sinh?','Geht es um die Erstellung eines Testaments oder um einen bereits eingetretenen Erbfall?'],known:/\b(lap di chuc|phan chia|di san|nguoi thua ke|da mat|erstellung|erbfall|verstorben)\b/},
  {key:'parties',text:texts.parties,known:value=>partyFacts(value)},timeline]},
 {id:'family',match:/\b(ket hon|ly hon|hon nhan|cha nhan con|heirat|scheidung|ehe)\b/,bare:/^(?:ket hon|ly hon|hon nhan|heirat|scheidung|ehe)$/,slots:[country,
  {key:'family.situation',text:['Bạn đang tìm hiểu việc đăng ký, chấm dứt hôn nhân hay vấn đề liên quan đến con hoặc tài sản?','Geht es um Eheschließung, Scheidung oder Fragen zu Kindern oder Vermögen?'],known:value=>/\b(dang ky|cham dut|con|tai san|eheschlie|kind\w*|vermogen\w*)\b/.test(normalized(value.normalize('NFC').replace(/(?<!\p{L})còn(?!\p{L})/giu,'remaining')))},{...timeline,known:value=>timelineKnown(value)||/\b(da ly hon|da co (?:quyet dinh|ban an)|bereits geschieden|rechtskraftig geschieden)\b/.test(normalized(value))},{key:'parties',text:texts.parties,known:value=>partyFacts(value)}]},
 {id:'work',match:/\b(lao dong|viec lam|hop dong lao dong|hop dong(?=[^.!?\n]{0,60}\bdia diem lam viec\b)|ca lam(?: viec)?|thoi gio lam viec|sa thai|arbeits\w*|kundigung)\b/,bare:/^(?:lao dong|viec lam|hop dong lao dong|sa thai|arbeits\w*|kundigung)$/,slots:[country,
  {key:'work.workplace',text:['Địa điểm làm việc mới theo thông báo ở quốc gia nào?','In welchem Land liegt der neue Arbeitsort laut Mitteilung?'],known:value=>{
   const text=normalized(value);
   const changing=/\b(?:doi|thay doi) dia diem lam viec\b/.test(text);
   const crossBorder=/\bviet nam\b/.test(text)&&/\b(?:duc|deutschland)\b/.test(text);
   return !changing||!crossBorder||/\b(?:dia diem|noi) lam viec(?: moi)? (?:o|tai) (?:viet nam|duc)\b/.test(text);
  }},
  {key:'work.relationship',text:['Bạn hỏi với vai trò người lao động hay người sử dụng lao động? Hợp đồng đã được ký chưa?','Fragen Sie als Arbeitnehmer oder Arbeitgeber? Wurde der Vertrag bereits unterschrieben?'],known:/\b(nguoi lao dong|nguoi su dung lao dong|nhan vien|chu doanh nghiep|arbeitnehmer|arbeitgeber|mitarbeiter)\b/},timeline,
  {key:'work.goal',text:['Bạn muốn làm rõ việc ký hợp đồng, tiền lương, chấm dứt công việc hay vấn đề nào khác?','Geht es um Vertragsabschluss, Vergütung, Beendigung der Arbeit oder eine andere Frage?'],known:goalKnown}]},
 {id:'exam',match:/\b(thi(?: (?:mai|khong|chua|truot|do|bang|tieng|lai|nghe|tot nghiep|dai hoc))?|ky thi|phuc khao|prufung\w*|fuhrerscheinprufung|durchgefallen|bestehen)\b/,bare:/^(?:thi|ky thi|thi khong do|thi truot|prufung\w*)$/,slots:[
  {key:'exam.kind',text:['Bạn đang nói đến kỳ thi nào: bằng lái, ngoại ngữ, nghề nghiệp hay kỳ thi khác?','Um welche Prüfung geht es: Führerschein, Sprache, Beruf oder eine andere Prüfung?'],retry:['Đó là kỳ thi gì và do đơn vị nào tổ chức?','Wie heißt die Prüfung und wer führt sie durch?'],known:orderedFact(/\b(bang lai|lai xe|ielts|telc|goethe|b1|b2|a1|a2|ngoai ngu|tieng duc|tieng anh|nghe|tot nghiep|dai hoc|fuhrerschein\w*|sprachprufung|berufsprufung|abschlussprufung)\b/,'ky thi|thi gi|prufung\\w*')},
  country,
  {key:'exam.goal',text:['Bạn muốn làm rõ quyền phúc khảo, khiếu nại kết quả hay vấn đề nào khác sau kỳ thi?','Geht es um Einsicht, eine Überprüfung des Ergebnisses, einen Widerspruch oder ein anderes Anliegen?'],retry:['Bạn muốn được hỗ trợ điều gì về kết quả thi?','Was möchten Sie hinsichtlich des Prüfungsergebnisses klären?'],known:/\b(phuc khao|khieu nai|quyen|thu tuc|xem lai ket qua|widerspruch|einsicht|uberprufung|rechte|verfahren)\b/},timeline,
 ]},
 {id:'asset-division',match:/\bdanh muc tai san[^.!?\n]{0,28}truoc khi chia\b|^chia tai san$/,bare:/^chia tai san$/,slots:[country,
  {key:'asset-division.basis',text:['Bạn lập danh mục để chia di sản, chia tài sản khi ly hôn hay chia tài sản đồng sở hữu?','Geht es um einen Nachlass, die Vermögensaufteilung bei einer Scheidung oder die Aufteilung von Miteigentum?'],
   retry:['Các bên chia tài sản vì có người qua đời, vì ly hôn hay vì muốn chia tài sản đang sở hữu chung?','Wird das Vermögen wegen eines Erbfalls, einer Scheidung oder zur Aufteilung gemeinsamen Eigentums geteilt?'],
   known:/\b(?:chia di san|nguoi de lai di san|nguoi thua ke|ly hon|scheidung|dong so huu|miteigentum)\b/},
 ]},
 {id:'property',match:/\b(the chap|sang ten dat|chuyen nhuong dat|tang cho dat|nha dat|dat dai|manh dat|thua dat|ve dat|dat (?:cua|o|tai)|so do|so hong|bat dong san|mua nha|thue nha|immobilien|grundstuck\w*|miet\w*|hypothek)\b|^dat$/,bare:/^(?:the chap(?: tai san)?|nha dat|dat|dat dai|manh dat|thua dat|bat dong san|mua nha|thue nha|immobilien|grundstuck\w*|miet\w*|hypothek)$/,slots:[
  {...country,text:['Nhà hoặc mảnh đất bạn hỏi nằm ở Việt Nam, Đức hay nước khác?','In welchem Land liegt das Haus oder Grundstück?'],retry:['Bạn cho biết nhà hoặc mảnh đất ở Việt Nam, Đức hay nước khác nhé?','Liegt das Haus oder Grundstück in Vietnam, Deutschland oder einem anderen Land?']},
  {key:'property.transaction',text:['Bạn muốn hỏi về mua bán, sang tên, thế chấp hay vướng mắc nào của nhà đất?','Geht es um Kauf, Verkauf, Eigentumsübertragung, Miete, Besicherung oder ein anderes Anliegen?'],retry:['Cụ thể bạn muốn làm gì với nhà đất, hoặc đang gặp trở ngại gì?','Was möchten Sie mit der Immobilie konkret tun, oder welches Problem ist aufgetreten?'],known:orderedFact(/\b(mua|ban|thue|the chap|tang cho|sang ten|chuyen nhuong|tranh chap|cap so|tach thua|thu hoi|boi thuong|(?:kauf|verkauf|miet)(?:e|en|t|te|ten)?|hypothek|(?:eigentums)?ubertrag\w*|schenk\w*|streit)\b/,'giao dich|mua ban|sang ten|the chap|vorhaben|geschaft|(?:eigentums)?ubertragung')},
  {key:'property.ownership',text:['Mảnh đất hiện đứng tên ai và đã có giấy chứng nhận chưa? Bạn chỉ cần nói quan hệ, không cần gửi tên hoặc số giấy tờ.','Auf wen ist das Grundstück eingetragen und gibt es einen Eigentumsnachweis? Die Beziehung genügt; Namen oder Dokumentnummern sind nicht nötig.'],retry:['Bạn đang đứng tên trên giấy chứng nhận hay đất vẫn đứng tên người khác? Nếu chưa rõ, cứ nói phần bạn biết nhé.','Sind Sie selbst als Eigentümer eingetragen oder eine andere Person? Wenn Sie unsicher sind, nennen Sie nur die bekannten Angaben.'],known:value=>propertyFacts(value).complete},timeline,
  {key:'property.goal',text:['Bạn muốn làm rõ điều kiện, giấy tờ, thủ tục hay vướng mắc nào của giao dịch?','Welche Voraussetzungen, Unterlagen, Verfahren oder Schwierigkeiten des Geschäfts möchten Sie klären?'],known:goalKnown}]},
 {id:'tax',match:/\b(thue|steuer\w*|ke khai (?:khoan )?(?:thu lao|thu nhap|tien luong))\b/,bare:/^(?:thue|steuer\w*)$/,slots:[country,
  {key:'tax.activity',text:['Vấn đề thuế liên quan đến thu nhập, hoạt động kinh doanh, tài sản hay giao dịch nào?','Geht es um Einkommen, eine Geschäftstätigkeit, Vermögen oder ein bestimmtes Geschäft?'],known:/\b(thu nhap|thu lao|kinh doanh|tai san|tien luong|tien cong|einkommen|geschaft|vermogen|gehalt)\b/},timeline,
  {key:'tax.goal',text:['Bạn muốn làm rõ nghĩa vụ, cách kê khai, thời hạn hay vấn đề nào khác?','Geht es um Pflichten, die Erklärung, Fristen oder eine andere Frage?'],known:value=>goalKnown.test(value)||/\b(?:(?:xac dinh|kiem tra|can) chung tu|ke khai (?:khoan )?thu lao)\b/.test(normalized(value))}]},
 {id:'contract',match:/\b(hop dong|dienstleistungsvertrag\w*|vertrag\w*)\b/,bare:/^(?:hop dong|vertrag\w*)$/,slots:[country,
  {key:'contract.kind',text:['Đây là hợp đồng về việc gì và các bên có vai trò nào? Không cần nêu tên.','Worum geht es in dem Vertrag und welche Rollen haben die Parteien? Namen sind nicht erforderlich.'],known:/\b(mua ban|dich vu|vay|thue|kauf|dienstleistung(?:svertrag)?|darlehen|miet)\b/},timeline,
  {key:'contract.goal',text:['Bạn muốn làm rõ việc giao kết, thực hiện, chấm dứt hay vướng mắc nào khác?','Geht es um Abschluss, Erfüllung, Beendigung oder eine andere Vertragsfrage?'],known:goalKnown}]},
];
const vague=/^(?:xin chao|chao(?: ban)?|hello|hi|hallo|guten tag|toi (?:muon|can)(?: hoi| tu van| ho tro| giup do)?(?: ve phap luat)?|toi dang can(?: hoi| tu van| ho tro)?|tu van(?: phap luat)?|can giup do|ich (?:mochte|will|brauche)(?: fragen| hilfe| beratung| etwas fragen)?|hilfe(?: bitte)?)$/;
const stripPrefix=(value:string)=>value.replace(/^(?:toi (?:muon|can|dang can)(?: hoi| tim hieu| tu van)?(?: ve)?|cho (?:toi|minh) hoi(?: ve)?|ich habe eine frage (?:zu|zum|zur)|ve|zum|zur|uber)\s+/,'');
const topicIntent=/\b((?:toi|minh|em|anh|chi) (?:muon|can|hoi)|ich (?:mochte|will|habe eine frage)|bay gio|chuyen sang|doi chu de|cau hoi khac|jetzt|anderes thema)\b/;
const differentMatter=/\b(?:(?:manh dat|thua dat|can nha|bat dong san|hop dong|vu viec|ke hoach|ky thi) (?:khac|moi)|ander\w* (?:grundstuck\w*|haus|vertrag\w*|vorhaben|fall|prufung\w*))\b/;
const sameMatterReference=/\b(?:(?:manh dat|thua dat|can nha|bat dong san|hop dong|vu viec|ke hoach|ky thi) khac (?:nay|do|ay)|(?:das|dieses|dem|diesem|diesen|den) ander\w* (?:grundstuck\w*|haus|vertrag\w*|vorhaben|fall|prufung\w*))\b/;
const sameCountry=/\b(cung (?:o|tai|quoc gia|nuoc)|van (?:o|tai)|cung noi|same (?:country|place)|selben land|weiterhin dort|auch dort)\b/;
const taxResidency=/\b(?:cu tru (?:ve )?(?:thue|steuer)|cu tru (?:cho )?muc dich (?:thue|steuer)|steuerlich(?:e[nsrm]?)? ansassig\w*|steueransassig\w*)\b/g;
function findTopic(value:string){
 // Preserve the tax/rent distinction before removing Vietnamese accents.
 let text=normalized(value.normalize('NFC').replace(/(?<!\p{L})thì(?!\p{L})/giu,'THEN').replace(/(?<!\p{L})thuế(?!\p{L})/giu,'Steuer').replace(/(?<!\p{L})thuê(?!\p{L})/giu,'Miete'));
 if(/\b(khong phai|nicht)\b/.test(text))text=text.replace(/\b(?:khong phai|nicht)\b.*?(?=\b(?:ma|sondern|stattdessen)\b|[,;.!?]|$)/g,' ').split(/\b(?:ma|sondern|stattdessen)\b/).at(-1)||text;
 text=text.replace(taxResidency,'steuer')
  .replace(/\b(?:sau do|sau khi) (?:da )?(?:chuyen|doi) noi cu tru\b/g,'sau khi doi dia chi');
 return topics.map(topic=>({topic,index:topic.match.exec(text)?.index??Infinity})).sort((a,b)=>a.index-b.index).find(match=>match.index<Infinity)?.topic;
}
function intakeState(question:string){
 const lines=question.split('\n').map(line=>line.trim()).filter(Boolean),visits:Record<string,number>={};
 let topic:Topic|undefined,start=0,segment=0,priorCountry='';
 for(let i=0;i<lines.length;i++){
  const found=findTopic(lines[i]),line=normalized(lines[i]);if(!found)continue;
  const newIntent=topicIntent.test(line)||/^(?:ve|zum|zur|uber|con|the con|vay con|und(?: die| das| der)?|was ist mit)\b/.test(line);
  const asserted=line.replace(/\b(?:khong phai|nicht)\b.*?(?=\b(?:ma|sondern|stattdessen)\b|[,;.!?]|$)/g,' ');
  const anotherMatter=found.id===topic?.id&&differentMatter.test(asserted)&&!sameMatterReference.test(asserted)&&(newIntent||!/\bmoi\b/.test(asserted)||/\bkhac\b/.test(asserted));
  if(!topic||found.id!==topic.id&&newIntent||anotherMatter){
   const continuesUnclassifiedQuestion=!topic&&i>0&&!newIntent&&!differentMatter.test(asserted);
   const previous=lines.slice(start,i).join('\n');priorCountry=sameCountry.test(normalized(previous))&&countryState(priorCountry).known?priorCountry+'\n'+previous:previous;
   topic=found;if(!continuesUnclassifiedQuestion)start=i;segment++;visits[topic.id]=(visits[topic.id]||0)+1;
  }
 }
 const text=lines.slice(start).join('\n'),samePlace=sameCountry.test(normalized(text));
 return {topic,text,scope:topic?topic.id+(visits[topic.id]>1?'-'+visits[topic.id]:''):'',segment,countryText:samePlace&&countryState(priorCountry).known?priorCountry+'\n'+text:text};
}
export function currentIntakeContext(question:string){const state=intakeState(question);return {text:state.text,topic:state.topic?.id||null,scope:state.scope,countryKnown:countryState(state.countryText).known};}
// Definitions and general explanations have no personal case location to collect.
// A request to apply rules, compare countries or complete a procedure still needs context.
export function isGeneralExplanation(question:string){
 const text=normalized(currentIntakeContext(question).text);
 const taxQuestion=text.replace(taxResidency,'steuerwohnsitz');
 const latest=question.split('\n').at(-1)||question;
 const inquiry=normalized(latest);
 const knownTaxDeduction=/\b(?:duoc tru|duoc khau tru|absetzbar|abgezogen werden)\b/.test(inquiry)
  &&/\b(?:bao hiem|versicherung\w*)\b/.test(inquiry)&&/\b(?:thue|steuer\w*)\b/.test(inquiry);
 const taxResidenceComparison=/\b(?:ca nhan|nguoi) cu tru\b/.test(inquiry)
  &&/\b(?:ca nhan|nguoi) khong cu tru\b/.test(inquiry)
  &&/\bnghia vu thue\b/.test(inquiry)&&/\b(?:khac nhau|so sanh|phan biet)\b/.test(inquiry);
 if(taxResidenceComparison&&/[?？]\s*$/.test(latest)&&!/\b(?:toi|minh|cua em|cua anh|ho so)\b/.test(inquiry))return true;
 if(knownTaxDeduction&&/[?？]\s*$/.test(latest)&&countryState(latest).known
  &&!/\b(?:toi|minh|cua em|cua anh|ho so|ich|mein\w*)\b/.test(inquiry))return true;

 if(taxQuestion!==text&&/^(?:khi nao|truong hop nao|dieu kien nao|the nao la|wann|unter welchen voraussetzungen|was bedeutet|was ist)\b/.test(taxQuestion)&&!/\b(toi|minh|cua em|cua anh|ich|mein\w*|thu tuc|ke khai|steuererklarung)\b/.test(taxQuestion))return true;
 return /\b(la gi|co nghia la gi|khai niem|dinh nghia|giai thich khai niem|was (?:ist|sind|bedeutet)|definition|begriff)\b/.test(text)&&!/\b(truong hop (?:cua )?toi|cua toi|toi (?:dang|da|muon)|thu tuc|giay to|thoi han|dieu kien|o dau|quoc gia|viet nam|vietnam|duc|deutschland|mein\w*|ich|verfahren|frist\w*|voraussetzung\w*)\b/.test(text);
}
function remoteCancellationChecklist(text:string,latest:string){
 return /\b(?:huy|cham dut) hop dong\b[^.!?\n]*\bdich vu tu xa\b/.test(text)
  &&/\b(?:buoc (?:dau tien|tiep theo|can xac minh)|can kiem tra gi truoc|ly do yeu cau chi duoc noi mieng)\b/.test(latest)
  &&!/\b(?:khieu nai|tranh chap|yeu cau boi thuong|co quyen huy|huy co hieu luc)\b/.test(text);
}
export function remoteCancellationPreparation(question:string):string|null{
 const state=intakeState(question.replace(/\nCâu hỏi tiếp: /g,'\n'));
 const latest=normalized(state.text.split('\n').at(-1)||'');
 const context=normalized(state.text);
 if(!countryState(state.countryText).known||!remoteCancellationChecklist(context,latest))return null;
 if(/\btom tat\b/.test(latest))return 'Bước đầu là đối chiếu phần dịch vụ đã dùng với điều khoản hủy và lịch sử trao đổi. Còn cần xác minh đơn vị xử lý yêu cầu bổ sung giấy gì, qua kênh nào và trước thời điểm nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận kết quả hủy cho trường hợp này.';
 if(/\bhai buoc\b/.test(latest))return '1. So điều khoản hủy với phần dịch vụ đã dùng và lưu xác nhận đặt dịch vụ, yêu cầu hủy nếu có. 2. Kiểm tra mục bổ sung trong hồ sơ trực tuyến hoặc hỏi đơn vị xử lý xác nhận giấy cần nộp và cách gửi.';
 if(/\bly do yeu cau chi duoc noi mieng\b/.test(latest))return 'Ghi lại đơn vị nào đã nêu yêu cầu và họ muốn đối chiếu thông tin gì. Nếu chưa có thông báo bằng văn bản, hỏi đơn vị đang xử lý xác nhận mục cần bổ sung, rồi giữ lại cùng giấy tờ đặt dịch vụ và trao đổi về việc hủy.';
 if(/\b(?:noi mieng|trao doi mieng)\b/.test(context)&&/\b(?:bo sung|don vi xu ly)\b/.test(latest))
  return 'Mình chưa tìm thấy nguồn đã duyệt để xác định yêu cầu bổ sung này. Bước tiếp theo là hỏi đơn vị đã gửi yêu cầu xác nhận bằng văn bản họ cần bổ sung gì, gửi qua đâu và trước thời điểm nào. Bạn có thể giữ lại xác nhận đặt dịch vụ và các trao đổi về việc hủy để đối chiếu.';
 return 'Mình chưa tìm thấy nguồn đã duyệt cho quy trình hủy này. Trước tiên, bạn có thể kiểm tra mục hủy trong điều khoản đặt dịch vụ và lưu xác nhận đặt dịch vụ. Sau đó, đối chiếu phần dịch vụ đã dùng và xem email hoặc tin nhắn có ghi nhận yêu cầu hủy hay chưa. Bạn hiện có xác nhận bằng văn bản từ bên cung cấp không?';
}

function electronicCopyChecklist(text:string,latest:string){
 return /\b(?:ban sao|ban chup)\b[^.!?\n]*\bhop dong\b/.test(text)
  &&/\b(?:ky dien tu|ky so)\b/.test(text)
  &&/\b(?:buoc (?:nao can lam truoc|tiep theo|can xac minh|dau tien)|giay to (?:nao|gi) can doi chieu)\b/.test(latest)
  &&!/\b(?:co quyen|bat buoc|buoc ho cap|khieu nai|tranh chap|tu choi)\b/.test(latest);
}
export function electronicCopyPreparation(question:string):string|null{
 const state=intakeState(question.replace(/\nCâu hỏi tiếp: /g,'\n'));
 const latest=normalized(state.text.split('\n').at(-1)||'');
 if(state.topic?.id!=='contract'||!countryState(state.countryText).known||!electronicCopyChecklist(normalized(state.text),latest))return null;
 return 'Mình chưa tìm thấy nguồn đã duyệt trả lời trực tiếp về bản sao hợp đồng này. Trước tiên, bạn có thể tìm email xác nhận hoặc tài khoản trên nền tảng ký để kiểm tra còn tải được tệp đã ký hay không. Nếu không tải được, hãy ghi lại mã giao dịch hoặc ngày ký để hỏi bên đã gửi yêu cầu ký. Bạn vẫn truy cập được email hoặc tài khoản dùng để ký không?';
}

const isChecklistFollowup=(latest:string)=>/\b(?:giay to (?:nao|gi) can doi chieu|du kien (?:co the|can) doi chieu|tom tat (?:giup )?buoc dau tien)\b/.test(latest);
const isWorkScheduleComparison=(scheduleRequest:string)=>
 /\b(?:phan biet|so sanh|khac nhau)\b/.test(scheduleRequest)
  &&/\b(?:doi|thay doi) ca lam\b/.test(scheduleRequest)&&/\bthoi gio lam viec\b/.test(scheduleRequest)
  &&!/\b(?:tu choi|khieu nai|tranh chap|danh gia ho so)\b/.test(scheduleRequest);
export function workSchedulePreparation(question:string):string|null{
 const state=intakeState(question.replace(/\nCâu hỏi tiếp: /g,'\n'));
 const text=normalized(state.text),latest=normalized(state.text.split('\n').at(-1)||'');
 if(state.topic?.id!=='work'||!countryState(state.countryText).known
  ||!isWorkScheduleComparison(text)||(!isWorkScheduleComparison(latest)&&!isChecklistFollowup(latest)&&!/\b(?:tu kiem tra|hai buoc)\b/.test(latest)))return null;
 if(/\btom tat (?:giup )?buoc dau tien\b/.test(latest))
  return 'Bước đầu là so lịch ca cũ và mới với thời giờ ghi trong hợp đồng. Dữ kiện còn thiếu là lịch mới đổi khung giờ hay cũng đổi tổng số giờ làm mỗi tuần. Mình chưa tìm thấy nguồn đã duyệt trả lời trực tiếp cho việc phân biệt này.';
 if(/\bhai buoc\b/.test(latest))return '1. So lịch cũ với lịch mới để ghi lại giờ bắt đầu, giờ kết thúc và tổng giờ mỗi tuần. 2. Đối chiếu sự thay đổi đó với mục thời giờ làm việc trong hợp đồng hoặc phụ lục và lưu tin nhắn thông báo.';
 if(/\btu kiem tra\b/.test(latest))return 'Bạn có thể tự ghi số giờ từng ca và tổng giờ làm của mỗi tuần trước và sau khi đổi lịch. Chỉ cần mô tả phần nào đổi, không cần gửi ảnh hợp đồng hay tin nhắn.';
 if(isWorkScheduleComparison(latest)&&!/\bgiay to (?:nao|gi) can doi chieu\b/.test(latest))return 'Trước hết, kiểm tra tin nhắn báo ca mới ghi ngày bắt đầu áp dụng và khung giờ nào. Sau đó xem lịch mới có đổi tổng số giờ đã ghi trong hợp đồng hay chỉ đổi thời điểm làm. Mình chưa tìm thấy nguồn đã duyệt xác nhận cách áp dụng cho trường hợp cụ thể.';
 return 'Mình chưa tìm thấy nguồn đã duyệt trả lời trực tiếp. Bạn có thể đối chiếu giờ bắt đầu, giờ kết thúc và tổng số giờ mỗi tuần trong lịch cũ và lịch mới với mục thời giờ làm việc trong hợp đồng hoặc phụ lục. Thông báo mới chỉ đổi khung giờ của ca hay còn đổi tổng số giờ làm việc?';
}

function residenceReplacement(request:string,context:string){
 return /\b(?:cap lai|doi|thay|dinh chinh|cap nhat)\b[^.!?]*\b(?:the|giay(?: to)?) cu tru\b/.test(request)
  &&/\b(?:bi hong|bi mat|ghi sai|sai thong tin|doi ten|doi ho ten)\b/.test(request)
  &&!/\b(?:bi tu choi|khieu nai|tranh chap|ho so cua toi)\b/.test(context);
}
export function residenceNameChangePreparation(question:string):string|null{
 const state=intakeState(question.replace(/\nCâu hỏi tiếp: /g,'\n'));
 const text=normalized(state.text),latest=normalized(state.text.split('\n').at(-1)||'');
 if(state.topic?.id!=='residence'||!countryState(state.countryText).known
  ||(!isChecklistFollowup(latest)&&!/\b(?:hai buoc can xac minh|tu kiem tra|phieu hen|du kien co the dung ngay|chua lay duoc them giay to)\b/.test(latest)&&!residenceReplacement(latest,text))||!residenceReplacement(text,text)||!/\b(?:doi ten|doi ho ten)\b/.test(text))return null;
 if(/\bphieu hen\b/.test(latest))return /\bkhong ghi\b/.test(latest)
  ?'Có. Hỏi đơn vị ghi trên phiếu cuộc hẹn dùng để đối chiếu quyết định đổi tên hay cập nhật giấy cư trú, và họ có cần xem hộ chiếu hiện tại không.'
  :'Kiểm tra phiếu điện tử ghi đơn vị, ngày hẹn và giấy cần mang. Nếu nội dung hẹn chưa rõ, hỏi đơn vị đó có cần đối chiếu quyết định đổi tên với hộ chiếu và giấy cư trú hiện có không.';
 if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng quyết định đổi tên để đối chiếu cách ghi họ tên trên hộ chiếu và giấy cư trú. Còn cần xác minh nơi tiếp nhận có thể xử lý giấy cư trú dựa trên quyết định hay muốn xem hộ chiếu đã cập nhật.';
 if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi tiếp nhận: Tôi có thể mang quyết định đổi tên và hộ chiếu hiện tại để đối chiếu trước không, và cuộc hẹn dùng để kiểm tra hồ sơ hay cập nhật giấy cư trú?';
 if(/\btom tat\b/.test(latest))return 'Bước đầu là xem quyết định đổi tên ghi đầy đủ tên cũ và tên mới hay chưa. Còn cần xác minh giấy cư trú và hộ chiếu đang ghi tên nào, rồi hỏi nơi xử lý cần cập nhật giấy nào trước. Mình chưa tìm thấy nguồn đã duyệt xác nhận thứ tự cụ thể.';
 if(/\b(?:tu kiem tra|du kien co the doi chieu)\b/.test(latest))return 'Bạn có thể tự so cách ghi họ tên và ngày sinh trên quyết định đổi tên, hộ chiếu và giấy cư trú. Ghi riêng giấy nào còn tên cũ, không cần gửi ảnh hoặc số giấy tờ khi mô tả.';
 if(/\bgiay to (?:nao|gi) can doi chieu\b/.test(latest))return 'Trước hết, đối chiếu họ tên trên quyết định đổi tên, hộ chiếu hiện tại và giấy tờ cư trú. Kiểm tra giấy nào ghi cả hai tên và giấy nào mới chỉ ghi tên cũ.';
 if(/\b(?:hai buoc|theo thu tu)\b/.test(latest)){
  return 'Đối chiếu tên trên quyết định đổi tên với hộ chiếu và giấy cư trú hiện tại. Sau đó hỏi nơi tiếp nhận họ cần giấy nào được cập nhật trước hoặc có thể đối chiếu qua quyết định đổi tên. Mình chưa tìm thấy nguồn đã duyệt xác nhận thứ tự cho trường hợp này.';
 }
 return 'Mình chưa tìm thấy nguồn đã duyệt cho thứ tự cập nhật giấy tờ trong trường hợp này. Để chuẩn bị, bạn có thể đối chiếu họ tên trên quyết định đổi tên, hộ chiếu hiện tại và giấy tờ cư trú. Hãy ghi lại giấy tờ nào còn tên cũ để hỏi nơi tiếp nhận cần cập nhật giấy tờ nào trước.';
}

export function damagedResidenceDocumentPreparation(question:string):string|null{
 const state=intakeState(question.replace(/\nCâu hỏi tiếp: /g,'\n'));
 const text=normalized(state.text),latest=normalized(state.text.split('\n').at(-1)||'');
 if(state.topic?.id!=='residence'||!countryState(state.countryText).known||!residenceReplacement(text,text)
  ||!/\bbi hong\b/.test(text)||(!isChecklistFollowup(latest)&&!/\b(?:hai buoc can xac minh|tu kiem tra|du kien co the dung ngay|chua lay duoc them giay to)\b/.test(latest)&&!residenceReplacement(latest,text)))return null;
 if(/\bdu kien co the dung ngay\b/.test(latest))return 'Ghi lại những mục còn đọc được trên giấy cư trú, như ngày hết hạn và cơ quan cấp nếu thấy rõ. Còn cần hỏi nơi nhận họ có thể đối chiếu trực tiếp giấy bị hỏng hay cần thêm giấy tờ nhận dạng.';
 if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi tiếp nhận: Tôi có thể mang giấy cư trú bị hỏng đến kiểm tra trước không, và nếu có mục không đọc được thì cần giấy nào để đối chiếu?';
 if(/\btom tat\b/.test(latest))return 'Bước đầu là ghi loại giấy cư trú, cơ quan cấp và những mục còn đọc được như ngày hết hạn. Còn cần xác minh nơi tiếp nhận có cần xem giấy hỏng hoặc đối chiếu giấy khác. Mình chưa tìm thấy nguồn đã duyệt xác nhận danh sách hồ sơ cấp lại trong trường hợp này.';
 if(/\b(?:hai buoc|theo thu tu)\b/.test(latest)){
  return 'Trước hết, xác định loại giấy cư trú và các mục còn đọc được. Sau đó hỏi nơi tiếp nhận họ cần xem giấy hỏng hay cần giấy khác để đối chiếu. Mình chưa tìm thấy nguồn đã duyệt xác nhận hồ sơ cấp lại cho trường hợp này.';
 }
 if(/\b(?:tu kiem tra|du kien co the doi chieu)\b/.test(latest))return 'Bạn có thể tự ghi phần nào còn nhìn rõ, chẳng hạn ảnh, ngày hết hạn hoặc tên cơ quan cấp, và phần nào đã hỏng. Nếu hỏi tiếp, chỉ cần mô tả những mục đó, không cần gửi ảnh hoặc số giấy tờ.';
 if(/\bgiay to (?:nao|gi) can doi chieu\b/.test(latest))return 'Đối chiếu giấy cư trú bị hỏng với giấy tờ tùy thân đang dùng và bản sao của giấy cư trú nếu có. Ghi riêng mục nào còn đọc được để hỏi nơi nhận họ cần xem giấy nào khi xử lý.';
 return 'Bạn có thể ghi lại loại giấy, cơ quan cấp và các mục còn đọc được như ngày hết hạn. Giữ giấy hỏng để hỏi nơi tiếp nhận cách đối chiếu. Mình chưa tìm thấy nguồn đã duyệt xác nhận danh sách giấy tờ cần nộp.';
}

const asksForCrossBorderSteps=(text:string)=>/\b(?:phan biet|tach) (?:hai )?buoc\b/.test(text)&&/\b(?:duc|viet nam)\b/.test(text);

const addressHistoryEvidence=(text:string)=>/\b(?:lich su (?:cac )?dia chi (?:da )?dang ky|chung minh (?:da )?chuyen khoi dia chi cu)\b/.test(text);

const multipageCopySealEvidence=(text:string)=>/\bdau giap lai\b/.test(text)&&/\bban sao nhieu trang\b/.test(text)&&/\btrang bo sung khong co dau\b/.test(text);
const incompleteCopyEvidence=(text:string)=>/\bban sao\b/.test(text)
 &&/\b(?:chi co mot mat|thieu mot mat)\b/.test(text)
 &&/\b(?:hai mat|ca hai mat)\b/.test(text);

const maritalStatusPeriod=(text:string)=>/\b(?:xac nhan|chung nhan) tinh trang hon nhan\b/.test(text)
  &&/\b(?:giai doan|thoi gian|tung o nuoc ngoai)\b/.test(text)
  &&!/\b(?:khieu nai|tranh chap|tu choi cap|ket luan vu viec)\b/.test(text);

const birthRecordNationality=(text:string)=>/\bbo sung quoc tich\b/.test(text)
 &&/\bgiay khai sinh\b/.test(text);

const inheritedEquityDocuments=(text:string)=>/\bdi san\b/.test(text)
 &&/\b(?:phan gop von|phan von gop|co phan)\b/.test(text)&&/\bgiay (?:to )?so huu\b/.test(text);

const multipleWillWitnesses=(text:string)=>/\bnguoi lam chung\b/.test(text)
 &&/\bnhieu ban di chuc\b/.test(text)&&/\bngay lap khac nhau\b/.test(text);

const absentHeirEvidence=(text:string)=>/\b(?:ho so|giay to)\b[^.!?]*\bnguoi thua ke\b/.test(text)
 &&/\b(?:o nuoc khac|o nuoc ngoai|khong the ve)\b/.test(text);

const foreignDivorceRecordEvidence=(text:string)=>/\bquyet dinh ly hon\b/.test(text)
 &&/\bcap nhat giay to gia dinh\b/.test(text)&&/\b(?:co quan nuoc ngoai cap|co quan duc cap)\b/.test(text);

const parentChildRecordEvidence=(text:string)=>/\b(?:chung minh|xac nhan) quan he (?:me con|cha con)\b/.test(text)
 &&/\b(?:ho tich|giay khai sinh)\b/.test(text);

const disputedSignatureDocument=(text:string)=>/\btai lieu doi chieu\b/.test(text)
 &&/\bphu nhan chu ky\b/.test(text)&&/\bkhong co ban cung goc\b/.test(text);
const signedElectronicDocument=(text:string)=>/\b(?:chung nhan|chung thuc|xac minh)\b[^.!?]*\bban dien tu\b/.test(text)
 &&/\b(?:ky so|chu ky so)\b/.test(text);

const taxPenaltyReceiptEvidence=(text:string)=>/\bchung tu nop phat\b/.test(text)&&/\bthue goc\b/.test(text);

const invoiceAdjustmentEvidence=(text:string)=>/\bhoa don dieu chinh\b/.test(text)
 &&/\bchung tu huy giao dich\b/.test(text);

const overtimeAndBonusEvidence=(text:string)=>/\btien lam them\b/.test(text)
 &&/\bthuong theo hieu qua\b/.test(text)&&/\b(?:phan biet|doi chieu|so sanh)\b/.test(text);

const cashReceiptReconciliation=(text:string)=>/\bbien nhan tien mat\b/.test(text)
 &&/\bso giao dich\b/.test(text);

const custodyDecisionCopy=(text:string)=>/\bban sao\b/.test(text)
 &&/\bquyet dinh (?:ve )?quyen nuoi con\b/.test(text);

const overpaymentReceiptEvidence=(text:string)=>/\bchung tu thue nop thua\b/.test(text)
 &&/\bbien nhan nop tien\b/.test(text);

const travelReimbursementEvidence=(text:string)=>/\bhoan tra chi phi (?:di )?cong tac\b/.test(text)
 &&/\b(?:bang luong|tra cung luong)\b/.test(text);

const projectCompensationEvidence=(text:string)=>/\bke khai\b/.test(text)
 &&/\bthu lao (?:theo )?(?:tung )?du an\b/.test(text);

const unsignedWorkHandover=(text:string)=>/\bgiay ban giao cong viec\b/.test(text)
 &&/\bben nhan chua ky\b/.test(text)&&/\bnguoi than\b/.test(text);
const assetDocumentHandover=(text:string)=>/\bbien nhan giao giay to tai san\b/.test(text)
 &&/\b(?:ban chinh|ban goc)\b/.test(text);

const leaveCarryoverEvidence=(text:string)=>/\b(?:nghi phep|ngay phep)\b/.test(text)
 &&/\b(?:chuyen|chuyen tiep) sang nam sau\b/.test(text);

const incomeEvidenceAfterFiling=(text:string)=>/\b(?:bo sung|phat hien)\b/.test(text)
 &&/\bchung tu thu nhap\b/.test(text)&&/\bsau (?:khi )?quyet toan\b/.test(text);

const translationAppendixEvidence=(text:string)=>/\b(?:phu luc ban dich|phu luc cua ban dich)\b/.test(text)
 &&/\b(?:dinh lai|dinh kem|cap sau)\b/.test(text);

const coOwnedAssetEvidence=(text:string)=>/\b(?:co quan tiep nhan|noi tiep nhan|noi nhan)\b/.test(text)
 &&/\b(?:tai san dong so huu|tai san so huu chung)\b/.test(text);

const transferPendingTranscript=(text:string)=>/\bchuyen truong giua nam\b/.test(text)
 &&/\bbang diem\b/.test(text)&&/\bchua phat hanh\b/.test(text);
const enrollmentIdentityEvidence=(text:string)=>/\bho so (?:nhap hoc|nhap truong)\b/.test(text)
 &&/\b(?:doi thong tin ca nhan|sua (?:ho )?ten|ten moi)\b/.test(text);

const warrantyRepairComparison=(text:string)=>/\bbao hanh san pham\b/.test(text)&&/\bsua chua co phi\b/.test(text);
const deliveryTimestampEvidence=(text:string)=>/\bxac nhan giao hang\b/.test(text)&&/\bmui gio\b/.test(text);
const carrierHandoverEvidence=(text:string)=>/\b(?:ben van chuyen|don vi van chuyen)\b/.test(text)
 &&/\b(?:chuyen giao hang|tra lai cho|ban giao hang)\b/.test(text)
 &&/\b(?:chua co chu ky|khong co chu ky|thong bao)\b/.test(text);

const inheritanceNameChange=(text:string)=>/\b(?:chung minh|xac nhan) quan he thua ke\b/.test(text)
  &&/\b(?:doi ho|doi ten|ho ten da doi)\b/.test(text)
  &&!/\b(?:tranh chap|khieu nai|tu choi|ket luan vu viec)\b/.test(text);

const travelInsuranceDates=(text:string)=>/\bbao hiem du lich\b/.test(text)
  &&/\b(?:doi lich trinh|thay doi lich trinh)\b/.test(text)
  &&/\b(?:ghi ngay cu|ngay bao hiem cu|thoi han bao hiem cu)\b/.test(text)
  &&!/\b(?:tu choi chi tra|tranh chap|khieu nai|yeu cau boi thuong)\b/.test(text);

const familyAddressRegistration=(text:string)=>/\bdang ky noi o\b/.test(text)
 &&/\bthanh vien gia dinh\b/.test(text)&&/\b(?:chua co nha rieng|o cung|o nho)\b/.test(text);

const hostedAddressEvidence=(text:string)=>/\b(?:chung minh|xac minh) quyen su dung dia chi\b/.test(text)
 &&/\bo nho\b/.test(text)&&/\b(?:khong co hop dong thue|phieu hen)\b/.test(text);

const marriageRecordCopyEvidence=(text:string)=>/\b(?:cap lai|xin) ban sao\b/.test(text)
 &&/\bgiay (?:dang ky |chung nhan )?ket hon\b/.test(text);

const birthExtractForEnrollment=(text:string)=>/\btrich luc (?:giay )?khai sinh\b/.test(text)
 &&/\b(?:nhap hoc|nhap truong)\b/.test(text);

const scholarshipProgramChange=(text:string)=>/\bhoc bong\b/.test(text)
 &&/\b(?:doi|thay doi) chuong trinh hoc\b/.test(text)&&/\b(?:quyet dinh|giay to)\b/.test(text);

const translationAndNotarizationComparison=(text:string)=>/\b(?:phan biet|so sanh)\b/.test(text)
 &&/\bcong chung (?:hop dong|giao dich)\b/.test(text)&&/\b(?:xac nhan|chung thuc) chu ky nguoi dich\b/.test(text);

const renamedPlaceRecord=(text:string)=>/\bdia danh hanh chinh da doi ten\b/.test(text)
 &&/\bdung o thoi diem cap\b/.test(text);
const oldCopyAfterRenumbering=(text:string)=>/\bban sao cu\b/.test(text)
 &&/\bgiay to goc\b/.test(text)&&/\b(?:thay so|doi so)\b/.test(text);

const creditTransferEvidence=(text:string)=>/\b(?:chuyen tiep|chuyen doi|cong nhan) tin chi\b/.test(text)
 &&/\b(?:hai truong|thang diem)\b/.test(text);

const originalLostAfterTranslation=(text:string)=>/\b(?:tai lieu|giay to)\b/.test(text)
 &&/\b(?:that lac|bi mat) sau khi dich\b/.test(text);

function childTravelPreparation(text:string,latest:string):string|null{
 if(!childTravelWithGrandparents(text))return null;
 if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi tiếp nhận: Trẻ đi cùng ông bà thì giấy đồng ý cần ai ký, và họ cần xem bản gốc hay chấp nhận hình thức khác cho hành trình này?';
 if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dữ kiện đã rõ là trẻ đi cùng ông bà. Ghi lại điểm đến, điểm quá cảnh nếu có và ai sẽ ký giấy đồng ý để kiểm tra yêu cầu của từng nơi.';
 if(/\btom tat\b/.test(latest))return 'Bước đầu là ghi hành trình và người đi cùng trẻ. Còn cần xác minh nơi kiểm tra giấy yêu cầu chữ ký của ai và cần hình thức nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu cho hành trình này.';
 if(/\bhai buoc\b/.test(latest))return '1. Xác định điểm đi, điểm đến, điểm quá cảnh và người đi cùng trẻ. 2. Hỏi nơi kiểm tra giấy đồng ý họ cần ai ký và cần đối chiếu giấy tờ nào của trẻ và ông bà.';
 if(/\bthong tin nao con can\b/.test(latest))return 'Nơi xử lý đã rõ. Còn cần biết trẻ sẽ đến nước nào, có quá cảnh không và giấy đồng ý sẽ được kiểm tra ở đâu. Các dữ kiện đó giúp hỏi đúng yêu cầu cho trường hợp trẻ đi cùng ông bà.';
 return null;
}

function foreignPaternityRecordPreparation(text:string,latest:string):string|null{
 if(!/\bghi nhan viec cha nhan con\b/.test(text)||!/\bvan ban xac nhan\b/.test(text))return null;
 if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi tiếp nhận: Tôi có thể dùng văn bản xác nhận việc cha nhận con của cơ quan nước ngoài để kiểm tra sơ bộ không, và cần bổ sung gì sau khi xác định được nơi cấp?';
 if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng văn bản hiện có để ghi lại tên cơ quan, ngày ban hành và phần xác nhận quan hệ cha con. Còn cần xác minh quốc gia cấp nếu chưa rõ và hỏi nơi tiếp nhận muốn đối chiếu bản nào.';
 if(/\btom tat\b/.test(latest))return 'Bước đầu là xác định văn bản do cơ quan nào cấp và ghi nhận việc gì. Còn cần đối chiếu hình thức văn bản với yêu cầu của nơi xử lý. Mình chưa tìm thấy nguồn đã duyệt xác nhận văn bản hiện có đủ cho hồ sơ.';
 if(/\bhai buoc\b/.test(latest))return '1. Kiểm tra cơ quan cấp, ngày cấp và nội dung xác nhận việc cha nhận con. 2. Hỏi nơi xử lý họ cần xem bản gốc, bản dịch hay giấy bổ sung để đối chiếu.';
 if(/\bthong tin nao con can\b/.test(latest))return 'Nơi xử lý đã rõ. Đọc trên văn bản để xác định cơ quan và quốc gia đã cấp, ngày cấp và nội dung ghi nhận quan hệ cha con. Sau đó hỏi nơi tiếp nhận cần đối chiếu văn bản theo hình thức nào.';
 return null;
}

export function documentEvidencePreparation(question:string):string|null{
 const state=intakeState(question.replace(/\nCâu hỏi tiếp: /g,'\n'));
 const text=normalized(state.text),latest=normalized(state.text.split('\n').at(-1)||'');
 if(!countryState(state.countryText).known||/\b(?:tu choi|khieu nai|tranh chap|tinh giup|ket luan vu viec)\b/.test(text))return null;
 const followup=isChecklistFollowup(latest)||/\b(?:hai buoc can xac minh|theo thu tu)\b/.test(latest);
 if(foreignDivorceRecordEvidence(text)&&(followup||foreignDivorceRecordEvidence(latest)||asksForCrossBorderSteps(latest)||/\b(?:tu kiem tra|du kien co the dung ngay|chua lay duoc them giay to|ban chup|chua co huong dan)\b/.test(latest))){
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng tên cơ quan ban hành, ngày quyết định và thông tin còn đọc được để đối chiếu với giấy tờ gia đình cần cập nhật. Còn cần hỏi nơi nhận tài liệu nào phải được xuất trình và họ muốn xác minh nội dung gì từ nơi cấp.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi tiếp nhận: Tôi có thể dùng tài liệu đang có để đối chiếu trước nội dung quyết định ly hôn không, và nếu chưa lấy được bản gốc thì họ cần xác nhận nào từ cơ quan ban hành?';
  if(/\btom tat\b/.test(latest))return 'Bước đầu là xác định giấy tờ gia đình cần cập nhật và đối chiếu với quyết định ly hôn đang có. Còn cần xác minh nơi nhận cần loại bản nào và có yêu cầu giấy xác nhận từ nơi cấp hay không. Mình chưa tìm thấy nguồn đã duyệt xác nhận thủ tục cụ thể.';
  if(/\bhai buoc\b/.test(latest))return '1. Ghi cơ quan ban hành, ngày quyết định, thông tin có thể đọc được và loại bản đang có. 2. Hỏi nơi nhận giấy tờ gia đình họ cần đối chiếu nội dung nào và cần bản chính, bản sao hay tài liệu bổ sung.';
  if(asksForCrossBorderSteps(latest))return 'Ở nước cấp, hỏi cơ quan ban hành cách lấy bản quyết định hoặc giấy xác nhận còn thiếu. Ở nơi cập nhật giấy tờ gia đình, hỏi họ cần đối chiếu nội dung nào và tiếp nhận tài liệu do nước ngoài cấp theo hình thức nào.';
  if(/\b(?:kha ro|chua lay lai)\b/.test(latest))return 'Dùng bản chụp rõ để ghi lại cơ quan cấp, ngày và thông tin về hiệu lực nếu có. Trước khi nộp, hỏi đúng nơi nhận họ cần xem bản gốc hay chấp nhận hình thức khác trong lúc bạn chưa lấy lại được bản gốc.';
  if(/\bban chup\b/.test(latest))return 'Kiểm tra bản chụp có đủ trang và đọc được cơ quan ban hành, ngày, số quyết định nếu có. Mình chưa tìm thấy nguồn đã duyệt xác nhận bản chụp đủ để cập nhật hồ sơ.';
  if(/\b(?:tu kiem tra|du kien co the doi chieu)\b/.test(latest))return 'Bạn có thể so phần họ tên, ngày và tình trạng được ghi trên quyết định với giấy tờ gia đình cần cập nhật. Ghi lại mục nào không khớp mà không cần gửi tên hoặc ảnh giấy tờ.';
  if(/\bchua co huong dan\b/.test(latest))return 'Hỏi nơi nhận họ cần xác minh việc ly hôn hay chỉ cần cập nhật một mục cụ thể trong giấy tờ. Nêu loại quyết định và nơi ban hành để họ chỉ rõ giấy tờ cần đối chiếu.';
  return 'Đối chiếu quyết định ly hôn với giấy tờ gia đình bạn muốn cập nhật. Ghi lại cơ quan ban hành, ngày quyết định và thông tin nào cần sửa. Mình chưa tìm thấy nguồn đã duyệt xác nhận danh mục giấy tờ cụ thể.';
 }
 if(rentTransferReceipt(text)){
  if(/\bchua chuyen ho so\b/.test(latest))return 'Hỏi trước đơn vị xác nhận vẫn đang giữ hồ sơ, dùng ngày nộp ban đầu để họ tra. Hỏi họ cần đối chiếu giao dịch trả tiền thuê nào và có cần xác nhận việc chủ nhà đổi tài khoản nhận không.';
  if(/\bho so cu\b/.test(latest))return 'Giữ biên nhận nộp hồ sơ và ngày nộp, rồi đối chiếu giao dịch trả tiền thuê với kỳ đang được xem xét. Nếu hồ sơ còn ở nơi đã nhận, hỏi nơi đó cách bổ sung chứng từ chuyển khoản và xác nhận của chủ nhà.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi đơn vị đang giữ hồ sơ: Tôi có thể dùng chứng từ chuyển khoản để đối chiếu trước kỳ tiền thuê không, và nếu chủ nhà đã đổi tài khoản thì cần xác nhận thêm thông tin nào?';
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng ngày giao dịch, số tiền và nội dung chuyển khoản để đối chiếu kỳ thuê. Còn cần xác minh thời điểm chủ nhà đổi tài khoản và giao dịch nào họ đã ghi nhận khi lập biên nhận.';
  if(/\btom tat\b/.test(latest))return 'Bước đầu là đối chiếu kỳ tiền thuê với ngày, số tiền và tài khoản nhận trên chứng từ. Còn cần xác nhận khoản nào chủ nhà đã ghi nhận và nơi giữ hồ sơ cần xem giấy nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận chứng từ hiện có đủ cho hồ sơ.';
  if(/\bhai buoc\b/.test(latest))return '1. Đặt chứng từ chuyển khoản cạnh thông báo đổi tài khoản và đối chiếu ngày, số tiền và kỳ thuê. 2. Hỏi chủ nhà xác nhận giao dịch nào họ đã nhận, rồi hỏi nơi đang giữ hồ sơ cách bổ sung biên nhận.';
  return 'Kiểm tra chứng từ chuyển khoản theo kỳ tiền thuê, ngày và tài khoản nhận. Giữ thông báo đổi tài khoản nếu có để đối chiếu thời điểm thay đổi, rồi hỏi chủ nhà xác nhận khoản đã nhận. Mình chưa tìm thấy nguồn đã duyệt xác nhận chứng từ hiện có đủ cho hồ sơ.';
 }
 const travelPreparation=childTravelPreparation(text,latest);
 if(travelPreparation)return travelPreparation;
 const paternityPreparation=foreignPaternityRecordPreparation(text,latest);
 if(paternityPreparation)return paternityPreparation;
 if(parentChildRecordEvidence(text)&&(followup||asksForCrossBorderSteps(latest)||/\b(?:quan he (?:me con|cha con)|tu kiem tra)\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Bước đầu là xác định giấy nào ghi quan hệ cha hoặc mẹ với con. Còn cần đối chiếu phần họ tên khác nhau và hỏi nơi nhận có yêu cầu thêm xác nhận không. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu cụ thể.';
  if(/\bhai buoc\b/.test(latest))return '1. Xem giấy hộ tịch nào ghi quan hệ và đánh dấu sự khác nhau trong cách viết tên trên các giấy. 2. Hỏi nơi nhận họ cần giấy chứng minh quan hệ, giấy giải thích phần tên khác nhau, hay cả hai.';
  if(/\b(?:tu kiem tra|du kien co the doi chieu)\b/.test(latest))return 'Bạn có thể tự so phần họ, tên đệm, tên và dấu trên từng giấy, rồi ghi riêng giấy nào thể hiện quan hệ cha hoặc mẹ với con. Chỉ cần mô tả phần khác nhau khi hỏi tiếp, không cần gửi tên đầy đủ hoặc ảnh.';
  if(asksForCrossBorderSteps(latest))return 'Ở nơi cấp, xác định giấy nào ghi quan hệ cha hoặc mẹ với con và ghi lại phần tên khác nhau. Ở nơi nộp, hỏi cơ quan tiếp nhận cần đối chiếu giấy nào và cần thêm gì để xác nhận hai cách ghi tên. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu cụ thể.';
  return followup
   ?'Đối chiếu giấy nào ghi quan hệ cha hoặc mẹ với con, giấy nào ghi tên khác dấu và cơ quan nào cấp từng giấy. Hỏi nơi nhận họ cần đối chiếu tên hay cần thêm giấy thể hiện quan hệ. Mình chưa tìm thấy nguồn đã duyệt xác nhận hồ sơ cụ thể.'
   :'Trước hết, xác định giấy hộ tịch nào ghi thông tin của cả cha hoặc mẹ và con. Tách phần chứng minh quan hệ khỏi phần đối chiếu tên trên hai giấy. Mình chưa tìm thấy nguồn đã duyệt để xác nhận nơi nhận sẽ chấp nhận giấy nào.';
 }
 if(birthRecordNationality(text)&&(followup||birthRecordNationality(latest)||/\b(?:du kien co the dung ngay|chua lay duoc them giay to|noi xu ly|thong tin nao con can)\b/.test(latest))){
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng giấy khai sinh đã cấp để ghi lại cơ quan cấp, ngày cấp và mục quốc tịch còn trống. Còn cần xác minh nơi nhận muốn đối chiếu giấy nào có ghi quốc tịch của trẻ.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi tiếp nhận: Tôi có thể dùng giấy khai sinh đã cấp để kiểm tra trước việc thiếu mục quốc tịch không, và cần bổ sung giấy nào để đối chiếu quốc tịch của trẻ?';
  if(/\btom tat\b/.test(latest))return 'Bước đầu là kiểm tra giấy khai sinh và ghi lại cơ quan đã cấp, ngày cấp và mục quốc tịch đang để trống. Còn cần xác minh nơi tiếp nhận cần giấy nào để đối chiếu mục đó. Mình chưa tìm thấy nguồn đã duyệt xác nhận hồ sơ cụ thể.';
  if(/\bhai buoc\b/.test(latest))return '1. Xem mục quốc tịch trên giấy khai sinh và ghi lại thông tin cơ quan cấp. 2. Hỏi nơi tiếp nhận họ cần đối chiếu giấy tờ nào để làm rõ mục còn thiếu và có cần xem bản chính không.';
  return 'Cần làm rõ mục quốc tịch đang để trống hay có ghi chú khác, giấy do cơ quan nào cấp và hiện có giấy tờ nào ghi quốc tịch của trẻ. Bạn chỉ cần mô tả loại giấy đang có, không cần gửi tên hoặc ảnh giấy tờ của trẻ.';
 }
 if(disputedSignatureDocument(text)){
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi tiếp nhận họ có thể dùng tệp hiện có để đối chiếu sơ bộ phần chữ ký không, và họ cần cơ quan cấp xác nhận thông tin nào khi không có bản giấy gốc.';
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Giữ nguyên tệp đang có và lưu thông tin về nơi nhận tệp, thời điểm nhận và cơ quan đứng tên trên giấy. Còn cần xác minh cơ quan cấp có thể xác nhận việc ban hành và chữ ký bằng cách nào.';
  if(/\btom tat\b/.test(latest))return 'Bước đầu là giữ nguyên tệp và thông tin về nguồn nhận. Còn cần xác minh cơ quan cấp có bản hoặc xác nhận để đối chiếu chữ ký không và nơi tiếp nhận cần xem gì. Mình chưa tìm thấy nguồn đã duyệt xác nhận tệp hiện có đủ để xác minh chữ ký.';
  if(asksForCrossBorderSteps(latest))return 'Ở nơi cấp giấy, hỏi cơ quan ban hành cách xác nhận tài liệu và có dữ liệu để đối chiếu chữ ký không. Ở nơi sẽ sử dụng giấy, hỏi đơn vị tiếp nhận họ muốn kiểm tra tài liệu đang có hay cần thêm xác nhận từ cơ quan cấp.';
  if(/\bhai buoc\b/.test(latest))return '1. Giữ nguyên tệp, ghi tên cơ quan cấp, ngày ghi trên giấy và nguồn nhận tệp. 2. Hỏi cơ quan cấp cách kiểm tra chữ ký, rồi hỏi nơi tiếp nhận họ cần tài liệu nào để đối chiếu.';
  if(/\bchua co huong dan\b/.test(latest))return 'Hỏi nơi nhận họ nghi ngờ thông tin nào về chữ ký và cần xác nhận từ ai. Nêu rõ hiện chỉ có tệp và hỏi họ có thể xem tệp để xác định bước kiểm tra tiếp theo không.';
  return 'Giữ nguyên tệp đang có và lưu kênh đã nhận tệp. Kiểm tra tên cơ quan cấp, ngày ban hành và thông tin về chữ ký nếu đọc được, rồi hỏi nơi nhận họ cần tài liệu nào để đối chiếu. Mình chưa tìm thấy nguồn đã duyệt xác nhận chữ ký trong trường hợp này.';
 }
 if(signedElectronicDocument(text)&&(followup||/\b(?:ban dien tu|ban dich|noi mieng|xu ly truc tuyen)\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Bước đầu là tìm đúng tệp điện tử gốc và xem cơ quan nào ký số. Còn cần xác minh đơn vị xử lý muốn kiểm tra chữ ký trên tệp hay cần thêm xác nhận từ nơi cấp. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu cụ thể của hồ sơ này.';
  if(/\bhai buoc\b/.test(latest))return '1. Giữ nguyên tệp điện tử gốc và ghi cơ quan ký, ngày ký nếu xem được. 2. Hỏi đơn vị tiếp nhận qua kênh của hồ sơ họ cần tải tệp gốc hay cần thêm giấy để xác minh.';
  if(/\bxu ly truc tuyen\b/.test(latest))return 'Mở thông báo bổ sung trong hồ sơ trực tuyến, xem họ yêu cầu tệp gốc có chữ ký số hay xác nhận khác. Nếu mục đó chưa rõ, hỏi đơn vị đã gửi thông báo họ sẽ kiểm tra chữ ký số bằng cách nào và nhận tệp qua đâu.';
  if(/\bnoi mieng\b/.test(latest))return 'Ghi lại nội dung được báo và kiểm tra có yêu cầu bằng văn bản trong hồ sơ không. Nếu chưa có, hỏi đơn vị xử lý xác nhận họ muốn kiểm tra nội dung tệp, chữ ký số hay thông tin về cơ quan đã cấp.';
  if(/\bban dich\b/.test(latest))return 'Giữ tệp gốc có chữ ký số. Hỏi nơi nhận họ cần dịch nội dung nào, chấp nhận hình thức bản dịch nào và có cần nộp kèm tệp gốc để kiểm tra chữ ký không. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu cụ thể.';
  return followup
   ?'Giữ tệp điện tử gốc và hỏi nơi nhận họ có tiếp nhận tệp có chữ ký số hay cần xác nhận khác từ nơi cấp. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu của nơi nhận trong trường hợp này.'
   :'Bạn có thể xác định cơ quan cấp và tệp điện tử gốc có chữ ký số. Hỏi nơi nhận họ muốn kiểm tra tệp gốc bằng cách nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận cách chứng nhận cụ thể.';
 }
 if(originalLostAfterTranslation(text)&&(followup||originalLostAfterTranslation(latest)||/\b(?:tu kiem tra|hai buoc|phieu nhan)\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Bước đầu là đối chiếu bản dịch với phiếu nhận theo tên tài liệu, ngày giao và số trang nếu có. Còn cần xác minh bên nhận đã trả bản gốc chưa và có lưu xác nhận bàn giao không. Mình chưa tìm thấy nguồn đã duyệt xác nhận hồ sơ chứng minh việc thất lạc.';
  if(/\btu kiem tra\b/.test(latest))return 'Xem phiếu nhận ghi nhận bên nào đã cầm tài liệu, ngày nào và có hẹn trả giấy gốc không. So thông tin đó với email hoặc tin nhắn bàn giao nếu còn. Bạn không cần gửi ảnh giấy tờ cá nhân.';
  if(/\bhai buoc\b/.test(latest))return 'Trước hết, giữ phiếu nhận và bản dịch để đối chiếu tên, ngày và số trang. Sau đó hỏi bên dịch họ còn giữ bản gốc hay có ghi nhận thời điểm trả, và xin phản hồi bằng văn bản.';
  return 'Giữ nguyên bản dịch, phiếu nhận tài liệu và trao đổi về việc giao nhận. Ghi lại tài liệu nào chưa thấy, ai đã nhận và thời điểm bàn giao gần nhất. Mình chưa tìm thấy nguồn đã duyệt xác nhận bộ chứng từ cụ thể.';
 }
 if(creditTransferEvidence(text)&&(followup||creditTransferEvidence(latest)||/\b(?:tu kiem tra|hai buoc)\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Bước đầu là lập danh sách học phần đã học, số tín chỉ và thang điểm. Còn cần hỏi trường nhận cách đối chiếu nội dung và quy đổi điểm. Mình chưa tìm thấy nguồn đã duyệt xác nhận cách trường sẽ xử lý.';
  if(/\bhai buoc\b/.test(latest))return 'Trước hết, đối chiếu học phần dự định chuyển với đề cương và số tín chỉ đã học. Sau đó hỏi trường nhận họ cần bảng điểm, mô tả học phần hay xác nhận thang điểm theo hình thức nào.';
  if(/\btu kiem tra\b/.test(latest))return 'Bạn có thể lập bảng đối chiếu theo từng học phần: tên môn, số tín chỉ, điểm và thang điểm tối đa. Đánh dấu những mục chưa có đề cương hoặc chưa rõ cách quy đổi để hỏi trường nhận.';
  return 'Ghi lại tên môn, số tín chỉ, kết quả và thang điểm ở trường cũ. Hỏi trường nhận họ đối chiếu theo nội dung học phần hay theo quy định chuyển tín chỉ riêng. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu của trường.';
 }
 if(renamedPlaceRecord(text)){
  if(/\bban chup\b/.test(latest))return /\b(?:kha ro|chua lay lai)\b/.test(latest)
   ?'Dùng bản chụp để đọc chính xác địa danh và ngày cấp trước. Sau đó đối chiếu tên cũ với tên hiện nay và hỏi nơi nhận có thể dùng bản chụp để tra trước hay cần bản gốc.'
   :'Kiểm tra bản chụp còn đọc được địa danh, ngày cấp và tên cơ quan cấp không. Ghi lại mục còn thiếu để hỏi nơi tiếp nhận cách đối chiếu.';
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng tên địa danh và ngày cấp còn đọc được để xác định giấy đang ghi tên nào. Còn cần đối chiếu văn bản đổi tên và hỏi nơi nhận họ cần xác nhận tên cũ, tên mới hay yêu cầu cập nhật giấy.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi nhận: Tôi có thể dùng giấy đang có để tra địa danh theo ngày cấp trước không, và cần tài liệu nào để xác nhận tên cũ và tên hiện nay chỉ cùng một địa bàn?';
  if(/\btom tat\b/.test(latest))return 'Bước đầu là ghi tên địa danh và ngày cấp trên giấy. Còn cần xác minh mốc đổi tên và yêu cầu của nơi nhận. Mình chưa tìm thấy nguồn đã duyệt xác nhận giấy này có phải cập nhật hay không.';
  if(/\bhai buoc\b/.test(latest))return '1. Đối chiếu ngày cấp giấy với ngày địa danh đổi tên. 2. Hỏi nơi tiếp nhận họ cần giấy xác nhận liên hệ giữa hai tên hay muốn cơ quan cấp cập nhật giấy.';
  return 'Trước hết, ghi tên địa danh trên giấy và ngày cấp, rồi tìm mốc đổi sang tên hiện tại. Hỏi nơi nhận họ cần xác nhận hai tên cùng chỉ một địa bàn hay có yêu cầu khác với hồ sơ này.';
 }
 if(oldCopyAfterRenumbering(text)&&(followup||oldCopyAfterRenumbering(latest)||/\b(?:ban chup|hai buoc|noi mieng|xu ly truc tuyen|tu kiem tra)\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Bước đầu là đối chiếu giấy tờ có số mới với bản sao đã nộp và thông báo đổi số nếu có. Còn cần hỏi nơi đang xử lý họ cần cập nhật giấy nào và bằng cách nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận bản sao cũ còn dùng được cho hồ sơ này.';
  if(/\bban chup\b/.test(latest))return 'Kiểm tra bản chụp thể hiện số cũ hay số mới. Giữ thông báo đổi số nếu có và hỏi nơi xử lý họ cần bản chụp nào để đối chiếu. Bạn không cần gửi số giấy tờ trong cuộc trò chuyện này.';
  if(/\bhai buoc\b/.test(latest))return 'Trước hết, đối chiếu giấy có số mới với bản đã nộp để biết thông tin nào thay đổi. Sau đó hỏi nơi xử lý có cần thông báo đổi số, bản sao mới hoặc giấy khác để nối hai số hay không.';
  if(/\bxu ly truc tuyen\b/.test(latest))return 'Mở yêu cầu bổ sung trong hồ sơ trực tuyến, kiểm tra mục cần bổ sung, hạn phản hồi nếu có và đường dẫn nộp trong hồ sơ. Hỏi đơn vị xử lý trên kênh đó họ cần bản có số mới hay thêm giấy đối chiếu hai số. Bạn không cần gửi mã hồ sơ hoặc số giấy tờ trong cuộc trò chuyện này.';
  if(/\bnoi mieng\b/.test(latest))return 'Ghi lại nội dung đã được nói và kiểm tra hồ sơ có thông báo bổ sung ghi rõ giấy nào đang thiếu hay không. Nếu chưa thấy, hỏi nơi đang xử lý xác nhận mục cần bổ sung và họ muốn đối chiếu số cũ với số mới bằng giấy nào.';
  if(/\btu kiem tra\b/.test(latest))return 'Bạn có thể so ngày cấp, cơ quan cấp và mục nào đã đổi giữa bản sao cũ và giấy hiện tại. Kiểm tra thông báo đổi số có liên kết hai giấy hay không, không cần gửi số thật hoặc ảnh.';
  if(/\bgiay to (?:nao|gi) can doi chieu\b/.test(latest))return 'Đối chiếu bản sao đã nộp với giấy mới và thông báo đổi số nếu có. Xem giấy nào thể hiện số cũ, giấy nào thể hiện số mới và giấy nào giúp nối hai thông tin.';
  return 'Ghi lại giấy đã nộp đang dùng số cũ hay số mới, ngày đổi số và loại xác nhận đổi số đang có. Hỏi đúng nơi đã nhận hồ sơ họ cần bổ sung bản nào để đối chiếu. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu cụ thể.';
 }
 if(translationAndNotarizationComparison(text)&&(followup||translationAndNotarizationComparison(latest)||/\b(?:phieu hen|du kien co the dung ngay|chua lay duoc them giay to|bao gia|ban dich|tu kiem tra|hai buoc)\b/.test(latest))){
  if(/\bphieu hen\b/.test(latest))return /\bkhong ghi\b/.test(latest)
   ?'Có. Hỏi đơn vị ghi trên phiếu hẹn cuộc hẹn dành cho công chứng hợp đồng, xác nhận chữ ký người dịch hay cả hai, và cần mang tài liệu nào.'
   :'Xem phiếu điện tử ghi đơn vị tiếp nhận và nội dung hẹn gì. Đối chiếu với hai dòng trên báo giá để biết mục nào cần hỏi lại trước ngày hẹn.';
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng hai mục trên báo giá để xác định tài liệu gắn với từng dịch vụ. Nếu phiếu hẹn chỉ ghi ngày, còn cần xác minh cuộc hẹn xử lý mục nào và sẽ có giấy gì sau đó.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi đơn vị tiếp nhận: Với báo giá có cả công chứng hợp đồng và xác nhận chữ ký người dịch, cuộc hẹn của tôi xử lý mục nào và tôi cần mang tài liệu gì để đối chiếu?';
  if(/\btom tat\b/.test(latest))return 'Bước đầu là tách hai mục trong báo giá theo tài liệu được xử lý: hợp đồng và bản dịch. Còn cần hỏi bên lập báo giá họ sẽ thực hiện việc gì ở mỗi mục và nơi nhận có yêu cầu cả hai không. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu của hồ sơ này.';
  if(/\btu kiem tra\b/.test(latest))return 'Bạn có thể tự tách hai dòng trong báo giá theo tên dịch vụ, giấy được xử lý và mức phí. Đánh dấu dòng nào đề cập hợp đồng, dòng nào đề cập bản dịch hoặc chữ ký của người dịch. Không cần gửi ảnh báo giá.';
  if(/\bgiay to (?:nao|gi) can doi chieu\b/.test(latest))return 'Đặt báo giá cạnh hợp đồng và bản dịch nếu bạn đang có cả hai. Đối chiếu tên giấy ghi trên từng dòng báo giá để biết đơn vị cung cấp định xử lý giấy nào.';
  if(/\b(?:tu kiem tra|hai buoc)\b/.test(latest))return 'Đối chiếu tên từng dịch vụ với tài liệu đi kèm, rồi hỏi nơi nhận họ cần xác minh hợp đồng hay chữ ký người dịch. Giữ riêng thông tin của từng mục để kiểm tra chi phí và giấy tờ cần nộp.';
  return 'Ghi riêng mục công chứng hợp đồng và mục xác nhận chữ ký người dịch trên báo giá. Hỏi đơn vị cung cấp họ xử lý giấy nào ở từng mục, rồi kiểm tra với nơi nhận họ cần mục nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu cụ thể.';
 }
 if(scholarshipProgramChange(text)&&(followup||scholarshipProgramChange(latest)||/\b(?:tu kiem tra|du kien co the dung ngay|chua lay duoc them giay to|hai buoc|uy quyen|thong tin nao con can)\b/.test(latest))){
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng tên chương trình cũ và thời gian hỗ trợ ghi trong quyết định cấp học bổng để đối chiếu với thông tin chương trình mới. Còn cần xác minh ngày bắt đầu chương trình mới và đơn vị cấp học bổng muốn nhận thông báo hay hồ sơ cập nhật.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi đơn vị cấp học bổng: Tôi có thể gửi trước quyết định ghi chương trình cũ để đối chiếu không, và cần giấy nào về chương trình mới để cập nhật hồ sơ?';
  if(/\btom tat\b/.test(latest))return 'Bước đầu là đối chiếu tên chương trình trong quyết định học bổng với xác nhận chương trình mới. Còn cần hỏi đơn vị cấp học bổng họ yêu cầu thông báo, hồ sơ cập nhật hay quyết định mới. Mình chưa tìm thấy nguồn đã duyệt xác nhận việc đổi chương trình ảnh hưởng thế nào đến học bổng này.';
  if(/\bhai buoc\b/.test(latest))return 'Trước hết, đánh dấu những mục trong quyết định học bổng ghi chương trình cũ. Tiếp theo, hỏi đơn vị cấp học bổng cần đối chiếu xác nhận đổi chương trình hoặc thông báo nào để cập nhật hồ sơ.';
  if(/\btu kiem tra\b/.test(latest))return 'So ngày bắt đầu chương trình mới với thời gian hỗ trợ ghi trong quyết định. Sau đó tìm điều khoản về đổi chương trình hoặc nghĩa vụ thông báo để hỏi đơn vị cấp học bổng. Bạn có thể tự đối chiếu và không cần gửi ảnh giấy tờ.';
  if(/\b(?:mau uy quyen|chua ky)\b/.test(latest))return 'Hỏi đơn vị cấp học bổng mẫu hiện có dành cho việc nộp hộ hay cho cả việc ký và cập nhật hồ sơ, ai cần ký và họ nhận qua kênh nào. Đối chiếu tên chương trình trên mẫu với quyết định cấp học bổng trước khi dùng. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu của đơn vị này.';
  if(/\buy quyen\b/.test(latest))return 'Trước khi chuẩn bị giấy ủy quyền, hỏi đơn vị cấp học bổng người thân có thể thay bạn làm việc nào khi đổi chương trình. Nêu rõ bạn cần họ chỉ nộp hồ sơ hay cũng cần ký và nhận phản hồi. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu của đơn vị này.';
  if(/\bthong tin nao con can\b/.test(latest))return 'Sau khi đã xác định nơi xử lý, còn cần biết quyết định học bổng ghi chương trình cũ đến khi nào, chương trình mới bắt đầu ngày nào và đơn vị cấp học bổng đã hướng dẫn cập nhật chưa. Dùng những mốc đó để hỏi họ cần đối chiếu giấy nào.';
  return 'Xem quyết định học bổng ghi tên chương trình, thời gian hỗ trợ và điều kiện cập nhật hồ sơ ra sao. Đối chiếu với thông báo đổi chương trình rồi hỏi đơn vị cấp học bổng cần giấy tờ nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu cụ thể.';
 }
 if(birthExtractForEnrollment(text)&&(followup||birthExtractForEnrollment(latest)||/\b(?:ban dich|ban chup|ban goc|hai buoc|tu kiem tra)\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Bước đầu là xác định bạn đang có bản trích lục do cơ quan cấp hay chỉ có bản chụp. Còn cần hỏi cơ sở nhập học họ chấp nhận bản nào và có yêu cầu bản dịch không. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu của cơ sở này.';
  if(/\bban dich\b/.test(latest))return 'Hỏi cơ sở nhập học họ cần dịch từ bản trích lục hay từ giấy gốc, chấp nhận hình thức bản dịch nào và có cần nộp kèm giấy đã dùng để dịch không. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu cụ thể.';
  if(/\bban chup\b/.test(latest))return 'Kiểm tra bản chụp có đọc được thông tin và cơ quan cấp hay không. Hỏi cơ sở nhập học họ có thể dùng bản chụp để đối chiếu trước hay cần bản trích lục do cơ quan cấp. Mình chưa tìm thấy nguồn đã duyệt xác nhận bản chụp có thể thay giấy gốc.';
  if(/\bhai buoc\b/.test(latest))return 'Trước hết, xác minh loại giấy đang có với nơi đã cấp. Sau đó hỏi cơ sở nhập học họ cần kiểm tra bản do cơ quan cấp, bản gốc hay bản dịch kèm theo. Mình chưa tìm thấy nguồn đã duyệt xác nhận loại giấy họ chấp nhận.';
  if(/\btu kiem tra\b/.test(latest))return 'Bạn có thể tự xem tên loại giấy, ngày cấp và cơ quan cấp trên bản đang có. Ghi cả cách cơ sở nhập học mô tả giấy cần nộp để tìm điểm chưa khớp. Bạn không cần gửi ảnh hoặc thông tin của trẻ.';
  if(/\bgiay to (?:nao|gi) can doi chieu\b/.test(latest))return 'Đối chiếu bản trích lục hoặc giấy khai sinh bạn đang giữ với yêu cầu ghi trong thông báo nhập học. Nếu thông báo dùng chữ bản chính mà không ghi loại giấy, hỏi cơ sở tiếp nhận họ cần xem giấy nào.';
  return 'Ghi lại bạn đang có bản trích lục hay bản chụp và giấy nào còn thiếu. Hỏi cơ sở nhập học họ cần bản chính để đối chiếu hay chấp nhận loại giấy đang có. Mình chưa tìm thấy nguồn đã duyệt xác nhận giấy tờ cụ thể.';
 }
 if(marriageRecordCopyEvidence(text)&&(followup||marriageRecordCopyEvidence(latest)||/\b(?:ban dich|tu kiem tra)\b/.test(latest))){
  if(/\bban dich\b/.test(latest))return 'Hỏi nơi nhận cần dịch bản sao nào, chấp nhận hình thức bản dịch nào và có cần nộp kèm giấy dùng để dịch không. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu cụ thể của nơi nhận.';
  if(/\btom tat\b/.test(latest))return 'Bước đầu là ghi lại năm và nơi đăng ký kết hôn. Còn cần xác minh nơi giữ thông tin đăng ký có thể tra theo dữ kiện nào và nơi nhận hồ sơ yêu cầu loại bản sao nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận thủ tục cụ thể.';
  if(/\bhai buoc\b/.test(latest))return '1. Tìm năm và nơi đăng ký trên giấy tờ đang có. 2. Hỏi đơn vị lưu đăng ký họ có thể tra theo những dữ kiện đó hay cần thêm thông tin khi bạn không nhớ số giấy.';
  if(/\b(?:tu kiem tra|du kien co the doi chieu)\b/.test(latest))return 'Bạn có thể tự kiểm tra năm đăng ký, tên cơ quan ghi trên giấy tờ cũ và xem có ghi số đăng ký ở phần đầu hoặc cuối tài liệu không. Nếu hỏi tiếp ở đây, chỉ cần mô tả mục nào bạn đã tìm được, không cần gửi ảnh.';
  if(/\bgiay to (?:nao|gi) can doi chieu\b/.test(latest))return 'Nếu có, đối chiếu bản chụp giấy đăng ký cũ, giấy hẹn hoặc hồ sơ từng nộp có ghi năm và nơi đăng ký. Ghi riêng những mục còn thiếu để hỏi đơn vị lưu đăng ký họ có thể tra theo thông tin nào.';
  return 'Ghi lại năm và nơi đăng ký kết hôn. Hỏi đơn vị lưu thông tin đăng ký họ có thể đối chiếu bằng các dữ kiện nào khi bạn không nhớ số giấy. Mình chưa tìm thấy nguồn đã duyệt xác nhận hồ sơ cụ thể.';
 }
 if(multipleWillWitnesses(text)&&!willWitnessAndRepresentation(text)&&(followup||multipleWillWitnesses(latest)||/\btu kiem tra|du kien co the dung ngay|chua lay duoc them giay to\b/.test(latest))){
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng ngày lập để xếp riêng từng bản di chúc, rồi ghi bản nào có chữ ký và mục làm chứng. Còn cần đối chiếu bản gốc, xác minh ai ký ở mỗi bản và phần nào đã bị sửa nếu có.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi đang xem hồ sơ: Trong các bản di chúc có ngày lập khác nhau, nên đối chiếu bản gốc nào trước và cần kiểm tra chữ ký hay phần ghi người làm chứng ở bản đó?';
  if(/\btom tat\b/.test(latest))return 'Bước đầu là xếp các bản theo ngày lập và ghi ai được ghi là người làm chứng ở từng bản. Còn cần xác minh bản gốc, chữ ký và các chỗ sửa nếu có. Mình chưa tìm thấy nguồn đã duyệt xác nhận hiệu lực hay vai trò của từng người trong trường hợp này.';
  if(/\bhai buoc\b/.test(latest))return '1. Lập bảng từng bản di chúc theo ngày lập, chữ ký và phần ghi người làm chứng. 2. Đánh dấu phần khác nhau giữa các bản và hỏi nơi đang xem xét hồ sơ họ cần đối chiếu bản gốc nào.';
  if(/\btu kiem tra\b/.test(latest))return 'Bạn có thể tự ghi số trang, ngày lập và mục nào ghi người làm chứng ở từng bản. Khi hỏi tiếp, chỉ cần mô tả mục khác nhau, không cần gửi ảnh hoặc tên.';
  if(/\bgiay to (?:nao|gi) can doi chieu\b/.test(latest))return 'Đối chiếu các bản di chúc đang có với phần chữ ký, ngày lập và ghi chú về việc làm chứng trên từng bản. Ghi riêng bản nào chỉ có bản sao thay vì suy ra vai trò từ một bản khác.';
  return 'Trước hết, giữ riêng từng bản di chúc và ghi ngày lập, ai ký và phần nào ghi nhận người làm chứng. Mình chưa tìm thấy nguồn đã duyệt xác nhận vai trò của từng người đối với các bản này.';
 }
 if(willWitnessAndRepresentation(text)&&(followup||/\buy quyen\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Bước đầu là lập danh sách các bản di chúc, ngày lập và người được ghi là làm chứng ở từng bản. Còn cần xác định người thân sẽ thay bạn làm việc gì và nơi tiếp nhận chấp nhận cách ủy quyền nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận vai trò hay hiệu lực của từng bản.';
  if(/\bhai buoc\b/.test(latest))return '1. Ghi riêng ngày lập, người ký và người được ghi là làm chứng trên từng bản di chúc. 2. Hỏi nơi tiếp nhận người thân có thể thay bạn nộp giấy, xin thông tin hay nhận phản hồi, và cần xác nhận việc đại diện thế nào.';
  if(/\b(?:mau uy quyen|chua ky)\b/.test(latest))return 'Hỏi nơi tiếp nhận ai cần ký mẫu ủy quyền, mẫu cho phép người thân làm việc nào và chấp nhận nộp qua kênh nào. Việc một người có tên trên di chúc với tư cách làm chứng là dữ kiện riêng cần ghi lại theo từng bản.';
  return 'Trước khi làm giấy ủy quyền, ghi rõ người thân sẽ thay bạn nộp tài liệu, xin thông tin hay nhận kết quả. Hỏi nơi tiếp nhận họ cần xác nhận việc đại diện ra sao. Bạn có thể tự đối chiếu ngày lập và tên người làm chứng trên từng bản mà không gửi ảnh.';
 }
 if(inheritanceNameChange(text)&&(followup||asksForCrossBorderSteps(latest)||/\b(?:ban chup|ban goc|chua co huong dan)\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Bước đầu là so tên trên giấy chứng minh quan hệ với tên trên giấy tờ hiện tại. Còn cần xác minh quyết định đổi họ có nối được hai tên và nơi nhận cần loại bản nào để đối chiếu. Mình chưa tìm thấy nguồn đã duyệt xác nhận hồ sơ cụ thể.';
  if(/\bhai buoc\b/.test(latest))return '1. Ghi lại giấy nào thể hiện quan hệ và giấy nào nối tên cũ với tên mới. 2. Hỏi nơi nhận họ muốn đối chiếu bản nào và xác minh với cơ quan cấp cách lấy tài liệu bổ sung nếu còn thiếu.';
  if(asksForCrossBorderSteps(latest))return 'Ở nơi cấp quyết định đổi họ, hỏi cách kiểm tra quyết định ghi tên cũ và tên mới. Ở nơi nhận hồ sơ, hỏi họ cần tài liệu nào để đối chiếu việc đổi tên và giấy nào để chứng minh quan hệ thừa kế.';
  if(/\b(?:kha ro|chua lay lai)\b/.test(latest))return 'Dùng bản chụp rõ để đối chiếu cách ghi hai tên và phát hiện phần còn thiếu. Trước khi nộp, hỏi nơi tiếp nhận họ có cần xem bản gốc hoặc xác nhận thêm từ cơ quan cấp không.';
  if(/\bban chup\b/.test(latest))return 'Kiểm tra bản chụp có thấy cả tên cũ, tên mới, ngày cấp và cơ quan cấp không. Bạn có thể tự ghi lại các mục đọc được mà không gửi ảnh. Mình chưa tìm thấy nguồn đã duyệt xác nhận nơi nhận chấp nhận bản chụp.';
  return 'Nếu nơi nhận chưa hướng dẫn, hỏi riêng họ cần đối chiếu việc đổi tên bằng giấy nào và cần chứng minh quan hệ bằng giấy nào. Mô tả loại giấy tờ đang có là đủ để hỏi bước đầu.';
 }
 if(travelInsuranceDates(text)&&(followup||/\b(?:ho so cu|chua chuyen ho so|moc nop ban dau)\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Bước đầu là đối chiếu thời hạn trên hợp đồng bảo hiểm với lịch trình mới. Còn cần xác minh nơi đang giữ hồ sơ chấp nhận cập nhật giấy nào và bên bảo hiểm có thể xác nhận thời hạn mới ra sao. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu cụ thể.';
  if(/\bhai buoc\b/.test(latest))return '1. So ngày đi và về mới với thời hạn ghi trên chứng từ đã nộp và đánh dấu phần thay đổi. 2. Dùng mốc nộp ban đầu để hỏi đơn vị đang giữ hồ sơ họ cần chứng từ cập nhật nào và nộp qua đâu.';
  if(/\b(?:chua chuyen ho so|moc nop ban dau)\b/.test(latest))return 'Hỏi trước đơn vị đã nhận và xác nhận vẫn đang giữ hồ sơ. Nêu ngày nộp ban đầu và phần lịch trình đã đổi, rồi hỏi cách bổ sung chứng từ bảo hiểm. Giữ lại phản hồi để dùng nếu hồ sơ được chuyển sau đó.';
  return 'Trong lúc hồ sơ cũ đang được xử lý, giữ xác nhận ngày nộp và bản bảo hiểm đã gửi. So thời hạn trên bản đó với lịch trình mới để xác định ngày nào cần cập nhật, rồi hỏi đơn vị đang giữ hồ sơ cách bổ sung.';
 }
 if(familyAddressRegistration(text)&&(followup||familyAddressRegistration(latest)||/\bphieu hen\b/.test(latest)||/\btu kiem tra\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Bước đầu là ghi lại địa chỉ người thân thực tế sẽ ở và ngày bắt đầu ở. Còn cần xác minh cuộc hẹn dành cho việc đăng ký địa chỉ hay thủ tục khác, và nơi tiếp nhận cần ai xác nhận việc ở tại địa chỉ đó. Mình chưa tìm thấy nguồn đã duyệt xác nhận hồ sơ cụ thể.';
  if(/\bhai buoc\b/.test(latest))return '1. Xác định người thân sẽ ở tại địa chỉ nào, từ ngày nào và ai có thể xác nhận việc ở đó. 2. Hỏi nơi ghi trên phiếu hẹn cuộc hẹn có đúng thủ tục đăng ký nơi ở không và họ cần chứng từ nào để đối chiếu.';
  if(/\bkhong ghi\b/.test(latest))return 'Có, hãy hỏi đơn vị ghi trên phiếu hẹn cuộc hẹn dùng để đăng ký nơi ở hay nhận giấy xác nhận. Nếu người thân dự định ở cùng gia đình, nói rõ điều đó và hỏi nơi tiếp nhận cần ai xác nhận địa chỉ.';
  if(/\bphieu hen\b/.test(latest))return 'Kiểm tra tên đơn vị, ngày và mục đích ghi trên phiếu hẹn điện tử. Nếu chưa thấy tên thủ tục, dùng thông tin liên hệ trên phiếu để hỏi cuộc hẹn có dành cho người thân đăng ký địa chỉ mới không.';
  if(/\btu kiem tra\b/.test(latest))return 'Bạn có thể tự ghi ngày dự kiến bắt đầu ở, người đang quản lý chỗ ở và loại giấy có thể xác nhận địa chỉ. Khi hỏi tiếp, chỉ cần mô tả người thân sẽ ở cùng gia đình hay theo cách khác, không cần gửi địa chỉ đầy đủ.';
  return 'Trước hết, xác định người thân sẽ ở địa chỉ nào và từ ngày nào. Nếu dự định ở cùng gia đình, ghi lại ai có thể xác nhận việc ở tại địa chỉ đó để hỏi nơi tiếp nhận cần giấy tờ gì. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu cụ thể.';
 }
 if(hostedAddressEvidence(text)&&(followup||hostedAddressEvidence(latest)||/\b(?:pham vi nao con thieu nguon|nguon phu hop|du kien co the dung ngay|chua lay duoc them giay to|phieu hen|noi tiep nhan|tu kiem tra)\b/.test(latest))){
  if(/\b(?:pham vi nao con thieu nguon|nguon phu hop)\b/.test(latest)){
   if(/\b(?:tai ao|la ao|o ao)\b/.test(text))return /\bxac nhan lai la ao\b/.test(latest)
    ?'Với hồ sơ tại Áo, phần chưa có nguồn đã duyệt là ai có thể xác nhận việc cho ở nhờ, nơi nhận chấp nhận hình thức xác nhận nào và có cần giấy bổ sung khi không có hợp đồng thuê.'
    :'Mình chưa tìm thấy nguồn đã duyệt xác nhận loại giấy mà nơi tiếp nhận tại Áo chấp nhận để chứng minh địa chỉ khi ở nhờ và không có hợp đồng thuê.';
   return 'Phần còn thiếu nguồn đã duyệt là loại giấy nơi tiếp nhận chấp nhận để xác nhận địa chỉ khi ở nhờ và ai có thể xác nhận.';
  }
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Ghi ngày bắt đầu ở nhờ và ai có thể xác nhận việc bạn ở đó. Còn cần hỏi nơi tiếp nhận họ muốn đối chiếu địa chỉ, thời gian ở hay quyền sử dụng địa chỉ, và cần giấy nào cho từng mục.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi tiếp nhận: Tôi ở nhờ và không có hợp đồng thuê, vậy có thể dùng thông tin hoặc xác nhận hiện có để đối chiếu trước không, và người cho ở nhờ cần xác nhận nội dung nào?';
  if(/\btom tat\b/.test(latest))return 'Nếu có phiếu hẹn, kiểm tra đơn vị tiếp nhận, ngày hẹn và mục đích ghi trên phiếu. Nếu chưa có phiếu, xác định nơi sẽ tiếp nhận hồ sơ. Còn cần hỏi nơi nhận họ muốn đối chiếu giấy nào khi bạn ở nhờ và không có hợp đồng thuê. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu cụ thể.';
  if(/\bphieu hen\b/.test(latest))return 'Nếu phiếu hẹn chỉ ghi ngày, dùng thông tin đơn vị trên phiếu để hỏi tên thủ tục và giấy họ cần đối chiếu. Nêu rõ bạn ở nhờ và không có hợp đồng thuê, rồi hỏi họ chấp nhận xác nhận nào của người cho ở nhờ. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu cụ thể.';
  if(/\btu kiem tra\b/.test(latest))return 'Bạn có thể tự ghi ngày bắt đầu ở nhờ, loại giấy nào có ghi địa chỉ và ai có thể xác nhận việc bạn ở đó. Chỉ cần mô tả loại giấy và dữ kiện còn thiếu, không cần gửi địa chỉ đầy đủ hoặc ảnh.';
  if(/\bgiay to (?:nao|gi) can doi chieu\b/.test(latest))return 'Xem giấy hoặc xác nhận đang có ghi địa chỉ nào, có tên người ở và thời điểm bắt đầu ở hay không. Hỏi nơi tiếp nhận họ cần người cho ở nhờ xác nhận thêm mục nào.';
  if(followup)return 'Trước hết, xác định nơi tiếp nhận và giấy cần chứng minh địa chỉ. Sau đó, hỏi họ người cho ở nhờ cần xác nhận nội dung gì và bạn có thể nộp xác nhận đó theo hình thức nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận hồ sơ cụ thể.';
  return 'Ghi lại địa chỉ đang ở, ngày bắt đầu ở và thông tin trên phiếu hẹn nếu có. Hỏi nơi tiếp nhận họ yêu cầu chứng minh điều gì về địa chỉ và chấp nhận xác nhận nào từ người cho ở nhờ. Mình chưa tìm thấy nguồn đã duyệt xác nhận giấy tờ cụ thể.';
 }
 if(warrantyRepairComparison(text)){
  if(/\bban chup\b/.test(latest))return /\b(?:kha ro|chua lay lai)\b/.test(latest)
   ?'Dùng phần còn đọc được trên bản chụp để đối chiếu ngày mua, mã sản phẩm và nội dung bảo hành. Hỏi nơi nhận họ có thể tra trước từ bản chụp hay cần chứng từ gốc trước khi kiểm tra thiết bị.'
   :'Kiểm tra bản chụp có đọc được ngày mua, thông tin sản phẩm và phần ghi bảo hành không. Ghi lại mục thiếu để hỏi nơi nhận họ còn cần chứng từ nào.';
  if(/\buy quyen\b/.test(latest))return /\b(?:mau uy quyen|chua ky)\b/.test(latest)
   ?'Hỏi nơi tiếp nhận họ yêu cầu ai ký mẫu, người thân có thể giao thiết bị, nhận báo giá hay cả việc đồng ý sửa có phí. Chỉ ký sau khi đã xác định phạm vi bạn muốn giao.'
   :'Hỏi nơi tiếp nhận người thân cần giấy gì để giao thiết bị và yêu cầu kiểm tra bảo hành. Làm rõ người đó có được đồng ý sửa có phí hay chỉ nhận báo giá.';
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng hóa đơn và thông tin sản phẩm nếu có để tra ngày mua và điều kiện bảo hành. Còn cần xác minh sản phẩm còn trong thời hạn nào, công việc nào tính phí trước khi đồng ý sửa.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return /\bnguoi than\b/.test(text)
   ?'Hỏi nơi tiếp nhận: Tôi có thể nhờ người thân giao thiết bị để kiểm tra bảo hành trước không, và họ sẽ báo lại bằng cách nào nếu phát sinh sửa chữa có phí?'
   :'Hỏi nơi tiếp nhận: Tôi có thể dùng chứng từ đang có để tra bảo hành trước không, và nếu việc sửa có phí thì họ sẽ gửi báo giá trước khi thực hiện bằng cách nào?';
  if(/\btom tat\b/.test(latest))return 'Bước đầu là kiểm tra thời hạn bảo hành và tách việc tiếp nhận kiểm tra khỏi việc đồng ý sửa có phí. Còn cần xác minh điều kiện của nơi nhận và giấy tờ họ cần đối chiếu.';
  if(/\bhai buoc\b/.test(latest))return '1. Đối chiếu ngày mua, điều kiện bảo hành và nội dung sửa dự kiến. 2. Hỏi nơi nhận mục nào có thể được bảo hành, mục nào có phí và chứng từ nào cần mang để kiểm tra thiết bị.';
  return 'Kiểm tra hóa đơn hoặc thông tin bảo hành để xác định thời hạn và phần việc được ghi nhận. Hỏi nơi tiếp nhận họ sẽ tách khoản nào trên báo giá nếu cần sửa có phí.';
 }
 if(deliveryTimestampEvidence(text)){
  if(/\bxu ly truc tuyen\b/.test(latest))return 'Mở hồ sơ trực tuyến và đọc đúng thông báo bổ sung. Hỏi đơn vị đã gửi yêu cầu họ cần đối chiếu giờ giao hàng, giờ gửi xác nhận hay giờ thiết bị hiển thị, rồi kiểm tra múi giờ của bản ghi tương ứng.';
  if(/\bnoi mieng\b/.test(latest))return 'Ghi lại lý do đã được báo và tìm yêu cầu bổ sung trong hồ sơ. Hỏi đơn vị xử lý xác nhận bằng văn bản họ cần mốc giờ nào và lấy từ bản ghi nào.';
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Giữ nguyên tin nhắn xác nhận giao hàng và giờ đang hiển thị trên thiết bị. Còn cần xác minh múi giờ của bản ghi giao dịch và mốc đó là lúc giao hàng hay lúc hệ thống gửi tin.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi đơn vị gửi yêu cầu bổ sung: Với tin nhắn đang có, tôi cần đối chiếu thời điểm giao hàng hay thời điểm gửi xác nhận, và dùng múi giờ nào khi ghi lại mốc đó?';
  if(/\btom tat\b/.test(latest))return 'Bước đầu là ghi riêng giờ hiển thị và múi giờ đi kèm từng bản ghi. Còn cần xác minh sự kiện tương ứng với mỗi mốc và đơn vị xử lý cần mốc nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận ý nghĩa của mốc giờ trong hồ sơ này.';
  if(/\bhai buoc\b/.test(latest))return '1. Ghi riêng giờ hiển thị trên thiết bị và giờ trong bản ghi giao dịch, kèm múi giờ nếu có. 2. Hỏi đơn vị yêu cầu bổ sung họ cần mốc giao hàng hay mốc gửi tin xác nhận.';
  return 'Kiểm tra mỗi mốc giờ được ghi ở đâu, theo múi giờ nào và ứng với lúc giao hàng hay lúc gửi tin. Giữ nguyên tin nhắn và đối chiếu với bản ghi của đơn vị giao hàng nếu có.';
 }
 if(carrierHandoverEvidence(text)&&(followup||carrierHandoverEvidence(latest)||/\b(?:noi xu ly|noi mieng|buoc tiep theo|yeu cau bo sung)\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Bước đầu là tìm mã vận đơn và mốc thời gian ghi nhận bàn giao. Còn cần xác minh thông báo ghi ai đã nhận hàng và nơi tiếp nhận cần đối chiếu chứng từ nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận giá trị của thông báo hiện có.';
  if(/\bhai buoc\b/.test(latest))return '1. Mở lịch sử vận đơn và ghi riêng giờ bên vận chuyển nhận hàng với giờ giao cho người nhận nếu có. 2. Hỏi nơi yêu cầu đối chiếu họ cần chứng minh mốc nào và cần thông báo trạng thái hay xác nhận bổ sung.';
  if(/\b(?:tu kiem tra|du kien co the doi chieu)\b/.test(latest))return 'Bạn có thể tự so tên trạng thái, thời điểm và người được ghi là bên nhận. Ghi lại trạng thái nào không có chữ ký hoặc chưa xác định được người nhận. Nếu hỏi tiếp, chỉ cần mô tả trạng thái và mốc thời gian, không cần gửi mã vận đơn hay ảnh.';
  if(/\bgiay to (?:nao|gi) can doi chieu\b/.test(latest))return 'Đối chiếu thông báo của bên vận chuyển với lịch sử trạng thái vận đơn và biên nhận lấy hàng nếu có. Kiểm tra chúng có ghi cùng kiện hàng và cùng mốc thời gian không. Mình chưa tìm thấy nguồn đã duyệt xác nhận giấy nào đủ cho yêu cầu của nơi nhận.';
  return 'Đối chiếu mã vận đơn, thời điểm và trạng thái trong thông báo của bên vận chuyển. Xem thông báo ghi hàng đã được bàn giao cho bên vận chuyển hay đã đến tay người bán hoặc người nhận cuối. Nếu có yêu cầu bổ sung, hỏi đúng nơi đã gửi yêu cầu họ cần chứng minh mốc nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận thông báo hiện có là đủ.';
 }
 if(coOwnedAssetEvidence(text)&&/\bkhong phai nguoi thua ke\b/.test(text)&&(followup||/\btu kiem tra\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Trước hết, xem giấy hiện có ghi ai là đồng sở hữu. Còn cần biết loại tài sản và mục đích nộp hồ sơ để xác định nơi tiếp nhận. Mình chưa tìm thấy nguồn đã duyệt xác nhận cơ quan tiếp nhận cho trường hợp này.';
  if(/\b(?:hai buoc|theo thu tu)\b/.test(latest))return '1. Xác định loại tài sản và việc bạn định yêu cầu xử lý, chẳng hạn bổ sung giấy tờ hay cập nhật thông tin. 2. Nếu đã nhận giấy hẹn hoặc yêu cầu bổ sung, kiểm tra tên đơn vị và kênh tiếp nhận ghi trên đó. Khi liên hệ, nói rõ có một đồng sở hữu không phải người thừa kế để họ hướng dẫn đúng phần hồ sơ cần đối chiếu.';
  if(/\b(?:tu kiem tra|du kien co the doi chieu)\b/.test(latest))return 'Bạn có thể tự ghi lại loại tài sản, giấy nào ghi đồng sở hữu, giấy nào đề cập đến thừa kế và việc bạn muốn nơi tiếp nhận xử lý. Khi hỏi tiếp, chỉ cần mô tả loại giấy và mục đích nộp, không cần gửi tên, số giấy tờ hay ảnh.';
  return 'Nếu đã có giấy ghi nhận quyền sở hữu hoặc văn bản thỏa thuận đồng sở hữu, hãy đối chiếu người được ghi tên trên đó với giấy tờ liên quan đến thừa kế nếu có. Ghi riêng tài liệu thể hiện quyền của đồng sở hữu và tài liệu thể hiện tư cách người thừa kế. Mình chưa tìm thấy nguồn đã duyệt xác nhận danh mục phải nộp.';
 }
 if(transferPendingTranscript(text)){
  if(/\bphieu hen\b/.test(latest))return /\bkhong ghi\b/.test(latest)
   ?'Có. Hỏi đơn vị ghi trên phiếu cuộc hẹn dùng để nộp hồ sơ chuyển trường hay để đối chiếu giấy tờ. Nói rõ bảng điểm học kỳ chưa phát hành và hỏi họ có thể xem xác nhận tạm thời của trường cũ không.'
   :'Kiểm tra phiếu điện tử ghi ngày, đơn vị tiếp nhận và giấy tờ cần mang. Nếu mục bảng điểm chưa rõ, hỏi nơi tiếp nhận cách đối chiếu hồ sơ trong thời gian chờ trường cũ phát hành.';
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng ngày trên phiếu hẹn và thông tin về lớp đang học để hỏi trường mới họ đang cần xác minh phần nào. Còn cần hỏi trường cũ ngày có bảng điểm và có thể cấp xác nhận tạm thời hay không.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi trường tiếp nhận: Tôi có thể đến hẹn với hồ sơ đang có và bổ sung bảng điểm sau khi trường cũ phát hành không, hay cần xin giấy xác nhận tạm thời trước buổi hẹn?';
  if(/\btom tat\b/.test(latest))return 'Bước đầu là xác nhận ngày trường cũ phát hành bảng điểm. Còn cần hỏi trường mới buổi hẹn cần đối chiếu mục gì và họ có chấp nhận giấy tạm thời trong lúc chờ không. Mình chưa tìm thấy nguồn đã duyệt xác nhận hồ sơ cụ thể của trường.';
  if(/\bhai buoc\b/.test(latest))return '1. Hỏi trường cũ ngày có bảng điểm và giấy xác nhận tạm thời họ có thể cấp. 2. Hỏi trường mới giấy nào cần mang theo phiếu hẹn và bảng điểm có thể bổ sung sau hay không.';
  return 'Xác nhận với trường cũ khi nào bảng điểm được phát hành. Hỏi trường mới họ cần đối chiếu điểm học kỳ, lớp đang học hay kết quả gần nhất trong thời gian chờ.';
 }
 if(enrollmentIdentityEvidence(text)&&(followup||enrollmentIdentityEvidence(latest)||/\b(?:tu kiem tra|du kien co the doi chieu|du kien co the dung ngay|chua lay duoc them giay to|noi mieng|xu ly truc tuyen)\b/.test(latest))){
  const updatedIdentityDocument=/\bho chieu\b/.test(text)?'hộ chiếu':'giấy tờ nhận dạng';
  if(/\bxu ly truc tuyen\b/.test(latest))return `Mở hồ sơ nhập học trên cổng trực tuyến và tìm thông báo bổ sung. Kiểm tra mục nào còn ghi tên cũ, rồi hỏi đơn vị gửi thông báo cách dùng ${updatedIdentityDocument} ghi tên mới để đối chiếu.`;
  if(/\bnoi mieng\b/.test(latest))return 'Ghi lại nội dung đã được báo và kiểm tra hồ sơ nhập học có thông báo bổ sung bằng văn bản không. Nếu chưa có, hỏi nơi xử lý họ cần sửa trường thông tin nào và dùng giấy gì để nối tên cũ với tên mới.';
  if(/\bdu kien co the dung ngay\b/.test(latest))return `Đối chiếu tên mới trên ${updatedIdentityDocument} với tên ghi trong hồ sơ nhập học và đánh dấu mục khác nhau. Còn cần xác minh trên cổng hồ sơ nơi xử lý yêu cầu chứng từ nào để liên kết hai cách ghi tên.`;
  if(/\bchua lay duoc them giay to\b/.test(latest))return `Hỏi đơn vị xử lý hồ sơ nhập học: Tôi có thể dùng ${updatedIdentityDocument} ghi tên mới để đối chiếu trước không, và cần thêm giấy nào để xác nhận tên cũ trong hồ sơ là của cùng một người?`;
  if(/\btom tat\b/.test(latest))return 'Bước đầu là so thông tin trong hồ sơ nhập học đã nộp với giấy tờ đang ghi tên mới. Hỏi đơn vị tuyển sinh họ cần cập nhật mục nào và cần chứng từ nào để nối thông tin cũ với thông tin mới. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu cụ thể.';
  if(/\b(?:hai buoc|theo thu tu)\b/.test(latest))return '1. Mở hồ sơ đã nộp theo mã hồ sơ và ghi lại mục còn dùng tên cũ. 2. Hỏi đơn vị tuyển sinh cách cập nhật mục đó và cách họ đối chiếu hai tên. Mình chưa tìm thấy nguồn đã duyệt xác nhận quy trình cụ thể của đơn vị.';
  if(/\b(?:tu kiem tra|khong gui anh|du kien co the doi chieu)\b/.test(latest))return 'Bạn có thể tự so họ tên, ngày sinh và mã hồ sơ giữa phiếu đăng ký hoặc thư xác nhận nhập học với thông tin đang có. Ghi lại mục nào lệch, chẳng hạn chỉ lệch họ tên hay cả ngày sinh. Bạn có thể mô tả mục bị lệch mà không gửi ảnh hoặc số hộ chiếu.';
  if(/\bgiay to nao can doi chieu\b/.test(latest))return 'Đặt bản sao phiếu đăng ký hoặc thư xác nhận nhập học cạnh hộ chiếu ghi tên mới để xem tên đang khác ở đâu. Nếu đã có giấy tờ ghi nhận việc đổi tên, có thể đối chiếu thêm để nối hai cách ghi. Mình chưa tìm thấy nguồn đã duyệt xác nhận trường yêu cầu nộp loại giấy tờ nào.';
  return 'Đối chiếu cách ghi họ tên trong hồ sơ đã nộp với giấy tờ đang ghi tên mới. Nếu có mã hồ sơ hoặc thông báo tiếp nhận, dùng thông tin đó để hỏi đơn vị tuyển sinh cần sửa mục nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận giấy tờ cần nộp.';
 }
 if(translationAppendixEvidence(text)&&(followup||translationAppendixEvidence(latest)||/\b(?:tu kiem tra|du kien co the doi chieu|ban chup|ban goc|ban dich|du kien co the dung ngay|chua lay duoc them giay to)\b/.test(latest))){
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Đối chiếu tên tài liệu, số hiệu, ngày cấp và số trang trên bản dịch với phụ lục được cấp sau. Còn cần xác minh phụ lục bổ sung cho bản nào và nơi nhận muốn nhận riêng hay nhận lại cả bộ.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi tiếp nhận: Tôi có thể dùng bản dịch và phụ lục đang có để đối chiếu trước không, và họ cần nộp riêng phụ lục hay nộp lại nguyên bộ để kiểm tra?';
  if(/\bban dich\b/.test(latest)&&!translationAppendixEvidence(latest))return /\bhinh thuc\b/.test(latest)
   ?'Có. Hỏi nơi nhận họ chấp nhận bản dịch phụ lục riêng hay cần dịch lại cả bộ, và có yêu cầu cụ thể về người dịch hoặc cách nộp kèm giấy gốc không.'
   :'Hỏi nơi nhận họ cần bản dịch của trang cấp sau hay của cả tài liệu. Dùng số hiệu và ngày cấp để nói rõ phụ lục đi cùng bản chính nào.';
  if(/\btom tat\b/.test(latest))return 'Bước đầu là đối chiếu mã tài liệu, ngày cấp và số trang để xác định phụ lục đi cùng bản dịch nào. Còn cần xác minh nơi tiếp nhận yêu cầu nộp riêng hay nộp lại nguyên bộ. Mình chưa tìm thấy nguồn đã duyệt xác nhận cách đính phụ lục trong hồ sơ này.';
  if(/\bhai buoc\b/.test(latest))return '1. Đối chiếu mã bản dịch, số trang và thông tin nhận dạng trên phụ lục với tài liệu đang có. 2. Hỏi nơi nhận họ cần nộp lại nguyên bộ hay chỉ phụ lục và có cần bản gốc để kiểm tra không.';
  if(/\bban chup\b/.test(latest)){
   if(/\b(?:chua lay lai|kha ro)\b/.test(latest))return 'Bạn có thể dùng bản chụp rõ để kiểm tra trước mã tài liệu và phần phụ lục liên quan đến trang nào. Trước khi nộp, hỏi nơi nhận liệu họ có cần đối chiếu bản gốc và có thể tiếp nhận phần nào trong lúc chờ lấy lại bản gốc.';
   return 'Kiểm tra bản chụp còn đủ trang, số hiệu và dấu hoặc thông tin nhận dạng để ghép đúng với bản dịch hay không. Mình chưa tìm thấy nguồn đã duyệt xác nhận nơi nhận chấp nhận bản chụp thay bản gốc.';
  }
  if(/\b(?:tu kiem tra|du kien co the doi chieu)\b/.test(latest))return 'Bạn có thể tự so ngày cấp, mã tài liệu và số trang giữa bản dịch và phụ lục. Đánh dấu chỗ phụ lục dẫn đến một trang cụ thể hoặc không ghi rõ bản dịch đi kèm. Chỉ cần mô tả mục lệch, không cần gửi ảnh.';
  if(/\bgiay to (?:nao|gi) can doi chieu\b/.test(latest))return 'Đặt bản dịch đã nhận cạnh phụ lục được cấp sau và thông báo bàn giao nếu có. So số hiệu, ngày cấp và tên tài liệu để xem phụ lục thuộc đúng bản dịch nào.';
  return 'So ngày cấp, mã tài liệu và số trang trên bản dịch với phụ lục. Kiểm tra xem phụ lục có ghi rõ nó bổ sung cho bản nào, rồi hỏi nơi nhận cần nộp riêng hay nộp lại nguyên bộ. Bạn có thể tự đối chiếu các mục này mà không cần gửi ảnh. Mình chưa tìm thấy nguồn đã duyệt xác nhận cách nộp cụ thể.';
 }
 if(cashReceiptReconciliation(text)&&(followup||cashReceiptReconciliation(latest)||/\b(?:noi mieng|xu ly truc tuyen)\b/.test(latest)||/\btu kiem tra\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Trước hết, so số tiền và nội dung trên biên nhận với dòng giao dịch có thể tương ứng. Còn cần xác minh chứng từ nào thiếu ngày, có thông tin nào khác để nối hai bản ghi và đơn vị xử lý yêu cầu giấy gì. Mình chưa tìm thấy nguồn đã duyệt xác nhận chứng từ hiện có là đủ.';
  if(/\bhai buoc\b/.test(latest))return '1. Đánh dấu các mục trùng nhau giữa biên nhận và sổ, như số tiền, nội dung và người giao nhận. Để riêng mục thiếu ngày. 2. Hỏi đơn vị đang xử lý họ cần thêm chứng từ nào để xác minh ngày giao dịch.';
  if(/\bxu ly truc tuyen\b/.test(latest))return 'Mở thông báo bổ sung trong hồ sơ trực tuyến và kiểm tra đơn vị gửi, mục cần bổ sung và hạn phản hồi nếu có. Hỏi qua kênh đó họ cần chứng minh ngày giao tiền hay cần đối chiếu cả số tiền và người giao nhận.';
  if(/\bnoi mieng\b/.test(latest))return 'Ghi lại nội dung được báo và hỏi đơn vị đang xử lý xác nhận chi tiết qua kênh của hồ sơ. Không tự điền ngày còn thiếu vào biên nhận. Bạn có thể kèm thông tin từ sổ để họ chỉ rõ mục nào cần đối chiếu.';
  if(/\btu kiem tra\b/.test(latest))return 'Bạn có thể so số tiền, nội dung và người giao nhận giữa biên nhận với sổ. Đánh dấu mục thiếu ngày và ghi lại dòng sổ có thể dùng để hỏi đơn vị xử lý. Không cần gửi thông tin nhận dạng hoặc ảnh.';
  return 'So số tiền, tên người giao nhận và nội dung trên biên nhận với dòng tương ứng trong sổ giao dịch. Ghi riêng mục thiếu ngày và tìm thông tin có thể đối chiếu, chẳng hạn số chứng từ hoặc mục ghi sổ. Mình chưa tìm thấy nguồn đã duyệt xác nhận chứng từ nào được chấp nhận cho hồ sơ này.';
 }
 if(taxPenaltyReceiptEvidence(text)&&(followup||taxPenaltyReceiptEvidence(latest)||/\btu kiem tra\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Bước đầu là so từng dòng trên thông báo với biên nhận thanh toán. Còn cần xác minh khoản thanh toán được ghi nhận cho tiền phạt hay thuế gốc và thuộc kỳ nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận cách ghi nhận hai khoản này.';
  if(/\bhai buoc\b/.test(latest))return '1. Ghi riêng từng khoản, kỳ thuế, số tiền và mã tham chiếu trên thông báo. 2. So chúng với biên nhận rồi hỏi nơi quản lý hồ sơ về khoản nào chưa khớp.';
  if(/\b(?:tu kiem tra|du kien co the doi chieu)\b/.test(latest))return 'Bạn có thể so tên khoản thu, kỳ thuế, số tiền và nội dung chuyển tiền trên từng biên nhận. Ghi lại các mục trùng và mục còn thiếu, không cần gửi mã số thuế hay ảnh.';
  if(/\bgiay to (?:nao|gi) can doi chieu\b/.test(latest))return 'Đối chiếu thông báo ghi hai khoản với biên nhận thanh toán và thông tin ghi nhận khoản nộp nếu có. Tìm xem giấy nào nêu riêng tiền phạt và thuế gốc.';
  return 'Tách hai dòng trên thông báo trước, ghi lại loại khoản thu, kỳ và số tiền. Sau đó đối chiếu nội dung trên biên nhận để xem khoản thanh toán được ghi cho dòng nào.';
 }
 if(invoiceAdjustmentEvidence(text)&&(followup||invoiceAdjustmentEvidence(latest)||/\b(?:noi mieng|xu ly truc tuyen)\b/.test(latest)||/\btu kiem tra\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Bước đầu là xác định hóa đơn gốc và giao dịch ghi trên hai chứng từ. Còn cần làm rõ giao dịch vẫn tiếp tục với thông tin thay đổi hay đã được hủy, và đơn vị xử lý cần chứng minh việc nào. Mình chưa tìm thấy nguồn đã duyệt xác định chứng từ cần nộp trong trường hợp này.';
  if(/\bhai buoc\b/.test(latest))return '1. So mã hóa đơn gốc, khoản thay đổi và tình trạng giao dịch với các chứng từ đang có. 2. Hỏi đơn vị xử lý họ cần đối chiếu nội dung điều chỉnh hay tài liệu thể hiện việc hủy giao dịch.';
  if(/\bxu ly truc tuyen\b/.test(latest))return 'Mở thông báo bổ sung trong hồ sơ trực tuyến, kiểm tra họ đang hỏi về hóa đơn gốc, khoản thay đổi hay việc giao dịch đã hủy. Nếu thông báo chưa rõ, hỏi lại đơn vị gửi qua kênh của hồ sơ và giữ phản hồi để đối chiếu.';
  if(/\bnoi mieng\b/.test(latest))return 'Ghi riêng lý do mỗi bên đã nêu và kiểm tra có thông báo bổ sung bằng văn bản không. Nếu chưa có, hỏi đơn vị đang xử lý họ muốn xác minh thay đổi trên hóa đơn hay tình trạng của giao dịch.';
  if(/\btu kiem tra\b/.test(latest))return 'Bạn có thể tự kiểm tra mỗi giấy dẫn chiếu đến hóa đơn nào, ghi mục nào thay đổi và có xác nhận hủy giao dịch không. Ghi riêng điều hai bên chưa thống nhất, không cần gửi số hóa đơn hoặc ảnh.';
  return 'Đối chiếu số hóa đơn gốc và giao dịch được nhắc đến trên từng chứng từ. Ghi riêng khoản nào được ghi là thay đổi và giấy nào nói việc giao dịch đã hủy. Khi lý do còn chưa thống nhất, hỏi đơn vị xử lý họ cần chứng minh sự việc nào trước.';
 }
 if(overtimeAndBonusEvidence(text)&&(followup||overtimeAndBonusEvidence(latest)||/\bphieu hen\b/.test(latest)||/\btu kiem tra\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Bước đầu là xem hai khoản được ghi thành hai dòng riêng trên bảng lương hay gộp chung. Còn cần đối chiếu bảng chấm công, thông báo thưởng và xác minh nội dung cuộc hẹn. Mình chưa tìm thấy nguồn đã duyệt xác nhận cách phân loại các khoản cụ thể này.';
  if(/\bhai buoc\b/.test(latest))return '1. Đối chiếu từng dòng trên bảng lương với số giờ làm thêm và thông báo thưởng theo hiệu quả nếu có. 2. Hỏi nơi ghi trên phiếu hẹn họ cần kiểm tra khoản nào và cần bạn chuẩn bị bảng lương hay giấy tờ đối chiếu gì.';
  if(/\bkhong ghi\b/.test(latest))return 'Có, hãy hỏi nơi tiếp nhận mục đích của cuộc hẹn và họ cần kiểm tra khoản nào trên bảng lương. Nếu hai khoản được trả cùng ngày, bạn có thể nêu tên từng dòng và hỏi họ muốn xem bảng chấm công hay thông báo thưởng.';
  if(/\bphieu hen\b/.test(latest))return 'Kiểm tra phiếu hẹn ghi đơn vị tiếp nhận và mục đích gì. Nếu phiếu chỉ có ngày hẹn, dùng thông tin liên hệ trên đó để hỏi cuộc hẹn có cần bảng lương, bảng chấm công hoặc thông báo thưởng không.';
  if(/\btu kiem tra\b/.test(latest))return 'Bạn có thể tự ghi tên từng dòng trên bảng lương, kỳ trả, số giờ làm thêm và khoản thưởng theo thông báo nếu có. Chỉ cần nói dòng nào chưa rõ, không cần gửi bảng lương hay thông tin nhận dạng.';
  return 'Trước hết, so tên từng khoản trên bảng lương với bảng chấm công và thông báo thưởng nếu có. Ghi riêng khoản nào gắn với số giờ làm thêm và khoản nào gắn với tiêu chí hiệu quả. Mình chưa tìm thấy nguồn đã duyệt xác nhận cách phân loại khoản cụ thể của bạn.';
 }
 if(custodyDecisionCopy(text)&&(followup||custodyDecisionCopy(latest)||/\bphieu hen\b/.test(latest)||/\btu kiem tra\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Bước đầu là tìm thông tin của quyết định bạn cần sao và đối chiếu với đơn vị ghi trên phiếu hẹn. Còn cần xác minh cuộc hẹn dùng để nộp yêu cầu hay nhận giấy, và đơn vị đó có thể cấp loại bản sao bạn cần không. Mình chưa tìm thấy nguồn đã duyệt xác nhận quy trình cụ thể.';
  if(/\bhai buoc\b/.test(latest))return '1. Ghi lại cơ quan ban hành, ngày quyết định và mã hồ sơ nếu bạn có. 2. Liên hệ nơi ghi trên phiếu hẹn để hỏi cuộc hẹn có liên quan đến việc xin bản sao quyết định đó không và cần chuẩn bị gì.';
  if(/\bkhong ghi\b/.test(latest))return 'Có, hãy hỏi đơn vị trên phiếu hẹn họ hẹn bạn để tiếp nhận yêu cầu hay để nhận bản sao. Nêu loại quyết định cần sao và hỏi có cần mang thêm giấy tờ gì. Bạn không cần gửi thông tin của trẻ hoặc mã hồ sơ trong cuộc trò chuyện này.';
  if(/\bphieu hen\b/.test(latest))return 'Kiểm tra phiếu hẹn điện tử ghi tên đơn vị, ngày hẹn và mục đích gì. So tên đơn vị trên phiếu với cơ quan ban hành quyết định. Nếu mục đích chưa rõ, dùng thông tin liên hệ trên phiếu để xác minh.';
  if(/\btu kiem tra\b/.test(latest))return 'Bạn có thể tự xem ngày ban hành, cơ quan ban hành và loại giấy mình đang có. Đối chiếu các mục đó với thông tin trên phiếu hẹn nếu có. Chỉ cần mô tả loại quyết định, không cần gửi thông tin của trẻ.';
  return 'Trước hết, tìm thông tin về cơ quan đã ban hành quyết định và ngày ban hành. Xác định bạn cần bản sao để lưu hay để nộp cho nơi khác, rồi hỏi nơi tiếp nhận họ cần loại bản sao nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận quy trình cụ thể.';
 }
 if(travelReimbursementEvidence(text)&&(followup||travelReimbursementEvidence(latest)||/\btu kiem tra\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Bước đầu là tìm dòng khoản hoàn trả trên bảng lương và đối chiếu với bảng thanh toán công tác phí. Còn cần làm rõ khoản đó ứng với chuyến đi nào và bộ phận lập bảng lương đã ghi nhận ra sao. Mình chưa tìm thấy nguồn đã duyệt xác nhận cách xử lý khoản cụ thể này.';
  if(/\bhai buoc\b/.test(latest))return '1. So số tiền và ngày trả trên bảng lương với bảng thanh toán chi phí cho chuyến công tác. 2. Hỏi bộ phận lập bảng lương dòng khoản trả chung đã được ghi nhận theo chứng từ nào và có thể tách riêng số tiền để đối chiếu không.';
  if(/\b(?:tu kiem tra|du kien co the doi chieu)\b/.test(latest))return 'Bạn có thể ghi lại tên dòng trên bảng lương, kỳ trả, số tiền và chuyến công tác tương ứng. Kiểm tra khoản tiền có khớp chi phí đã được duyệt không. Khi hỏi tiếp, bạn chỉ cần mô tả mục chưa khớp, không cần gửi ảnh chứng từ.';
  if(/\bgiay to (?:nao|gi) can doi chieu\b/.test(latest))return 'Đặt bảng lương cạnh bảng thanh toán công tác phí và chứng từ chi phí nếu có. So ngày, số tiền và tên chuyến đi để xem khoản thanh toán nào khớp với dòng trên bảng lương.';
  return 'Tìm dòng khoản hoàn trả trên bảng lương và đối chiếu với giấy duyệt chuyến công tác hoặc bảng thanh toán chi phí. Ghi lại khoản nào có chứng từ đi kèm và khoản nào còn thiếu thông tin. Mình chưa tìm thấy nguồn đã duyệt xác nhận cách ghi của khoản này.';
 }
 if(projectCompensationEvidence(text)&&(followup||projectCompensationEvidence(latest)||/\btu kiem tra\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Bước đầu là đối chiếu công việc ghi trong hợp đồng với chứng từ thanh toán. Còn cần làm rõ người trả, thời điểm trả và khoản thuế đã khấu trừ nếu có. Mình chưa tìm thấy nguồn đã duyệt xác nhận cách kê khai cho trường hợp cụ thể này.';
  if(/\bhai buoc\b/.test(latest))return '1. So từng đợt trả tiền với công việc và mốc nghiệm thu nếu có trong hợp đồng. 2. Kiểm tra bên trả đã cấp chứng từ gì và có ghi khấu trừ thuế không. Giữ các dữ kiện này để tra cứu cách kê khai phù hợp.';
  if(/\b(?:tu kiem tra|du kien co the doi chieu)\b/.test(latest))return 'Bạn có thể tự ghi loại công việc, bên trả là cá nhân hay tổ chức, ngày thanh toán và có chứng từ khấu trừ hay không. Nếu hỏi tiếp, chỉ cần mô tả các mục đó, không cần gửi hợp đồng hay thông tin nhận dạng.';
  if(/\bgiay to (?:nao|gi) can doi chieu\b/.test(latest))return 'Bắt đầu với hợp đồng dự án và chứng từ thanh toán. Nếu có, đối chiếu thêm biên bản nghiệm thu và chứng từ khấu trừ thuế. Những giấy này giúp xác định khoản nào đã nhận, vào thời điểm nào và bên trả ghi gì về thuế.';
  return 'Đối chiếu hợp đồng dự án, biên bản nghiệm thu nếu có, chứng từ thanh toán và chứng từ khấu trừ thuế nếu đã được cấp. Xem mỗi đợt trả ứng với công việc nào và bên trả ghi nhận khoản tiền ra sao. Mình chưa tìm thấy nguồn đã duyệt xác nhận danh mục giấy tờ phải nộp cho trường hợp này.';
 }
 if(unsignedWorkHandover(text)){
  if(/\buy quyen\b/.test(latest))return /\b(?:mau uy quyen|chua ky)\b/.test(latest)
   ?'Hỏi bên tiếp nhận mẫu cần ai ký và người thân có thể chỉ giao giấy hay cũng được ký, ghi nhận việc bàn giao hoặc nhận phản hồi. Xác định rõ việc nào bạn muốn họ làm thay trước khi dùng mẫu.'
   :'Hỏi bên tiếp nhận họ cần xác nhận gì để người thân giao tài liệu thay. Làm rõ việc giao giấy và việc ký xác nhận bàn giao là hai bước riêng.';
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng danh sách công việc, tài liệu và mốc giao dự kiến để đối chiếu những gì đã chuẩn bị. Còn cần xác minh bên nhận đã nhận mục nào, ai được ký và người thân có thể thực hiện bước nào.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi bên nhận: Người thân có thể chuyển danh sách và tài liệu trước để anh chị đối chiếu không, và ai sẽ xác nhận từng mục thực tế đã nhận?';
  if(/\btom tat\b/.test(latest))return 'Bước đầu là ghi rõ công việc, tài liệu và mốc bàn giao. Còn cần xác nhận ai nhận, ai ký và người thân được phép làm gì. Mình chưa tìm thấy nguồn đã duyệt xác nhận mẫu bắt buộc cho trường hợp này.';
  if(/\bhai buoc\b/.test(latest))return '1. Liệt kê công việc, tài liệu, tình trạng và những mục chưa bàn giao. 2. Hỏi bên nhận cách xác nhận các mục đã nhận và người thân có thể giao giấy hay ký thay theo yêu cầu của họ.';
  return 'Kiểm tra giấy có ghi từng công việc, tài liệu, ngày giao, người dự kiến nhận và những mục còn dang dở không. Ghi rõ phần bên nhận chưa xác nhận và hỏi họ muốn kiểm tra qua kênh nào.';
 }
 if(assetDocumentHandover(text)&&(followup||assetDocumentHandover(latest)||/\b(?:noi mieng|xu ly truc tuyen)\b/.test(latest)||/\btu kiem tra\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Trước hết, lập danh sách giấy định giao, ghi ngày cấp và điểm khác nhau của từng bản. Còn cần xác minh với đơn vị xử lý họ yêu cầu bản nào và giao qua kênh nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận bản nào phù hợp cho hồ sơ này.';
  if(/\bhai buoc\b/.test(latest))return '1. Đối chiếu tên giấy, cơ quan cấp, ngày cấp và tình trạng của từng bản trước khi ghi danh sách giao nhận. 2. Hỏi đơn vị đang xử lý cần giao bản nào, rồi ghi riêng bản thực tế bàn giao và người nhận trên biên nhận.';
  if(/\bxu ly truc tuyen\b/.test(latest))return 'Kiểm tra thông báo trong hồ sơ trực tuyến, tìm đúng mục giấy tờ cần bổ sung và kênh gửi. Hỏi đơn vị gửi yêu cầu họ muốn đối chiếu bản có ngày cấp nào và cần ảnh, bản sao hay mang bản chính để kiểm tra.';
  if(/\bnoi mieng\b/.test(latest))return 'Ghi lại ai đã nói, lúc nào và họ yêu cầu bổ sung giấy gì. Nếu chưa rõ bản nào cần giao, hỏi đơn vị đang xử lý xác nhận qua kênh của hồ sơ trước khi ghi nhận đã bàn giao bản chính.';
  if(/\btu kiem tra\b/.test(latest))return 'Bạn có thể tự lập hai dòng ghi tên giấy, ngày cấp, cơ quan cấp và điểm khác nhau. Đánh dấu bản dự kiến giao để khi lập biên nhận có thể ghi đúng bản thực tế giao. Không cần gửi số giấy hay ảnh.';
  return 'Đặt hai bản cạnh nhau và ghi riêng tên giấy, cơ quan cấp, ngày cấp và khác biệt nhìn thấy. Nếu lập biên nhận, ghi rõ bản thực tế được giao và người nhận. Mình chưa tìm thấy nguồn đã duyệt xác nhận bản nào cần nộp.';
 }
 if(leaveCarryoverEvidence(text)&&(followup||leaveCarryoverEvidence(latest)||/\btu kiem tra|ban chup|du kien co the dung ngay|chua lay duoc them giay to\b/.test(latest))){
  if(/\bban chup\b/.test(latest))return /\b(?:kha ro|chua lay lai)\b/.test(latest)
   ?'Dùng bản chụp rõ để đối chiếu ngày xin nghỉ và năm tính phép trước. Nếu đơn vẫn đang chờ duyệt, hỏi bộ phận quản lý phép họ đã ghi nhận đơn chưa và có cần xem bản gốc để kiểm tra không.'
   :'Kiểm tra bản chụp còn đọc được ngày nộp đơn, thời gian xin nghỉ và năm tính phép không. Sau đó hỏi bộ phận quản lý phép họ có thể dùng bản chụp để đối chiếu trước không.';
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng ngày nộp và thời gian xin nghỉ ghi trên đơn để tra tình trạng duyệt. Còn cần đối chiếu số dư phép thực tế và hướng dẫn chuyển phép của đơn vị.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi bộ phận quản lý phép: Đơn đã được ghi nhận ở trạng thái nào, và tôi có thể dùng giấy đang có để đối chiếu số ngày còn lại trước khi hỏi về chuyển phép không?';
  if(/\btom tat\b/.test(latest))return 'Bước đầu là đối chiếu đơn nghỉ với số ngày phép còn lại của năm hiện tại. Còn cần làm rõ đơn đã được duyệt chưa, đơn vị đang ghi nhận số dư thế nào và có hướng dẫn chuyển sang năm sau không. Mình chưa tìm thấy nguồn đã duyệt xác nhận điều kiện áp dụng cho hồ sơ này.';
  if(/\bhai buoc\b/.test(latest))return '1. Ghi lại năm phát sinh ngày phép, số dư và trạng thái của đơn nghỉ. 2. Hỏi bộ phận quản lý phép số ngày đang chờ duyệt được ghi nhận thế nào và nếu muốn chuyển sang năm sau thì cần xác nhận ở đâu.';
  if(/\b(?:tu kiem tra|du kien co the doi chieu)\b/.test(latest))return 'Bạn có thể tự so năm tính phép, số ngày còn lại, ngày dự kiến nghỉ và trạng thái duyệt. Ghi riêng điều còn thiếu, chẳng hạn bảng phép chưa cập nhật hoặc đơn chưa có phản hồi. Bạn không cần gửi ảnh đơn hay thông tin cá nhân.';
  if(/\bgiay to (?:nao|gi) can doi chieu\b/.test(latest))return 'Đối chiếu đơn nghỉ với bảng theo dõi ngày phép và mục về chuyển phép trong nội quy hoặc hướng dẫn của đơn vị nếu có. Kiểm tra các giấy này có ghi cùng năm tính phép và cùng số ngày còn lại hay không.';
  return 'Trước hết, kiểm tra năm tính phép, số dư và trạng thái duyệt trên đơn nghỉ. Xem hướng dẫn của đơn vị có đề cập chuyển ngày phép sang năm sau hay không. Mình chưa tìm thấy nguồn đã duyệt xác nhận điều kiện cụ thể.';
 }
 if(incomeEvidenceAfterFiling(text)&&(followup||/\b(?:chung tu thu nhap|noi xu ly|truong hop vua noi|thong tin nao con can|phieu hen|tu kiem tra)\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Bước đầu là đối chiếu năm ghi trên chứng từ với năm của hồ sơ đã quyết toán. Còn cần làm rõ loại thu nhập, nơi phát sinh và cơ quan đang xử lý hồ sơ. Mình chưa tìm thấy nguồn đã duyệt xác nhận cách xử lý cụ thể.';
  if(/\bhai buoc\b/.test(latest))return /\bphieu hen\b/.test(text)
   ?'1. Đối chiếu năm trên chứng từ thu nhập với năm ghi trên hồ sơ đã quyết toán. 2. Dùng thông tin liên hệ trên phiếu hẹn để hỏi đơn vị tiếp nhận cuộc hẹn liên quan đến hồ sơ năm nào và họ cần xem chứng từ nào.'
   :'1. Đối chiếu năm trên chứng từ mới với năm ghi trên hồ sơ đã quyết toán. 2. Hỏi đơn vị đang xử lý cần đối chiếu chứng từ với hồ sơ năm nào và qua kênh nào.';
  if(/\b(?:tu kiem tra|du kien co the doi chieu)\b/.test(latest))return 'Bạn có thể tự ghi năm trên chứng từ, kỳ quyết toán, loại thu nhập và ngày nhận chứng từ. Đánh dấu khoản có năm khác để hỏi tiếp, không cần gửi ảnh hay mã số thuế.';
  if(/\bgiay to (?:nao|gi) can doi chieu\b/.test(latest))return 'Đặt chứng từ thu nhập mới cạnh hồ sơ quyết toán đã nộp và xác nhận nộp hồ sơ nếu có. So năm, đơn vị trả thu nhập và loại khoản chi trên hai bộ giấy.';
  if(/\bphieu hen\b/.test(latest)){
   if(/\bkhong ghi\b/.test(latest))return 'Có, bạn nên hỏi đơn vị tiếp nhận xác nhận mục đích cuộc hẹn, năm của hồ sơ họ đang xử lý và chứng từ cần mang theo. Bạn có thể mô tả việc chứng từ ghi một năm khác mà không gửi mã hồ sơ hay giấy tờ cá nhân tại đây.';
   return 'Trên phiếu hẹn điện tử, kiểm tra tên đơn vị tiếp nhận, ngày hẹn và nội dung cuộc hẹn nếu có. Đối chiếu xem phiếu ghi năm của hồ sơ đã quyết toán hay chỉ ghi ngày hẹn. Nếu chưa rõ, dùng kênh liên hệ trên phiếu để hỏi họ muốn kiểm tra hồ sơ của năm nào.';
  }
  return 'Ghi riêng năm phát sinh thu nhập, năm của hồ sơ đã quyết toán và nơi đang xử lý hồ sơ. Sau đó đối chiếu loại chứng từ và hỏi nơi xử lý họ cần kiểm tra hồ sơ của năm nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận thủ tục cụ thể.';
 }
 if(maritalStatusPeriod(text)&&(followup||/\b(?:noi xu ly|yeu cau bo sung|buoc tiep theo|noi mieng)\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Bước đầu là liệt kê từng nơi cư trú cùng tháng, năm bắt đầu và kết thúc. Còn cần xác minh giấy phải bao quát giai đoạn nào và đơn vị tiếp nhận muốn đối chiếu gì. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu cụ thể.';
  if(/\bhai buoc\b/.test(latest))return '1. Lập danh sách từng địa chỉ cư trú theo tháng, năm và đánh dấu giai đoạn ở nước ngoài. 2. Hỏi nơi xử lý họ cần xác nhận giai đoạn nào và giấy tờ hiện có đã bao quát đủ khoảng đó chưa.';
  if(/\b(?:noi xu ly|truong hop vua noi|thong tin nao con can)\b/.test(latest))return 'Sau khi đã xác định nơi xử lý, còn cần biết bên nhận yêu cầu xác nhận từ tháng, năm nào đến tháng, năm nào. Ghi riêng các giai đoạn đã ở nước ngoài và giấy tờ hiện có cho từng giai đoạn để hỏi phần nào cần bổ sung.';
  return 'Đối chiếu từng giai đoạn cư trú với khoảng thời gian mà hồ sơ cần xác nhận. Nếu yêu cầu bổ sung chưa rõ, hỏi đúng đơn vị đã gửi yêu cầu để xác nhận mốc thời gian và giấy tờ cần đối chiếu. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu cụ thể.';
 }
 if(multipageCopySealEvidence(text)){
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi tiếp nhận có thể đối chiếu bộ trang hiện có trước không và họ cần cơ quan cấp xác nhận gì về trang bổ sung chưa có dấu.';
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng số trang, số hiệu, tên tài liệu và dấu hiện có để kiểm tra thứ tự và phần nối giữa các trang. Còn cần xác minh trang bổ sung đã được ghi nhận cùng bộ hay được cấp riêng.';
  if(asksForCrossBorderSteps(latest))return 'Ở nơi cấp, hỏi cơ quan ban hành trang bổ sung có thuộc bộ bản sao đã cấp không và họ xác nhận điều đó bằng cách nào. Ở nơi sử dụng, hỏi nơi nhận họ cần xem cả bộ hay thêm xác nhận riêng về trang chưa có dấu.';
  if(/\btom tat\b/.test(latest))return 'Bước đầu là đối chiếu số trang và số hiệu của trang bổ sung với bộ bản sao. Còn cần hỏi nơi cấp cách xác nhận các trang thuộc cùng bộ và nơi nhận yêu cầu đối chiếu gì. Mình chưa tìm thấy nguồn đã duyệt xác nhận bộ hiện có đáp ứng yêu cầu.';
  if(/\bhai buoc\b/.test(latest))return '1. Đối chiếu thứ tự trang, số hiệu và vị trí dấu trên bộ bản sao. 2. Hỏi cơ quan cấp cách xác nhận trang bổ sung thuộc cùng bộ, rồi hỏi nơi nhận họ cần tài liệu nào để đối chiếu.';
  if(/\bchua co huong dan\b/.test(latest))return 'Cho nơi nhận biết bộ bản sao có một trang bổ sung chưa có dấu. Hỏi họ cần xác nhận trang này thuộc cùng bộ hay muốn cơ quan cấp cung cấp lại toàn bộ bản sao.';
  return 'Kiểm tra số hiệu và thứ tự trang, rồi xem trang bổ sung có dẫn chiếu đến bộ bản sao hay không. Giữ nguyên các trang và hỏi cơ quan cấp có thể xác nhận mối liên hệ giữa chúng thế nào.';
 }
 if(incompleteCopyEvidence(text)&&(followup||asksForCrossBorderSteps(latest)||/\b(?:ban sao|ban chup|ban goc|ban dich|phieu hen|uy quyen|noi mieng|xu ly truc tuyen|ho so cu|chua chuyen ho so|chua co huong dan|tu kiem tra)\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Bước đầu là kiểm tra bản chụp có đủ nội dung ở cả hai mặt hay chưa. Còn cần xác minh khi nào có thể đối chiếu với bản gốc và nơi nhận yêu cầu dạng bản sao nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận bản chụp hiện có có thể dùng thay bản gốc trong trường hợp này.';
  if(/\bhai buoc\b/.test(latest))return '1. Ghi rõ bản đang có thể hiện mặt nào và phần thông tin nào còn thiếu. 2. Hỏi nơi nhận họ cần bản sao đủ hai mặt hay cần xem bản gốc, rồi hỏi nơi cấp hoặc người giữ giấy cách lấy mặt còn thiếu.';
  if(asksForCrossBorderSteps(latest))return 'Ở nơi cấp, hỏi cách lấy bản sao thể hiện đầy đủ hai mặt. Ở nơi nhận, hỏi họ cần xem mặt còn thiếu để đối chiếu mục nào và chấp nhận loại bản nào.';
  if(/\bchua co huong dan\b/.test(latest))return 'Hỏi nơi nhận trước xem họ cần đối chiếu cả hai mặt hay chỉ các mục cụ thể trên giấy. Mô tả mặt bạn đang có và hỏi khi nào cần bổ sung mặt còn thiếu.';
  if(/\bban chup\b/.test(latest))return /\b(?:kha ro|chua lay lai)\b/.test(latest)
   ?'Bản chụp rõ giúp bạn đọc phần đã có. Kiểm tra mặt còn thiếu có trong ảnh khác không, rồi hỏi nơi nhận có thể đối chiếu trước hay phải chờ bản gốc.'
   :'Kiểm tra bộ ảnh có đủ ảnh mặt trước và mặt sau hay chỉ chụp một mặt. Ghi lại phần thông tin còn thiếu trước khi hỏi nơi tiếp nhận.';
  if(/\bban dich\b/.test(latest))return /\bhinh thuc\b/.test(latest)
   ?'Có, hỏi họ chấp nhận hình thức dịch nào và có cần bản gốc hoặc bản sao đủ hai mặt kèm theo không. Làm rõ yêu cầu này trước khi gửi tài liệu đi dịch.'
   :'Hỏi nơi nhận họ cần dịch cả hai mặt hay chỉ phần thông tin họ muốn đối chiếu. Cho họ biết hiện bản sao chỉ có một mặt.';
  if(/\bphieu hen\b/.test(latest))return /\bkhong ghi\b/.test(latest)
   ?'Có, hỏi đơn vị ghi trên phiếu cuộc hẹn để nộp bản sao hay để xem bản gốc. Nêu rõ bản hiện có chỉ một mặt để họ xác nhận cần mang thêm gì.'
   :'Xem phiếu hẹn có nêu mục đích và giấy cần mang không. Nếu chỉ có ngày hẹn, dùng kênh liên hệ trên phiếu để hỏi có phải bổ sung mặt còn thiếu trước hẹn không.';
  if(/\buy quyen\b/.test(latest))return /\b(?:mau uy quyen|chua ky)\b/.test(latest)
   ?'Hỏi nơi nhận mẫu cho phép người thân xin bản sao, nộp hồ sơ hay nhận giấy, và ai phải ký. Nêu rõ mục tiêu là lấy hoặc nộp bản có đủ hai mặt.'
   :'Ghi rõ người thân cần xin bản sao đủ hai mặt hay chỉ nộp giấy. Sau đó hỏi nơi nhận họ cần xác nhận việc làm thay như thế nào.';
  if(/\bchua chuyen ho so\b/.test(latest))return 'Hỏi trước nơi xác nhận vẫn giữ hồ sơ, dùng ngày nộp ban đầu để tra. Hỏi họ cần bổ sung mặt còn thiếu vào hồ sơ hiện tại bằng cách nào.';
  if(/\bho so cu\b/.test(latest))return 'Giữ biên nhận và bản sao đã nộp để xác định mặt nào đang có trong hồ sơ. Hỏi đơn vị đang giữ hồ sơ họ muốn bổ sung riêng mặt còn thiếu hay gửi lại bản đủ hai mặt.';
  if(/\bxu ly truc tuyen\b/.test(latest))return 'Kiểm tra mục bổ sung trên cổng trực tuyến. Hỏi đơn vị gửi họ cần ảnh hai mặt trong một tệp hay có cách nộp khác, rồi lưu phản hồi cùng hồ sơ.';
  if(/\bnoi mieng\b/.test(latest))return 'Ghi lại họ yêu cầu mặt nào và thông tin cần kiểm tra. Nếu chưa có thông báo bằng văn bản, hỏi đơn vị xử lý xác nhận cách nộp bản đủ mặt trước khi gửi.';
  return 'Đối chiếu nội dung ở cả hai mặt để xác định bản sao đang thiếu gì. Nếu chỉ còn bản chụp, hỏi nơi nhận họ cần bản sao đủ hai mặt hay cần đối chiếu bản gốc. Mình chưa tìm thấy nguồn đã duyệt xác nhận bản chụp hiện có đáp ứng yêu cầu của nơi nhận.';
 }
 if(addressHistoryEvidence(text)&&(addressHistoryEvidence(latest)||followup||/\b(?:ban chup|du kien co the dung ngay|chua lay duoc them giay to|ban dich|yeu cau bo sung|buoc tiep theo|tu kiem tra)\b/.test(latest))){
  if(/\bchuyen khoi dia chi cu\b/.test(text)){
   if(/\bchua lay duoc them giay to\b/.test(latest) && /\bban chup\b/.test(text))return 'Hỏi nơi tiếp nhận: Tôi có thể dùng bản chụp để đối chiếu trước ngày chuyển đi không, và nếu cần bản gốc thì chủ nhà cũ có thể xuất trình trực tiếp hay phải giao lại cho tôi?';
   if(/\bdu kien co the dung ngay\b/.test(latest) && /\bban chup\b/.test(text))return 'Dùng ngày chuyển đi và các chi tiết đọc được trên bản chụp để lập mốc đối chiếu. Nếu ngày bàn giao khác ngày chuyển đi, ghi hai mốc riêng. Cần hỏi nơi nhận họ có cần xem bản gốc chủ nhà cũ đang giữ hay chấp nhận hình thức xác minh khác.';
   if(/\bban chup\b/.test(latest))return /\b(?:kha ro|chua lay lai)\b/.test(latest)
    ?'Nếu ảnh đọc được ngày bàn giao, đối chiếu ngày đó với ngày chuyển đi trước. Sau đó hỏi nơi nhận có thể xem ảnh để kiểm tra sơ bộ hay cần bản gốc từ chủ nhà cũ.'
    :'Kiểm tra bản chụp có đọc được ngày bàn giao và đủ trang không. Giữ liên hệ với chủ nhà cũ để biết có thể đối chiếu bản gốc khi nơi nhận yêu cầu.';
  }
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng giấy đang có để ghi từng địa chỉ đã đăng ký và khoảng thời gian giấy đó thể hiện. Còn cần xác minh mốc bắt đầu, kết thúc hoặc khoảng trống giữa hai địa chỉ nếu giấy chưa ghi rõ.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi tiếp nhận: Tôi có thể dùng giấy hiện có để đối chiếu trước không, và nếu giấy chưa bao quát cả hai địa chỉ thì cần xác nhận thêm giai đoạn nào?';
  if(/\btom tat\b/.test(latest))return 'Bước đầu là ghi lại địa chỉ và mốc thời gian cần xác minh. Còn cần hỏi nơi tiếp nhận họ muốn đối chiếu giấy tờ nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu cụ thể.';
  if(/\bban dich\b/.test(latest))return 'Hỏi nơi nhận họ cần dịch giấy nào, sang ngôn ngữ nào và chấp nhận bản dịch theo hình thức nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu cụ thể của nơi nhận.';
  if(/\b(?:hai buoc|theo thu tu)\b/.test(latest)&&/\bchuyen khoi dia chi cu\b/.test(text))return '1. Ghi mốc chuyển đi và xác định ai đang giữ biên bản bàn giao. 2. Hỏi nơi tiếp nhận họ muốn xác minh ngày chuyển đi hay việc bàn giao nhà, rồi hỏi người giữ biên bản có thể cung cấp thông tin nào.';
  if(/\b(?:tu kiem tra|du kien co the doi chieu)\b/.test(latest)&&/\bchuyen khoi dia chi cu\b/.test(text))return 'Bạn có thể so ngày chuyển đi với lịch hẹn bàn giao, tin nhắn và giấy đang có. Ghi rõ nguồn của từng mốc ngày và mục còn thiếu, không cần gửi địa chỉ hay ảnh.';
  if(/\bgiay to (?:nao|gi) can doi chieu\b/.test(latest)&&/\bchuyen khoi dia chi cu\b/.test(text))return 'Nếu có, đối chiếu lịch hẹn bàn giao, tin nhắn xác nhận và giấy ghi địa chỉ mới. Hỏi người đang giữ biên bản bàn giao họ có thể xác nhận ngày ghi trên biên bản không.';
  if(/\b(?:chuyen khoi dia chi cu|yeu cau bo sung)\b/.test(text))return 'Kiểm tra đúng thông báo bổ sung và đơn vị gửi. Ghi lại địa chỉ cũ, ngày chuyển đi và giấy bàn giao đang do ai giữ để hỏi nơi nhận cần đối chiếu gì. Mình chưa tìm thấy nguồn đã duyệt xác nhận giấy bàn giao có đủ hay không.';
  if(/\b(?:hai buoc|theo thu tu)\b/.test(latest))return '1. Lập danh sách địa chỉ đã đăng ký và ghi khoảng thời gian cần xác minh ở mỗi nơi. 2. Hỏi nơi nhận họ cần xác nhận cả quá trình hay chỉ một giai đoạn, rồi hỏi nơi quản lý hồ sơ xem dữ liệu hiện có bao phủ những mốc nào.';
  if(/\b(?:tu kiem tra|du kien co the doi chieu)\b/.test(latest))return 'Bạn có thể so cách ghi địa chỉ, mốc bắt đầu và kết thúc giữa các giấy đang có để xem giai đoạn nào còn thiếu. Nếu hỏi tiếp ở đây, chỉ cần mô tả khoảng thời gian bị thiếu và loại giấy đang có. Bạn không cần gửi địa chỉ đầy đủ hoặc ảnh giấy tờ.';
  if(/\bgiay to (?:nao|gi) can doi chieu\b/.test(latest))return 'Nếu có giấy xác nhận thông tin cư trú, thông báo đăng ký hoặc giấy hẹn liên quan đến địa chỉ cũ, xem giấy nào ghi rõ địa chỉ và ngày đăng ký. Đối chiếu với giấy đang ghi địa chỉ mới để tìm khoảng thời gian cần xác minh thêm. Mình chưa tìm thấy nguồn đã duyệt xác nhận nơi nhận yêu cầu nộp giấy nào.';
  return 'Ghi lại từng địa chỉ đã đăng ký và khoảng thời gian cần chứng minh. Xác minh với cơ quan quản lý hồ sơ tại nơi cấp họ có thể cung cấp thông tin nào, rồi hỏi nơi nhận cần đối chiếu gì. Mình chưa tìm thấy nguồn đã duyệt xác nhận giấy tờ cụ thể.';
 }
 if(inheritedEquityDocuments(text)&&(followup||inheritedEquityDocuments(latest)||asksForCrossBorderSteps(latest)
    ||/\b(?:du kien co the dung ngay|chua lay duoc them giay to|ban dich|thong tin nao con can|chua co huong dan|ho so cu|chua chuyen ho so|phieu hen|noi mieng|xu ly truc tuyen)\b/.test(latest)||/\btu kiem tra\b/.test(latest))){
  if(/\bban dich\b/.test(latest))return /\bhinh thuc\b/.test(latest)
   ?'Có. Hỏi nơi nhận họ cần dịch giấy ghi phần vốn góp, giấy cập nhật địa chỉ hay cả hai. Xác nhận ngôn ngữ, hình thức bản dịch họ chấp nhận và có cần kèm giấy gốc để đối chiếu không.'
   :'Trước khi dịch, hỏi nơi nhận họ cần đọc phần ghi chủ sở hữu vốn hay phần thể hiện việc đổi địa chỉ. Xác định đúng giấy cần dịch bằng cách đối chiếu tên và mã doanh nghiệp trên giấy cũ và giấy mới.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi đang giữ hồ sơ thừa kế: Với giấy ghi phần vốn góp mang địa chỉ cũ, tôi có thể dùng tên và mã doanh nghiệp để đối chiếu trước không, và cần bổ sung giấy nào để xác nhận địa chỉ mới?';
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng tên, mã doanh nghiệp và thông tin về phần vốn góp ghi trên giấy đang có để đối chiếu. Còn cần xác minh giấy nào nối địa chỉ cũ với địa chỉ mới, và nơi giữ hồ sơ thừa kế chấp nhận giấy nào để chứng minh phần vốn.';
  if(/\bthong tin nao con can\b/.test(latest))return 'Ghi lại loại giấy đang có và xem giấy đó thể hiện người đứng tên phần vốn góp hay chỉ ghi địa chỉ doanh nghiệp. Nơi giữ hồ sơ thừa kế có thể xác nhận họ cần đối chiếu phần vốn, việc đổi địa chỉ hay cả hai.';
  if(/\btom tat\b/.test(latest))return 'Bước đầu là đối chiếu tên, mã doanh nghiệp và thông tin phần vốn góp giữa giấy đang có và hồ sơ doanh nghiệp. Còn cần xác minh giấy nào thể hiện phần vốn và nơi nhận cần đối chiếu gì khi địa chỉ doanh nghiệp đã đổi. Mình chưa tìm thấy nguồn đã duyệt xác nhận hồ sơ cụ thể.';
  if(/\bhai buoc\b/.test(latest))return '1. Xác định giấy ghi phần vốn góp, đối chiếu tên và mã doanh nghiệp giữa giấy có địa chỉ cũ với thông tin hiện tại. 2. Hỏi đơn vị giữ hồ sơ thừa kế họ cần chứng minh phần vốn, việc đổi địa chỉ hay cả hai.';
  if(asksForCrossBorderSteps(latest))return 'Ở nơi cấp giấy, hỏi cơ quan hoặc đơn vị lập tài liệu cách kiểm tra thông tin doanh nghiệp và phần vốn được ghi. Ở nơi tiếp nhận hồ sơ thừa kế, hỏi họ cần đối chiếu bằng giấy nào và cần hình thức bản nào.';
  if(/\bchua chuyen ho so\b/.test(latest))return 'Hỏi trước đơn vị vẫn đang giữ hồ sơ. Nêu ngày nộp ban đầu và việc doanh nghiệp đã đổi địa chỉ để họ xác nhận mục cần bổ sung trước khi chuyển.';
  if(/\bho so cu\b/.test(latest))return 'Giữ biên nhận nộp hồ sơ và bản giấy đã gửi. Đối chiếu giấy đang được xử lý có ghi đúng tên, mã doanh nghiệp và phần vốn góp hay chỉ khác địa chỉ.';
  if(/\bphieu hen\b/.test(latest))return /\bkhong ghi\b/.test(latest)
   ?'Có, hãy hỏi đơn vị trên phiếu hẹn họ sẽ tiếp nhận hồ sơ hay cấp giấy gì. Nêu rõ bạn cần đối chiếu phần vốn góp và địa chỉ doanh nghiệp đã thay đổi.'
   :'Kiểm tra phiếu hẹn có ghi đơn vị nhận và mục cần đối chiếu không. Nếu chỉ có ngày hẹn, hỏi qua thông tin liên hệ xem cần mang giấy ghi phần vốn hay giấy cập nhật thông tin doanh nghiệp.';
  if(/\bxu ly truc tuyen\b/.test(latest))return 'Mở yêu cầu trong hồ sơ trực tuyến và hỏi đúng đơn vị gửi họ cần xác minh dữ liệu về phần vốn hay việc đổi địa chỉ. Ghi lại mục bổ sung, kênh nộp và hạn nếu có.';
  if(/\bnoi mieng\b/.test(latest))return 'Ghi lại nội dung được báo rồi hỏi đơn vị xử lý xác nhận bằng văn bản họ cần đối chiếu mục nào. Giữ giấy ghi phần vốn và thông tin doanh nghiệp hiện tại để so khi nhận phản hồi.';
  if(/\bchua co huong dan\b/.test(latest))return 'Hỏi nơi giữ hồ sơ cần xác minh chủ sở hữu phần vốn hay cần đối chiếu doanh nghiệp sau khi đổi địa chỉ. Nêu loại giấy tờ đang có để họ chỉ rõ mục còn thiếu.';
  if(/\btu kiem tra\b/.test(latest))return 'Bạn có thể tự so tên và mã doanh nghiệp, địa chỉ ghi trên từng giấy và mục thể hiện phần vốn góp. Ghi lại giấy nào có địa chỉ cũ và giấy nào có địa chỉ mới, không cần gửi số hồ sơ hay ảnh.';
  return 'Trước hết, xác định giấy nào ghi phần vốn góp và giấy nào chỉ ghi địa chỉ doanh nghiệp. So mã và tên doanh nghiệp trên các giấy để tra xem địa chỉ cũ và mới có liên quan cùng hồ sơ hay không. Mình chưa tìm thấy nguồn đã duyệt xác nhận nơi nhận yêu cầu loại giấy nào.';
 }
 if(absentHeirEvidence(text)&&(followup||asksForCrossBorderSteps(latest)||/\b(?:nguoi thua ke|ban chup|uy quyen|phieu hen|ho so cu|chua chuyen ho so|noi mieng|xu ly truc tuyen|chua co huong dan)\b/.test(latest)||/\btu kiem tra\b/.test(latest))){
  if(asksForCrossBorderSteps(latest))return 'Ở nơi người thừa kế đang ở, ghi lại giấy họ có thể ký hoặc xin xác nhận và nơi có thể cấp giấy đó. Hỏi nơi giữ hồ sơ thừa kế họ cần đối chiếu giấy nào, có cần bản gốc hay chấp nhận hình thức khác.';
  if(/\bban chup\b/.test(latest))return /\b(?:kha ro|chua lay lai)\b/.test(latest)
   ?'Dùng bản chụp rõ để đối chiếu thông tin về quan hệ và cơ quan ban hành. Trước khi nộp, hỏi nơi giữ hồ sơ họ cần bản gốc để kiểm tra mục nào và có thể bổ sung sau hay không.'
   :'Kiểm tra bản chụp có đủ trang và thể hiện được quan hệ thừa kế, cơ quan cấp và ngày cấp hay không. Ghi lại mục còn thiếu để hỏi nơi nhận.';
  if(/\buy quyen\b/.test(latest))return /\b(?:mau uy quyen|chua ky)\b/.test(latest)
   ?'Hỏi nơi nhận mẫu đó cho phép người thân nộp hồ sơ, ký giấy hay nhận kết quả, ai phải ký và có cần xác nhận chữ ký không.'
   :'Ghi rõ người thân sẽ thay người thừa kế thực hiện việc nào. Hỏi nơi đang giữ hồ sơ họ yêu cầu xác nhận việc đại diện theo hình thức nào.';
  if(/\bphieu hen\b/.test(latest))return /\bkhong ghi\b/.test(latest)
   ?'Có, hãy hỏi đơn vị trên phiếu cuộc hẹn dùng để nộp giấy hay nhận kết quả. Nêu rõ người thừa kế đang ở nước ngoài để hỏi họ cần đối chiếu gì trước hẹn.'
   :'Xem phiếu hẹn ghi đơn vị, thời gian và mục đích gì. Nếu chỉ có ngày hẹn, hãy dùng thông tin liên hệ trên phiếu để hỏi người thừa kế cần làm bước nào từ xa.';
  if(/\bchua chuyen ho so\b/.test(latest))return 'Hỏi trước đơn vị đã nhận và vẫn đang giữ hồ sơ. Nêu ngày nộp ban đầu, việc người thừa kế không thể về và hỏi họ cần bổ sung gì trước khi chuyển hồ sơ.';
  if(/\bho so cu\b/.test(latest))return 'Giữ biên nhận và ngày nộp hồ sơ cũ. Kiểm tra hồ sơ hiện đang ở đơn vị nào để hỏi phần giấy tờ người thừa kế cần bổ sung từ nước ngoài.';
  if(/\bxu ly truc tuyen\b/.test(latest))return 'Kiểm tra thông báo trong hồ sơ trực tuyến và hỏi đơn vị gửi họ cần giấy chứng minh quan hệ, chữ ký hay giấy ủy quyền. Ghi lại kênh nộp và thời hạn nếu có.';
  if(/\bnoi mieng\b/.test(latest))return 'Ghi lại nội dung đã được báo và hỏi đúng đơn vị xử lý xác nhận phần giấy tờ còn thiếu qua kênh của hồ sơ. Mô tả rõ người thừa kế hiện không thể về.';
  if(/\bchua co huong dan\b/.test(latest))return 'Hỏi nơi nhận trước xem người thừa kế cần ký giấy nào hoặc có thể nhờ đại diện làm bước nào. Sau khi họ nêu yêu cầu, mới hỏi nơi cấp về giấy tờ cần bổ sung.';
  if(/\btom tat\b/.test(latest))return 'Bước đầu là xác định người thừa kế ở nước ngoài cần ký hay nhờ đại diện làm việc gì. Dữ kiện còn thiếu là nơi giữ hồ sơ chấp nhận cách xác nhận chữ ký hoặc ủy quyền nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận yêu cầu cụ thể.';
  if(/\bhai buoc\b/.test(latest))return '1. Xác định giấy nào chứng minh quan hệ và việc nào người thừa kế cần tự ký. 2. Hỏi nơi đang giữ hồ sơ giấy nào có thể bổ sung từ xa và họ chấp nhận cách xác nhận chữ ký hoặc ủy quyền nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận hồ sơ cụ thể.';
  if(/\btu kiem tra\b/.test(latest))return 'Bạn có thể tự ghi loại giấy đã có, nơi cấp và việc người thừa kế cần thực hiện từ xa. Chỉ cần mô tả mục còn thiếu, không cần gửi ảnh hay tên.';
  return followup
   ?'Xác định trước người thừa kế cần ký giấy nào và việc nào muốn thực hiện thông qua người đại diện. Sau đó hỏi nơi giữ hồ sơ họ chấp nhận hình thức xác nhận chữ ký hoặc ủy quyền nào khi người thừa kế ở nước ngoài. Mình chưa tìm thấy nguồn đã duyệt xác nhận danh sách giấy tờ cụ thể.'
   :'Mình chưa tìm thấy nguồn đã duyệt cho danh sách giấy tờ. Để chuẩn bị, hãy ghi lại giấy tờ chứng minh quan hệ thừa kế đang có, nơi đang xử lý hồ sơ và việc người thừa kế muốn thực hiện từ nước ngoài.';
 }
 if(overpaymentReceiptEvidence(text)&&(followup||overpaymentReceiptEvidence(latest)||/\b(?:uy quyen|tu kiem tra)\b/.test(latest))){
  if(/\btom tat\b/.test(latest))return 'Bước đầu là đối chiếu kỳ thuế, ngày và số tiền trên biên nhận. Còn cần xác minh hồ sơ quản lý có ghi khoản nộp thừa của cùng kỳ hay không. Mình chưa tìm thấy nguồn đã duyệt xác nhận giá trị của biên nhận cho việc này.';
  if(/\b(?:mau uy quyen|chua ky)\b/.test(latest))return 'Hỏi nơi đang quản lý hồ sơ mẫu đó cho phép người thân chỉ nộp giấy hay cả yêu cầu đối chiếu và nhận kết quả, ai cần ký và họ tiếp nhận theo hình thức nào. Giữ riêng thông tin về kỳ thuế và số tiền trên biên nhận.';
  if(/\buy quyen\b/.test(latest))return 'Trước khi làm giấy ủy quyền, hỏi nơi quản lý hồ sơ người thân có thể thay bạn yêu cầu kiểm tra khoản nộp thừa hay chỉ nộp giấy. Nêu rõ hiện bạn chỉ còn biên nhận để họ cho biết cần đối chiếu thêm chứng từ gì.';
  if(/\btu kiem tra\b/.test(latest))return 'Bạn có thể tự ghi kỳ thuế, ngày nộp, số tiền và nội dung trên biên nhận. Tách riêng mục biên nhận có ghi và mục chỉ thể hiện trên thông báo nộp thừa nếu có. Không cần gửi mã số thuế hoặc ảnh.';
  if(/\bgiay to (?:nao|gi) can doi chieu\b/.test(latest))return 'Đối chiếu biên nhận với thông báo hoặc sổ ghi nhận khoản nộp thừa nếu bạn có. Kiểm tra cả hai nói đến cùng kỳ thuế và cùng khoản tiền hay không.';
  return followup
   ?'Trước hết, ghi kỳ thuế, số tiền và ngày nộp trên biên nhận. Sau đó xác minh với nơi quản lý hồ sơ xem họ có thông tin đối chiếu về khoản nộp thừa của cùng kỳ hay không. Mình chưa tìm thấy nguồn đã duyệt xác nhận biên nhận hiện có đủ cho việc bạn hỏi.'
   :'Mình chưa tìm thấy nguồn đã duyệt trả lời trực tiếp. Bạn có thể dùng biên nhận để xác định khoản tiền, ngày nộp và kỳ thuế nếu có ghi, rồi hỏi nơi quản lý hồ sơ cần đối chiếu thêm chứng từ nào về khoản nộp thừa.';
 }
 return null;
}

const willWitnessAndRepresentation=(text:string)=>
 /\b(?:nguoi )?lam chung\b/.test(text)&&/\bdi chuc\b/.test(text)
 &&/\b(?:nguoi than (?:thuc hien|lam|nop) thay|uy quyen cho nguoi than)\b/.test(text)
 &&!/\b(?:tranh chap|khieu nai|ket luan vu viec|nguoi than nop (?:don|ho so)|nguoi than nhan ho so)\b/.test(text);

function proxyTaxChecklist(text:string){
 return /\b(?:giay to|giay uy quyen)\b/.test(text)
  &&/\b(?:nop|gui) (?:ho so|to khai) thue\b[^.!?]*\b(?:thay|ho) (?:nguoi khac|nguoi than)\b/.test(text)
  &&!/\b(?:tu choi|khieu nai|tranh chap|tinh (?:giup|minh)|so thue (?:phai|can) nop)\b/.test(text);
}

export function proxyTaxPreparation(question:string):string|null{
 const state=intakeState(question.replace(/\nCâu hỏi tiếp: /g,'\n'));
 const text=normalized(state.text),latest=normalized(state.text.split('\n').at(-1)||'');
 if(!proxyTaxChecklist(text)||(!proxyTaxChecklist(latest)&&!isChecklistFollowup(latest)&&!/\b(?:tu kiem tra|phieu hen|du kien co the dung ngay|chua lay duoc them giay to)\b/.test(latest)))return null;
 if(/\bphieu hen\b/.test(latest))return /\bkhong ghi\b/.test(latest)
  ?'Có. Hỏi đơn vị trên phiếu cuộc hẹn dùng để nộp hồ sơ thuế thay, xác minh ủy quyền hay nhận kết quả. Nêu rõ người nộp thuế đang ở nước ngoài nếu đó là trường hợp của bạn.'
  :'Xem phiếu hẹn ghi nơi tiếp nhận, ngày hẹn và mục đích gì. Hỏi đơn vị đó người đi thay cần mang giấy nào để xác minh việc nộp thay.';
 if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng loại hồ sơ, kỳ thuế và thông tin trên phiếu hẹn nếu có để hỏi đúng nơi tiếp nhận. Còn cần xác minh bạn chỉ nộp thay hay được ký hoặc nhận kết quả, và nơi nhận cần giấy nào cho việc đó.';
 if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi tiếp nhận: Tôi có thể mang hồ sơ hiện có tới để đối chiếu trước không, và nếu chỉ nộp thay thì họ cần xác nhận ủy quyền theo hình thức nào?';
 if(/\btom tat\b/.test(latest)){
  return 'Bước đầu là xác định loại hồ sơ và việc bạn sẽ làm thay. Cần hỏi nơi tiếp nhận họ yêu cầu giấy ủy quyền hoặc giấy tờ đối chiếu nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận danh sách giấy tờ cho trường hợp này.';
 }
 if(/\b(?:hai buoc|theo thu tu|quay lai)\b/.test(latest)){
  return 'Bước một, ghi rõ bạn sẽ ký hay chỉ nộp hồ sơ thay, cùng loại hồ sơ và kỳ thuế. Bước hai, hỏi nơi tiếp nhận cách họ xác minh ủy quyền khi người nộp thuế ở nước ngoài. Mình chưa tìm thấy nguồn đã duyệt để khẳng định cần giấy tờ cụ thể nào.';
 }
 if(/\btu kiem tra\b/.test(latest))return 'Bạn có thể tự ghi loại hồ sơ, kỳ thuế, ai đã ký và người nộp thay sẽ thực hiện việc nào. Nếu có giấy ủy quyền, xem phạm vi công việc ghi trên đó nhưng không cần gửi ảnh hoặc mã số thuế.';
 if(/\bgiay to (?:nao|gi) can doi chieu\b/.test(latest))return 'So loại hồ sơ và kỳ thuế trên tờ khai với phần công việc ghi trong giấy ủy quyền nếu có. Kiểm tra giấy đó đề cập ký tờ khai hay chỉ nộp hồ sơ, rồi hỏi nơi nhận họ cần thêm thông tin nào để đối chiếu.';
 return 'Mình chưa tìm thấy nguồn đã duyệt xác nhận danh sách giấy tờ. Để tự kiểm tra, bạn có thể ghi lại loại hồ sơ, kỳ thuế và ai sẽ ký hoặc nộp thay. Hỏi nơi tiếp nhận họ cần xác minh việc ủy quyền bằng giấy tờ nào. Bạn không cần gửi ảnh giấy tờ cá nhân tại đây.';
}

// Public document requirements can be looked up once the place is known.
// Personal disputes and requests for a case determination still use intake.
export function isPublicSourceLookup(question:string){
 const state=intakeState(question.replace(/\nCâu hỏi tiếp: /g,'\n'));
 const text=normalized(state.text),latest=normalized(state.text.split('\n').at(-1)||'');
 // Public tax questions may name a criterion or income type without using the phrase 'tax residency'.
 const publicTaxQuestion=/\b(?:cu tru thue|dien (?:khong )?cu tru|thue tien luong|183 ngay)\b/.test(text)
  &&/\b(?:thu nhap|luong|giam tru gia canh|183 ngay|ky tinh thue|khai niem|quoc tich|cho o thuong xuyen)\b/.test(latest)
  &&!/\b(?:truong hop cua|ho so cua|cua toi|cua minh|toi dang|toi da|toi o|toi co|giup toi|tinh (?:giup|minh)|so thue (?:phai|can) nop|mein\w*)\b/.test(text);
 if(publicTaxQuestion&&countryState(state.countryText).known)return true;
 const publicConcept=/\b(?:cu tru thue|thue thu nhap|tinh thue|thue tien luong|quyet toan|quoc tich)\b/.test(text)
  &&/\b(?:dua vao dau|can cu nao|giong nhau|khac nhau|co phai|co tu dong|co the|tinh the nao|tinh tu|tinh thue|tinh giam|tu khi nao|mat chua|la gi|khai niem|neu)\b/.test(latest)
  &&!/\b(?:truong hop cua|ho so cua|cua toi|cua minh|toi dang|toi da|giup toi|mein\w*)\b/.test(text);
 if(publicConcept&&countryState(state.countryText).known)return true;
 const taxDocumentComparison=/\b(?:phan biet|so sanh|khac nhau)\b/.test(latest)
  &&/\b(?:chung tu nop phat|chung tu thue nop thua)\b/.test(latest)
  &&/\b(?:thue goc|bien nhan nop tien)\b/.test(latest)
  &&!/\b(?:tu choi|khieu nai|tranh chap|tinh (?:giup|minh)|so thue (?:phai|can) nop)\b/.test(latest);
 if(taxDocumentComparison&&countryState(state.countryText).known)return true;
 if(countryState(state.countryText).known&&proxyTaxPreparation(question))return true;
 if((unsignedWorkHandover(text)||warrantyRepairComparison(text)||renamedPlaceRecord(text)||transferPendingTranscript(text)||multipageCopySealEvidence(text)||deliveryTimestampEvidence(text)||disputedSignatureDocument(text)||childTravelWithGrandparents(text)||rentTransferReceipt(text)||addressHistoryEvidence(text)||incompleteCopyEvidence(text)||maritalStatusPeriod(text)||incomeEvidenceAfterFiling(text)||leaveCarryoverEvidence(text)||assetDocumentHandover(text)||projectCompensationEvidence(text)||travelReimbursementEvidence(text)||overpaymentReceiptEvidence(text)||custodyDecisionCopy(text)||cashReceiptReconciliation(text)||overtimeAndBonusEvidence(text)||invoiceAdjustmentEvidence(text)||taxPenaltyReceiptEvidence(text)||parentChildRecordEvidence(text)||foreignDivorceRecordEvidence(text)||absentHeirEvidence(text)||inheritedEquityDocuments(text)||signedElectronicDocument(text)||birthRecordNationality(text)||translationAppendixEvidence(text)||enrollmentIdentityEvidence(text)||coOwnedAssetEvidence(text)||carrierHandoverEvidence(text)||hostedAddressEvidence(text)||familyAddressRegistration(text)||inheritanceNameChange(text)||willWitnessAndRepresentation(text)||multipleWillWitnesses(text)||travelInsuranceDates(text)||marriageRecordCopyEvidence(text)||birthExtractForEnrollment(text)||scholarshipProgramChange(text)||translationAndNotarizationComparison(text)||oldCopyAfterRenumbering(text)||creditTransferEvidence(text)||originalLostAfterTranslation(text))&&documentEvidencePreparation(question))return true;
 if(residenceNameChangePreparation(question))return true;
 if(countryState(state.countryText).known&&rentalRepairPreparation(question))return true;
 const crossBorderDocument=isChecklistFollowup(latest)||asksForCrossBorderSteps(latest)||/\bban dich\b/.test(latest)?text:latest;
 if(/\b(?:quan he (?:me con|cha con)|ban dien tu)\b/.test(crossBorderDocument)
  &&documentEvidencePreparation(question))return true;
 const receivingOfficeTranslation=/\b(?:co quan nhan|noi nhan|co quan tiep nhan)\b/.test(latest)
  &&/\b(?:hinh thuc|yeu cau|chap nhan|chung thuc|cong chung)\b/.test(latest)
  &&/\bban dich\b/.test(latest)
  &&!/\b(?:tu choi|khieu nai|tranh chap)\b/.test(latest);
 if(receivingOfficeTranslation&&countryState(latest).known)return true;
 const willWitnessQuestion=/\b(?:vai tro|dieu kien|ai co the)\b[^.!?]*\b(?:nguoi )?lam chung\b/.test(latest)
  &&/\bdi chuc\b/.test(latest)&&!/\b(?:tu choi|khieu nai|tranh chap|ket luan vu viec)\b/.test(latest);
 if(willWitnessQuestion&&!willWitnessAndRepresentation(latest)&&countryState(state.countryText).known)return true;
 const absentHeirChecklist=/\b(?:ho so|giay to)\b[^.!?]*\bnguoi thua ke\b/.test(latest)
  &&/\b(?:o nuoc khac|o nuoc ngoai|khong the ve)\b/.test(latest)
  &&!/\b(?:tu choi|khieu nai|tranh chap|ket luan vu viec)\b/.test(latest);
 if(absentHeirChecklist&&countryState(state.countryText).known)return true;
 const checklistFollowup=isChecklistFollowup(latest);
 if(countryState(state.countryText).known&&(isWorkScheduleComparison(latest)||workSchedulePreparation(question)))return true;
 if(remoteCancellationChecklist(text,latest)&&countryState(state.countryText).known)return true;
 if(state.topic?.id==='contract'&&electronicCopyChecklist(text,latest)&&countryState(state.countryText).known)return true;
 const birthRecordFollowup=checklistFollowup||/\b(?:thong tin (?:nao|gi) con can lam ro|buoc can xac minh)\b/.test(latest);
 const birthRecordRequest=birthRecordFollowup?text:latest;
 const birthRecordCorrection=/\b(?:bo sung|dinh chinh|cai chinh)\b[^.!?]*\b(?:giay khai sinh|ho tich)\b/.test(birthRecordRequest)
  &&/\b(?:quoc tich|thieu thong tin|khong ghi|ghi sai)\b/.test(birthRecordRequest)
  &&!/\b(?:tu choi|khieu nai|tranh chap)\b/.test(birthRecordRequest);
 if(birthRecordCorrection&&countryState(state.countryText).known)return true;
 const residenceRequest=checklistFollowup&&state.topic?.id==='residence'?text:latest;
 if(residenceReplacement(residenceRequest,text)&&countryState(state.countryText).known)return true;
 const checklist=/\b(?:giay(?: to)? gi|giay to nao|can (?:gi|mang|nop|xuat trinh|khai)|tu khi nao|thoi diem nao|(?:lam|nop|den) o dau|o dau|mat bao lau|ai co the|nho (?:nguoi than|nguoi khac) (?:di )?(?:nop|nhan)|unterlagen|dokumente|welche|ab wann)\b/;
 return countryState(state.countryText).known
  &&/\b(?:cong chung|chung thuc|sao y|mo tai khoan|giay khai sinh|cap doi the can cuoc|doi the can cuoc|ket hon|beglaubigung|kontoeroffnung)\b/.test(text)
  &&checklist.test(latest)
  &&!/\b(?:cua toi|cua minh|vu viec|tranh chap|khieu nai|tu choi|da nop|ho so ca nhan|mein fall|streit|abgelehnt)\b/.test(text);
}
export function clarificationText(kind:DetailKind|'country',question:string){return (kind==='country'?slotText(country,question):texts[kind])[german(question)?1:0];}
export function nextClarification(question:string,asked:readonly string[]=[],detail?:DetailKind|'country'):Clarification|null{
 if(asked.length>=MAX_CLARIFICATIONS||isGeneralExplanation(question))return null;
 const state=intakeState(question),topic=state.topic,text=normalized(state.text),lastRaw=state.text.split('\n').at(-1)||question,last=normalized(lastRaw);
 const opening=vague.test(last)||Boolean(topic&&(topic.bare.test(stripPrefix(last))||asked.length||topicIntent.test(text)&&!goalKnown.test(text)||!goalKnown.test(text)&&!/[?？]/.test(lastRaw)&&last.split(' ').length<=10));
 if(!opening&&!detail)return null;
 const place=countryState(state.countryText);
 const choice=(slot:Slot):Clarification|null=>{
  let key=state.scope?state.scope+'.'+slot.key.split('.').at(-1):slot.key;
  const already=asked.includes(key)||state.segment<=1&&!slot.key.includes('.')&&asked.includes(slot.key);
  if(slot.key==='country'&&place.corrected&&!place.known&&already)key+='-correction';
  else if(already)return null;
  if(asked.includes(key))return null;
  const known=slot.key==='country'?place.known:typeof slot.known==='function'?slot.known(state.text):slot.known?.test(text);
  return known?null:{key,text:slotText(slot,['timeline','contract.kind'].includes(slot.key)?state.text:lastRaw)[german(state.text)?1:0]};
 };
 for(const slot of topic?.slots||[]){const selected=choice(slot);if(selected)return selected;}
 if(topic&&!detail)return null;
 if(detail==='country'){const selected=choice(country);if(selected)return selected;}
 const order=detail&&detail!=='country'?[detail,...detailKinds.filter(kind=>kind!==detail)]:detailKinds;
 for(const kind of order){const selected=choice({key:kind,text:texts[kind],...(kind==='timeline'?{known:timeline.known}:kind==='goal'?{known:goalKnown}:{})});if(selected)return selected;}
 return null;
}
export function initialClarification(question:string){return nextClarification(question)?.text||null;}
export type ClarificationMessage={role:string;body:unknown;metadata?:{kind?:string;clarificationKey?:string;aiConsent?:{version?:string}}};
// Bind only unambiguous short answers to our own specific factual question.
// These labels preserve context, not proof of title or a legal conclusion.
export function contextualIntakeReply(body:string,key?:string){
 if(/^family(?:-\d+)?\.parties$/.test(key||'')){
  const self=normalized(body);
  if(/^(?:toi|minh|chinh toi|cho toi|cho minh)$/.test(self))return 'Tôi là một trong hai vợ chồng.';
  if(/^(?:ich|ich selbst|fur mich|ich bin selbst betroffen)$/.test(self))return 'Ich bin selbst einer der Ehepartner.';
 }
 const kind=/^property(?:-\d+)?\.(owner|document)$/.exec(key||'')?.[1],text=normalized(body);
 if(!kind)return body;
 const de=/^(?:ich|mein|meine|meinen|ja|nein|noch|weiss|weiß|keine)\b/.test(text);
 const owner=/^(?:toi|minh|(?:bo|cha|me|vo|chong|ong|ba|anh|chi|em|con)(?: toi| minh)?|vo chong toi|nguoi khac|ngan hang|ich(?: selbst)?|meine? (?:mutter|vater|eltern|frau|mann)|jemand anderes)$/;
 const document=/^(?:co(?: roi)?|da co(?: roi)?|khong(?: co)?|chua(?: co)?|chua co so|ja|nein|noch nicht)$/;
 const unknown=/^(?:chua ro|khong ro|chua biet|khong biet|weiss nicht|weiß nicht|keine ahnung)$/;
 if(!(unknown.test(text)||(kind==='owner'?owner:document).test(text)))return body;
 return (kind==='owner'?(de?'Eingetragener Eigentümer: ':'Người đang đứng tên: '):(de?'Nachweis: ':'Giấy chứng nhận: '))+body;
}
export function contextualIntakeHistory(previous:ClarificationMessage[]){
 const result=new Map<ClarificationMessage,string>();let pending:string|undefined;
 for(const row of [...previous].reverse()){
  if(row.role==='assistant')pending=row.metadata?.kind==='clarify'?row.metadata.clarificationKey:undefined;
  else if(row.role==='user'){result.set(row,contextualIntakeReply(String(row.body),pending));pending=undefined;}
  else pending=undefined;
 }
 return result;
}
// Rows arrive newest first. Only consented customer turns can become provider
// context; local fixed questions may still use legacy turns without uploading them.
export function clarificationHistory(previous:ClarificationMessage[],consentVersion:string){
 const trail:ClarificationMessage[]=[];let count=0;const keys:string[]=[];
 for(const row of previous){
  if(row.role==='assistant'){if(row.metadata?.kind!=='clarify')break;if(row.metadata.clarificationKey==='acknowledgement')continue;count++;const key=row.metadata.clarificationKey||detailKinds.find(kind=>texts[kind].includes(String(row.body)));if(key&&!keys.includes(key))keys.push(key);}
  else if(row.role!=='user')break;
  trail.push(row);
 }
 const users=count?trail.filter(row=>row.role==='user').reverse():[],contextual=contextualIntakeHistory(trail);
 const answers:Record<string,string>={};let pendingKey:string|undefined;
 for(const row of [...trail].reverse()){if(row.role==='assistant')pendingKey=row.metadata?.clarificationKey;else if(row.role==='user'&&pendingKey){answers[pendingKey]=String(row.body);pendingKey=undefined;}}
 return {count,keys,answers,pendingKey,localContext:users.map(row=>contextual.get(row)||String(row.body)).join('\n'),context:users.filter(row=>row.metadata?.aiConsent?.version===consentVersion).map(row=>contextual.get(row)||String(row.body)).join('\n')};
}

// Intake is a completeness gate, not a quota of questions. Asking a slot does
// not mean that the customer supplied it; vague replies must stay in intake.
const emptyReply=/^(?:hay(?: qua)?|cam on(?: ban)?|danke|gut|giup toi(?: voi)?|thu(?: xem)?|test(?:ing)?|abc|asdf\w*|ok(?:ay)?|uh|u|um|vang|da|khong|co|sao|sao vay|gi|khong biet|chua biet|khong ro|chua ro|khong hieu|nichts|ja|nein|weiss nicht|keine ahnung)$/;
const partyRoles=/\b(anh chi em|ong ba|cha|me|con|vo|chong|nguoi mua|nguoi ban|ngan hang|doanh nghiep|ca nhan|chu so huu|nguoi lao dong|nguoi su dung lao dong|geschwister|grosseltern|eltern|kind\w*|ehepartner|kaufer|verkaufer|bank|unternehmen|arbeitnehmer|arbeitgeber)\b/;
const partyFacts=(value:string)=>{
 let known=false;
 for(const line of value.split('\n')){
  const text=normalized(line.normalize('NFC').replace(/(?<!\p{L})còn(?!\p{L})/giu,'remaining')),unclear=/\b(khong biet|chua biet|khong ro|chua ro|weiss nicht|weiß nicht|unklar)\b/.test(text);
  if(partyRoles.test(text))known=!unclear;
  else if(unclear&&/\b(cac ben|ben lien quan|vai tro|nguoi lien quan|beteiligten|parteien|rollen)\b/.test(text))known=false;
 }
 return known;
};
function propertyFacts(value:string){
 let ownerKnown=false,documentKnown=false;
 // German uncertainty governs its dependent clause even across the comma.
 // Splitting "weiß nicht, ob …" would otherwise preserve an older known fact.
 const clauses=value.normalize('NFC').replace(/\b(wei(?:ss|ß) nicht|keine Ahnung|unklar)\s*,\s*((?:ob|wer|auf wen)\b[^,\n;.!?]*)/giu,(whole,uncertainty,dependent)=>
  /\beingetragen\b/i.test(dependent)||/\bob\b.*\b(?:grundbuch\w*|urkunde\w*|(?:eigentums)?nachweis\w*)\b.*\b(?:gibt|habe|hat|haben|vorliegt|vorhanden|existiert)\b/i.test(dependent)?uncertainty+' '+dependent:whole)
  .replace(/(^|[\n;.!?]\s*|,\s*)((?:(?:tôi|toi|mình|minh|em|tớ|to) )?(?:không biết|khong biet|chưa biết|chua biet|không rõ|khong ro|chưa rõ|chua ro))\s*,\s*([^,\n;.!?]*)/giu,(whole,prefix,uncertainty,dependent)=>{
   const text=normalized(dependent);
   const owner=/^(?:ai\b|(?:dat|manh dat|thua dat)\b).*\bdung ten\b/.test(text);
   const document=/^(?:(?:dat|manh dat|thua dat)(?: nay| do)? )?(?:(?:da |chua )?co (?:so do|so hong|giay chung nhan)|(?:so do|so hong|giay chung nhan)(?: da)? (?:co|duoc cap))\b/.test(text);
   return owner||document?prefix+uncertainty+' '+dependent:whole;
  });
 for(const clause of clauses.split(/[\n,;]|(?<=[.!?？])\s+/)){
  const text=normalized(clause),unclear=/\b(khong biet|chua biet|chua ro|khong ro|weiss nicht|weiß nicht|keine ahnung|unklar)\b/.test(text);
  if(/\b(dung ten|chua dung ten|chua sang ten|dang su dung|dang quan ly|eingetragen|eigentumer\w*)\b/.test(text)&&(unclear||! /\b(ai (?:dang )?dung ten|dung ten ai|auf wen.*eingetragen|wer.*eingetragen)\b/.test(text)))ownerKnown=!unclear;
  const documentMention=/\b(so do|so hong|giay chung nhan|co so|chua co so|chua duoc cap so|grundbuch\w*|urkunde\w*|(?:eigentums)?nachweis\w*)\b/.test(text);
  const ownershipOnlyUnclear=unclear&&(/\beingetragen\b/.test(text)&&!/\b(so do|so hong|giay chung nhan|urkunde\w*|(?:eigentums)?nachweis\w*)\b/.test(text)||/\bdung ten\b/.test(text)&&!/\b(?:co (?:so do|so hong|giay chung nhan)|duoc cap (?:so|giay))\b/.test(text));
  const documentQuestion=/\b(la gi|la sao|nghia la gi|co nghia|was ist|was bedeutet|was heisst|was heißt)\b/.test(text)||/\b(?:so do|so hong|giay chung nhan) (?:chua|khong|nao|gi)\b/.test(text)||/^(?:ban (?:dang )?hoi|y ban|welche\w*|was fur|ob)\b/.test(text)||/^(?:gibt es|habe ich|haben sie|wissen sie)\b/.test(text)&&/[?？]/.test(clause);
  if(documentMention&&!ownershipOnlyUnclear&&(unclear||!documentQuestion))documentKnown=!unclear;
 }
 const land=/\b(dat|dat dai|manh dat|thua dat|dat cua|ve dat|so do|so hong|grundstuck\w*)\b/.test(normalized(value.normalize('NFC').replace(/(?<!\p{L})(?:đặt|đạt)(?!\p{L})/giu,'action')));
 return {ownerKnown,documentKnown,complete:!land||ownerKnown&&documentKnown};
}
const fillerWords=new Set('toi minh em anh chi ban muon can dang hoi nho giup tu van ho tro mot chut ti it ve nay kia do ay no the vay nhu la xin chao voi nhe a ah uh vang da ich mochte will brauche etwas fragen bitte hilfe ja gut'.split(' '));
// Unknown topics are not filler. Only positively recognized empty replies may
// become disposable intake; the caller separately protects retained history.
export function isVagueIntakeReply(text:string){const value=normalized(text);return !value||vague.test(value)||emptyReply.test(value)||value.split(' ').every(word=>fillerWords.has(word));}
// These fragments refer to the last answered topic only when the caller has
// an actual prior answer and consented customer context. Alone they stay vague.
export function acknowledgementText(text:string){
 const value=normalized(text);
 if(!/^(?:(?:ok|okay|vang|da|gut) )?(?:cam on(?: ban| nhe| rat nhieu)?|da hieu(?: roi)?|toi hieu roi|danke(?: schon| sehr| fur die hilfe)?|vielen dank|verstanden|alles klar)$/.test(value))return null;
 return german(text)||/danke|dank|verstanden|alles klar/.test(value)?'Gern. Wenn Sie noch etwas klären möchten, schreiben Sie einfach hier weiter.':'Rất vui được hỗ trợ bạn. Khi cần làm rõ thêm, bạn cứ nhắn tại đây nhé.';
}
export const isBriefIntakeFollowup=(text:string)=>/^(?:(?:con|the con|vay con|und(?: die| das| der)?|was ist mit) )?(?:chi phi|thu tuc|giay to|thoi han|bao lau|kosten|verfahren|unterlagen|fristen?|dauer)(?: (?:thi sao|nhu the nao|bao nhieu|ra sao|la gi|genau))?$/.test(normalized(text).replace(/^(?:cam on(?: ban)?|danke(?: schon| sehr)?|vielen dank|vang|ok|okay|verstanden|alles klar)[,;.! ]+/,''));
const usableReply=(text:string)=>!isVagueIntakeReply(text)&&/[\p{L}\p{N}]/u.test(normalized(text));
export function intakeClarification(question:string,asked:readonly string[]=[],answers:Record<string,string>={}):Clarification|null{
 if(isGeneralExplanation(question))return null;
 const state=intakeState(question),text=normalized(state.text),last=state.text.split('\n').at(-1)||question;
 const prompt=(key:string,pair:Pair):Clarification=>({key,text:pair[german(state.text)?1:0]});
 const stillIdentifyingCountry=/\b(?:van can xac dinh|can cach xac dinh|lam sao de xac dinh) (?:quoc gia|nuoc nao)\b/.test(normalized(last));
 if(!countryState(state.countryText).known&&stillIdentifyingCountry&&!asked.includes('intake.country-identification')){
  return prompt('intake.country-identification',[
   'Nếu đã có giấy hẹn hoặc yêu cầu bổ sung, xem cơ quan nào gửi và hồ sơ sẽ được nộp ở đâu. Nếu chưa nộp, ghi riêng nơi cấp giấy, nơi bạn định dùng giấy và nơi sự việc xảy ra. Các thông tin này giúp xác định quốc gia cần tra cứu.',
   'Prüfen Sie in einer Terminbestätigung oder Nachforderung, welche Stelle sie gesendet hat und wo der Antrag eingereicht wird. Falls noch nichts eingereicht wurde, halten Sie Ausstellungsort, vorgesehenen Verwendungsort und Ort des Sachverhalts getrennt fest. So lässt sich das zuständige Land eingrenzen.',
  ]);
 }
 const receivingCoOwnedDocument=coOwnedAssetEvidence(text)
  &&!/\b(?:tranh chap|khieu nai|tu choi|ket luan vu viec|giay chung nhan|van ban thoa thuan|ban an|quyet dinh)\b/.test(text);
 if(residenceAddressCorrection(text)&&!asked.includes('intake.residence-address-error'))return prompt('intake.residence-address-error',[
  'Bạn có thể đối chiếu số nhà trên giấy xác nhận cư trú với giấy tờ đang ghi địa chỉ đúng, rồi kiểm tra tên cơ quan đã cấp giấy. Chỗ sai chỉ nằm trên giấy xác nhận hay cả trong dữ liệu nơi cư trú?',
  'Vergleichen Sie die Hausnummer auf der Wohnsitzbescheinigung mit einem Beleg zur richtigen Adresse und prüfen Sie die ausstellende Stelle. Steht der Fehler nur auf der Bescheinigung oder auch in den Meldedaten?',
 ]);
 if(drivingLicenceMove(text)&&!asked.includes('intake.driving-licence-move'))return prompt('intake.driving-licence-move',[
  'Trước hết, ghi lại nước cấp bằng, hạng bằng và ngày hết hạn. Bạn cần dùng bằng để lái xe, đổi sang bằng của nước nơi ở mới hay bổ sung hồ sơ đã nộp?',
  'Notieren Sie zuerst Ausstellungsland, Führerscheinklasse und Ablaufdatum. Möchten Sie damit fahren, ihn am neuen Wohnort umtauschen oder bereits eingereichte Unterlagen ergänzen?',
 ]);
 if(rentAndManagementFees(text)&&!asked.includes('intake.rent-management-fees'))return prompt('intake.rent-management-fees',[
  'Trước hết, đối chiếu tên khoản thu, kỳ thu và đơn vị ghi trên từng bảng phí với hợp đồng thuê. Hợp đồng ghi phí quản lý thành khoản riêng hay gộp vào tiền thuê?',
  'Vergleichen Sie zuerst Bezeichnung, Abrechnungszeitraum und Aussteller beider Abrechnungen mit dem Mietvertrag. Sind die Verwaltungskosten separat aufgeführt oder in der Miete enthalten?',
 ]);
 if(insuranceContributionGap(text)&&!asked.includes('intake.insurance-contribution-gap'))return prompt('intake.insurance-contribution-gap',[
  'Đối chiếu tháng cuối ghi nhận ở đơn vị cũ, tháng đầu ở đơn vị mới và các tháng còn thiếu. Bạn đã có bản ghi quá trình đóng của cả hai giai đoạn hay chỉ có chứng từ từ một đơn vị?',
  'Vergleichen Sie den letzten erfassten Monat beim früheren und den ersten beim neuen Arbeitgeber. Haben Sie Beitragsnachweise für beide Zeiträume oder nur von einer Stelle?',
 ]);
 if(workplaceChangeByEmail(text)&&!asked.includes('intake.workplace-change-email'))return prompt('intake.workplace-change-email',[
  'Đối chiếu địa điểm trong hợp đồng với địa điểm ghi trong email. Email có nêu rõ nơi làm việc mới và ngày bắt đầu áp dụng không?',
  'Vergleichen Sie den Arbeitsort im Vertrag mit der E-Mail. Nennt die E-Mail den neuen Arbeitsort und den Beginn der Änderung?',
 ]);
 if(multipleWageStatements(text)&&!asked.includes('intake.multiple-wage-statements'))return prompt('intake.multiple-wage-statements',[
  'Đối chiếu kỳ trả tiền công, số tiền và khoản đã khấu trừ trên chứng từ của từng nơi chi trả. Bạn đã có giấy xác nhận khoản chi của cả hai nơi hay mới có chứng từ từ một nơi?',
  'Vergleichen Sie Abrechnungszeitraum, Vergütung und einbehaltene Beträge der beiden Zahlstellen. Haben Sie Nachweise von beiden oder nur von einer Stelle?',
 ]);
 if(refundOfficeAfterMove(text)&&!asked.includes('intake.refund-office-after-move'))return prompt('intake.refund-office-after-move',[
  'Trước hết, kiểm tra kỳ thuế, nơi cư trú khi nộp và nơi đang tiếp nhận hồ sơ. Hồ sơ đã có biên nhận hoặc mã theo dõi của cơ quan cũ chưa?',
  'Prüfen Sie zuerst den Steuerzeitraum, den Wohnsitz bei Antragstellung und die bisher zuständige Stelle. Gibt es bereits eine Eingangsbestätigung oder ein Aktenzeichen?',
 ]);
 if(marriedSurnameChange(text)&&!asked.includes('intake.married-surname-change'))return prompt('intake.married-surname-change',[
  'Hãy đối chiếu họ trên hộ chiếu với họ trên giấy kết hôn và giấy tờ ghi nhận họ mới nếu có. Nơi tiếp nhận cần chứng minh việc đổi họ hay cần cập nhật họ trên một giấy tờ cụ thể?',
  'Vergleichen Sie den Familiennamen im Reisepass mit dem in der Heiratsurkunde und einem gegebenenfalls vorhandenen Namensnachweis. Geht es um den Nachweis der Namensänderung oder um die Aktualisierung eines Dokuments?',
 ]);
 if(foreignMarriageRecording(text)&&!asked.includes('intake.foreign-marriage-recording'))return prompt('intake.foreign-marriage-recording',[
  'Trước hết, đối chiếu giấy kết hôn với bản dịch về họ tên, ngày đăng ký và nơi cấp. Bạn cần ghi việc kết hôn vào hồ sơ hộ tịch ở nước nào?',
  'Vergleichen Sie zuerst Urkunde und Übersetzung hinsichtlich Namen, Eintragungsdatum und Ausstellungsort. In welchem Land soll die Eheschließung ins Register eingetragen werden?',
 ]);
 if(utilityAccountChange(text)&&!asked.includes('intake.utility-account-change'))return prompt('intake.utility-account-change',[
  'Trước hết, kiểm tra tên đơn vị cung cấp và ghi lại ngày bàn giao cùng chỉ số công tơ. Hợp đồng hiện vẫn còn hiệu lực hay người đứng tên cũ đã yêu cầu chấm dứt?',
  'Prüfen Sie zuerst den Anbieter und halten Sie Übergabedatum und Zählerstand fest. Läuft der Vertrag noch oder hat die bisherige Vertragspartei ihn bereits gekündigt?',
 ]);
 if(postContractConfidentiality(text)&&!asked.includes('intake.post-contract-confidentiality'))return prompt('intake.post-contract-confidentiality',[
  'Hãy kiểm tra điều khoản có ghi thời hạn bảo mật sau khi hợp đồng kết thúc và có nhắc đến thông tin đã công khai hay không. Bạn có thể mô tả hai điểm đó mà không cần gửi nội dung mật.',
  'Prüfen Sie, ob die Klausel eine Frist nach Vertragsende nennt und öffentlich bekannte Informationen behandelt. Beschreiben Sie diese Punkte, ohne vertrauliche Inhalte zu teilen.',
 ]);
 if(hasContractVersionHistory(text)&&!asked.includes('intake.contract-version-history'))return prompt('intake.contract-version-history',[
  'Trước hết, giữ nguyên cả hai bản và đối chiếu thời điểm gửi, mã phiên bản và thông tin chữ ký nếu có. Bạn có thể lấy nhật ký sửa đổi hoặc lịch sử gửi ký từ nền tảng đã dùng không?',
  'Bewahren Sie zunächst beide Fassungen unverändert auf und vergleichen Sie Versandzeitpunkt, Versionskennung und gegebenenfalls Signaturdaten. Können Sie das Änderungs- oder Signaturprotokoll der verwendeten Plattform abrufen?',
 ]);
 if(marriageRecordCorrection(text)&&!asked.includes('intake.marriage-record-error'))return prompt('intake.marriage-record-error',[
  'Bạn có thể ghi lại phần tên bị sai trên giấy kết hôn và đối chiếu với hộ chiếu hoặc giấy khai sinh. Nơi tiếp nhận đã cho biết có cần bản chính giấy kết hôn để kiểm tra không? Bạn chỉ cần mô tả chỗ sai, không cần gửi tên đầy đủ.',
  'Notieren Sie, welcher Teil des Namens in der Heiratsurkunde abweicht, und vergleichen Sie ihn mit dem Pass oder der Geburtsurkunde. Hat die zuständige Stelle gesagt, ob sie das Original benötigt? Sie brauchen den vollständigen Namen nicht mitzuteilen.',
 ]);
 if(maritalStatusPeriod(text)&&!asked.includes('intake.marital-status-period'))return prompt('intake.marital-status-period',[
  'Bạn hãy ghi lại từng giai đoạn cư trú và nơi cư trú tương ứng. Nơi nhận hồ sơ yêu cầu giấy xác nhận tình trạng hôn nhân bao quát từ tháng, năm nào đến tháng, năm nào? Nếu họ chưa nêu, bạn có thể hỏi yêu cầu này trước khi liên hệ nơi cấp giấy.',
  'Listen Sie die Wohnsitzzeiträume und die jeweiligen Wohnorte auf. Von welchem Monat und Jahr bis zu welchem Monat und Jahr soll der Familienstand nach Angaben der Empfangsstelle bescheinigt werden? Falls das noch offen ist, fragen Sie zunächst dort nach.',
 ]);
 if(inheritanceNameChange(text)&&!asked.includes('intake.inheritance-name-change'))return prompt('intake.inheritance-name-change',[
  'Trước tiên, bạn đối chiếu tên trên giấy tờ chứng minh quan hệ với tên trên giấy tờ hiện tại, rồi kiểm tra quyết định đổi họ có ghi cả tên cũ và tên mới không. Nơi nhận hồ sơ đã cho biết họ muốn đối chiếu loại giấy tờ nào chưa? Bạn chỉ cần nêu loại giấy tờ.',
  'Vergleichen Sie zunächst den Namen im Nachweis der familiären Beziehung mit dem aktuellen Namen und prüfen Sie, ob der Namensänderungsbescheid beide Namen nennt. Hat die Empfangsstelle angegeben, welche Unterlagen sie vergleichen möchte? Die Art des Dokuments genügt.',
 ]);
 if(travelInsuranceDates(text)&&!asked.includes('intake.travel-insurance-dates'))return prompt('intake.travel-insurance-dates',[
  'Bạn hãy đối chiếu ngày đi và ngày về mới với thời hạn bảo hiểm ghi trên hợp đồng. Chuyến đi mới còn nằm trọn trong thời hạn đó không? Nếu đã nộp hồ sơ, bạn có thể hỏi nơi đã nhận hồ sơ xem họ cần cập nhật chứng từ theo cách nào.',
  'Vergleichen Sie die neuen Reisedaten mit dem Versicherungszeitraum im Vertrag. Liegt die neue Reise vollständig in diesem Zeitraum? Wenn Sie Unterlagen bereits eingereicht haben, fragen Sie die bisherige Empfangsstelle, wie der Nachweis aktualisiert werden soll.',
 ]);
 if(willWitnessAndRepresentation(text)&&!asked.includes('intake.will-witness-task'))return prompt('intake.will-witness-task',[
  'Bạn muốn kiểm tra vai trò người làm chứng cho các bản di chúc, hay muốn biết người thân có thể thay bạn làm một thủ tục cụ thể? Nếu là thủ tục, bạn cho biết người thân cần làm việc gì.',
  'Möchten Sie die Rolle der Zeugen bei den Testamenten klären oder wissen, ob ein Angehöriger einen bestimmten Schritt für Sie übernehmen kann? Falls es um einen Verfahrensschritt geht, nennen Sie bitte die Aufgabe.',
 ]);
 if(receivingCoOwnedDocument&&!asked.includes('intake.co-owned-document'))return prompt('intake.co-owned-document',[
  'Bạn muốn dùng loại giấy tờ nào tại nơi tiếp nhận: giấy chứng nhận quyền sở hữu, văn bản thỏa thuận của các đồng sở hữu hay giấy tờ khác? Chỉ cần cho biết tên loại giấy tờ.',
  'Welche Unterlage möchten Sie bei der zuständigen Stelle verwenden: einen Eigentumsnachweis, eine Vereinbarung der Miteigentümer oder ein anderes Dokument? Die Art der Unterlage genügt.',
 ]);
 if(state.topic){
  for(const slot of state.topic.slots){
   // A checklist for a known registration location does not depend on
   // application progress or whether the reader is one of the spouses.
   if(state.topic.id==='family'&&marriageRegistration.test(text)
    &&/\b(?:ho so|giay to|giay gi|unterlagen|dokumente)\b/.test(text)
    &&!/\b(?:ly hon|scheidung|nuoi con|chia tai san|vermogen\w*)\b/.test(text)
    &&['timeline','parties'].includes(slot.key))continue;
   const key=state.scope+'.'+slot.key.split('.').at(-1),response=answers[key]||answers[slot.key]||'';
   const known=slot.key==='country'?countryState(state.countryText).known:typeof slot.known==='function'?slot.known(state.text):slot.known?.test(text);
   const answered=!slot.known&&partyFacts(response);
   if(!known&&!answered){
    if(slot.key==='property.ownership'){
     const {ownerKnown,documentKnown}=propertyFacts(state.text);
     if(ownerKnown&&!documentKnown)return prompt(state.scope+'.document',['Mảnh đất đã có sổ đỏ, sổ hồng hoặc giấy chứng nhận chưa?','Gibt es für das Grundstück bereits einen Eigentumsnachweis?']);
     if(!ownerKnown)return prompt(state.scope+'.owner',['Ai đang đứng tên mảnh đất: bạn, người thân hay một bên khác?','Auf wen ist das Grundstück eingetragen: Sie, Angehörige oder eine andere Person?']);
    }
    let pair=asked.includes(key)&&slot.retry?slot.retry:slotText(slot,['timeline','contract.kind'].includes(slot.key)?state.text:last);
    // Keep fallback questions specific when generation is unavailable.
    if(key==='family.situation'&&/\b(ly hon|scheidung)\b/.test(text))pair=['Bạn đang vướng ở thủ tục ly hôn, việc nuôi con hay chia tài sản?','Geht es Ihnen um das Scheidungsverfahren, die Betreuung der Kinder oder die Vermögensaufteilung?'];
    if(key==='family.timeline'&&/\b(ly hon|scheidung|tai san|vermogen\w*)\b/.test(text))pair=['Hai bạn mới dự định ly hôn, đã nộp đơn hay đã có quyết định của tòa?','Planen Sie die Scheidung noch, wurde der Antrag bereits eingereicht oder liegt schon eine gerichtliche Entscheidung vor?'];
    if(key==='family.parties')pair=['Bạn là một trong hai vợ chồng hay đang hỏi giúp người thân?','Sind Sie selbst einer der Ehepartner oder fragen Sie für Angehörige?'];
    const followup=prompt(key,pair);
    if(typeof slot.known==='function'&&slot.known.retracted?.(state.text))followup.retracted=true;
    return followup;
   }
  }
  return null;
 }
 if(!usableReply(last))return prompt('goal',asked.includes('goal')?['Bạn đang cần hỗ trợ chuyện gì? Bạn mô tả cụ thể điều đang vướng nhé.','Wobei benötigen Sie Hilfe? Beschreiben Sie bitte konkret, was Sie klären möchten.']:texts.goal);
 if(text.split(' ').length<3||!/[?？]/.test(state.text)&&!goalKnown.test(text)&&! /\b(hoi|giai thich|tu van|question|frage|klaren|erklaren)\b/.test(text))return prompt('goal',asked.includes('goal')?texts.situation:texts.goal);
 return nextClarification(question,asked);
}

// A repeated missing slot needs a clearer question, not the same sentence again.
export function unrepeatedClarification(initial:Clarification,previous:readonly string[],question:string):string{
 const history=previous.map(normalized),state=intakeState(question);
 const text=normalized(state.text);
 const latest=normalized(state.text.split('\n').at(-1)||'');
 const summaryRequested=/\b(?:tom tat|zusammenfassung)\b/.test(latest);
 const locale=german(question)?1:0;
 const travelPreparation=/\bnoi xu ly la (?:viet nam|duc)\b/.test(text)?childTravelPreparation(text,latest):null;
 if(travelPreparation)return travelPreparation;
 const paternityPreparation=/\bnoi xu ly la (?:viet nam|duc)\b/.test(text)?foreignPaternityRecordPreparation(text,latest):null;
 if(paternityPreparation)return paternityPreparation;
 if(/\b(?:du kien co the dung ngay|chua lay duoc them giay to)\b/.test(latest)){
  const damagedDocumentFollowup=damagedResidenceDocumentPreparation(state.text);
  if(damagedDocumentFollowup)return damagedDocumentFollowup;
 }
 if(initial.key!=='intake.residence-address-error'&&residenceAddressCorrection(text)){
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng số nhà trên giấy xác nhận và giấy tờ ghi địa chỉ đúng để chỉ ra chỗ lệch. Còn cần xác minh với cơ quan cấp số nhà có sai trong dữ liệu cư trú hay chỉ sai trên giấy đã cấp.';
  if(/\bchua lay duoc them giay to\b/.test(latest)){
   return /\bnguoi than\b/.test(text)
    ?'Hỏi nơi tiếp nhận: Người thân có thể mang giấy xác nhận cư trú đang ghi sai số nhà để đối chiếu trước không, và cần giấy gì để làm thay tôi?'
    :'Hỏi nơi đang xử lý: Tôi có thể dùng giấy xác nhận hiện có để đối chiếu số nhà trước không, và trong yêu cầu bổ sung cần giấy nào thể hiện địa chỉ đúng?';
  }
  const verify:Pair=[
   'Đối chiếu số nhà và ngày ghi nhận địa chỉ trên giấy xác nhận với giấy tờ thể hiện địa chỉ đúng. Bạn có thể tự so sánh, không cần gửi ảnh hay địa chỉ đầy đủ.',
   'Vergleichen Sie Hausnummer und Erfassungsdatum auf der Bescheinigung mit einem Beleg zur richtigen Adresse. Sie brauchen weder Bilder noch die vollständige Adresse zu senden.',
  ];
  const receiver:Pair=[
   'Hãy hỏi cơ quan đã cấp giấy xem dữ liệu cư trú cũng sai số nhà hay chỉ sai trên giấy. Dữ kiện đó giúp xác định cần đề nghị sửa dữ liệu hay xin giấy xác nhận đã chỉnh.',
   'Fragen Sie die ausstellende Stelle, ob die Hausnummer auch in den Meldedaten falsch ist. Davon hängt ab, ob die Daten berichtigt oder eine korrigierte Bescheinigung benötigt werden.',
  ];
  const summary:Pair=[
   'Bước đầu là đối chiếu số nhà trên giấy với thông tin địa chỉ đúng. Việc còn cần xác minh với cơ quan cấp là số nhà trong dữ liệu cư trú có bị sai hay không.',
   'Vergleichen Sie zuerst die Hausnummer mit der richtigen Adresse. Klären Sie mit der ausstellenden Stelle, ob auch die Meldedaten fehlerhaft sind.',
  ];
  const pending:Pair=[
   'Nếu đã có yêu cầu bổ sung, đối chiếu số nhà trên giấy đã nộp với số nhà trong yêu cầu. Hỏi nơi giữ hồ sơ họ cần bản xác nhận mới hay chỉ cần tài liệu để đối chiếu.',
   'Vergleichen Sie bei einer Nachforderung die Hausnummer im eingereichten Dokument mit der im Schreiben. Klären Sie, ob eine neue Bescheinigung oder ein Vergleichsbeleg benötigt wird.',
  ];
  return summaryRequested?summary[locale]:history.includes(normalized(receiver[locale]))?pending[locale]:history.includes(normalized(verify[locale]))?receiver[locale]:verify[locale];
 }
 if(initial.key!=='intake.driving-licence-move'&&drivingLicenceMove(text)){
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng nước cấp, hạng bằng và ngày hết hạn ghi trên giấy để đối chiếu. Còn cần xác minh nơi ở mới yêu cầu gì cho mục đích dùng bằng hoặc đổi bằng.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi tiếp nhận: Tôi có thể dùng bằng đang còn hạn để đối chiếu trước không, và nếu cần giấy xác nhận từ nơi cấp thì họ muốn xác nhận hạng bằng, ngày hết hạn hay thông tin khác?';
  const verify:Pair=[
   'Ở nước cấp bằng, kiểm tra hạng bằng và ngày hết hạn. Ở nước nơi ở mới, xác minh riêng yêu cầu sử dụng hoặc đổi bằng với cơ quan tiếp nhận hồ sơ.',
   'Prüfen Sie im Ausstellungsland Führerscheinklasse und Ablaufdatum. Klären Sie am neuen Wohnort gesondert bei der zuständigen Stelle, welche Regeln für Nutzung oder Umtausch gelten.',
  ];
  const receiver:Pair=[
   'Nếu nơi tiếp nhận yêu cầu đối chiếu, hãy hỏi họ cần xem bằng gốc hay cần xác nhận bổ sung từ cơ quan đã cấp bằng.',
   'Wenn die empfangende Stelle einen Abgleich verlangt, fragen Sie nach dem Original oder einer zusätzlichen Bestätigung der ausstellenden Behörde.',
  ];
  if(/\b(?:hai buoc|theo thu tu)\b/.test(latest))return [
   '1. Kiểm tra nước cấp, hạng và hạn dùng trên bằng gốc. Nếu nơi nhận cần xác nhận thông tin trên bằng, hỏi cơ quan đã cấp họ có thể xác nhận mục nào. 2. Nói rõ với nơi nhận bạn muốn dùng bằng để lái xe hay đổi bằng, rồi hỏi họ cần xem tài liệu nào.',
   '1. Prüfen Sie Ausstellungsland, Klasse und Gültigkeit am Original. Fragen Sie bei Bedarf die ausstellende Stelle, welche Angaben sie bestätigen kann. 2. Klären Sie mit der empfangenden Stelle, welche Nachweise sie für das Fahren oder den Umtausch benötigt.',
  ][locale];
  if(asksForCrossBorderSteps(latest))return [
   'Ở nơi cấp bằng, nếu cần đối chiếu thông tin, hỏi cơ quan cấp họ có thể xác nhận hạng và tình trạng của bằng thế nào. Ở nơi sử dụng bằng, hỏi cơ quan tiếp nhận họ cần bằng gốc hay tài liệu bổ sung cho đúng mục đích sử dụng hoặc đổi bằng.',
   'Fragen Sie bei der ausstellenden Stelle nach einer Bestätigung von Klasse und Status. Klären Sie bei der empfangenden Stelle, ob sie für die Nutzung oder den Umtausch das Original oder ergänzende Nachweise benötigt.',
  ][locale];
  const summary:Pair=[
   'Bước đầu là kiểm tra nước cấp, hạng bằng và hạn dùng. Dữ kiện cần xác minh tiếp là nơi tiếp nhận yêu cầu gì cho mục đích sử dụng hoặc đổi bằng của bạn.',
   'Prüfen Sie zuerst Ausstellungsland, Führerscheinklasse und Ablaufdatum. Klären Sie danach, welche Nachweise die zuständige Stelle für Nutzung oder Umtausch verlangt.',
  ];
  return summaryRequested?summary[locale]:history.includes(normalized(verify[locale]))?receiver[locale]:verify[locale];
 }
 if(initial.key!=='asset-division.country'&&/\bdanh muc tai san truoc khi chia\b/.test(text)&&countryState(state.countryText).known){
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Ghi vào danh mục từng tài sản đã xác định được, ai đang quản lý và giấy nào bạn đã xem. Đánh dấu tài sản do người khác quản lý để xác minh giấy tờ của tài sản đó và căn cứ chia.';
  if(/\bchua lay duoc them giay to\b/.test(latest)){
   return /\bnguoi than\b/.test(text)
    ?'Hỏi nơi tiếp nhận: Người thân có thể nộp trước danh mục có ghi tài sản do người khác quản lý không, và cần giấy gì để làm thay tôi hoặc bổ sung giấy tờ của tài sản đó?'
    :'Hỏi nơi tiếp nhận: Tôi có thể nộp danh mục hiện có trước và đánh dấu tài sản do người khác quản lý không, và họ cần đối chiếu thông tin nào về tài sản đó?';
  }
  const list:Pair=[
   'Bạn có thể lập danh mục theo từng tài sản, ghi giấy tờ sở hữu nếu có, ai đang giữ hoặc quản lý và điều gì chưa đối chiếu được.',
   'Erstellen Sie eine Liste mit Eigentumsnachweis, aktueller Verwaltung und offenen Angaben für jeden Vermögenswert.',
  ];
  const verify:Pair=[
   'Với tài sản do người khác quản lý, ghi riêng thông tin đã có và giấy tờ cần người đó xác nhận. Căn cứ chia tài sản vẫn cần làm rõ trước khi xác định thủ tục.',
   'Halten Sie bei fremdverwaltetem Vermögen vorhandene Informationen und noch benötigte Bestätigungen getrennt fest. Der Aufteilungsgrund bleibt für das Verfahren zu klären.',
  ];
  const summary:Pair=[
   'Bước đầu là lập danh mục tài sản và ghi ai đang giữ từng giấy tờ. Còn cần xác minh căn cứ chia và thông tin về tài sản do người khác quản lý.',
   'Erstellen Sie zuerst die Vermögensliste und vermerken Sie, wer die jeweiligen Unterlagen hat. Offen bleiben der Aufteilungsgrund und die Angaben zum fremdverwalteten Vermögen.',
  ];
  if(summaryRequested)return summary[locale];
  if(initial.key!=='asset-division.basis'||history.includes(normalized(initial.text)))return history.includes(normalized(list[locale]))?verify[locale]:list[locale];
 }
 if(initial.key!=='intake.marriage-record-error'&&marriageRecordCorrection(text)){
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng giấy kết hôn để chỉ ra phần tên bị đánh máy sai, rồi đối chiếu với giấy tờ đang ghi tên đúng. Còn cần hỏi nơi giữ sổ lỗi chỉ nằm trên giấy đã cấp hay cũng có trong thông tin đăng ký.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi giữ hồ sơ: Tôi có thể dùng giấy kết hôn và giấy tờ ghi tên đúng đang có để đối chiếu trước không, và nếu tên trong sổ cũng sai thì cần bổ sung giấy nào?';
  const germanCertificateForVietnam=/\bco quan duc cap\b/.test(text)&&/\b(?:dung|nop) tai viet nam\b/.test(text);
  if(germanCertificateForVietnam&&locale===0){
   if(summaryRequested)return 'Trước hết, ghi lại phần tên bị sai trên giấy kết hôn và phần tên đúng trên hộ chiếu, giấy khai sinh. Còn cần xác minh ở Đức liệu lỗi nằm trên giấy hay cả trong sổ gốc, và ở Việt Nam nơi nhận cần đối chiếu tài liệu nào. Mình chưa tìm thấy nguồn đã duyệt xác nhận các yêu cầu cụ thể này.';
   if(/\b(?:hai buoc|theo thu tu)\b/.test(latest))return '1. Hỏi cơ quan đã cấp giấy ở Đức cách kiểm tra mục họ tên trong sổ gốc, dựa trên chỗ bị sai đã ghi lại. 2. Hỏi nơi nhận tại Việt Nam họ cần xem giấy kết hôn đã sửa, giấy tờ thể hiện tên đúng hay cả hai trước khi nộp.';
   if(asksForCrossBorderSteps(latest))return 'Ở Đức, hỏi cơ quan đã cấp giấy cách kiểm tra tên trên sổ gốc và xử lý nếu tên bị ghi sai. Ở Việt Nam, hỏi đúng nơi nhận tài liệu họ cần xem giấy nào và cần bản chính, bản sao hay bản dịch để đối chiếu.';
  }
  const compare:Pair=[
   'Bạn có thể tự đối chiếu phần họ tên trên giấy kết hôn với hộ chiếu và giấy khai sinh. Ghi lại ký tự hoặc phần tên sai, cùng cơ quan cấp giấy kết hôn. Bạn không cần gửi ảnh hay tên đầy đủ.',
   'Vergleichen Sie den Namen auf der Heiratsurkunde mit dem Reisepass und der Geburtsurkunde. Notieren Sie die abweichende Stelle und die ausstellende Behörde, ohne Bilder oder vollständige Namen zu senden.',
  ];
  const verify:Pair=[
   'Hỏi nơi giữ sổ hoặc nơi tiếp nhận xem họ cần đối chiếu bản chính giấy kết hôn hay giấy tờ xác nhận tên đúng. Nếu đã nộp, giữ lại biên nhận và nội dung yêu cầu bổ sung.',
   'Klären Sie bei der zuständigen Stelle, ob sie die Originalurkunde oder einen Nachweis des richtigen Namens benötigt. Falls bereits eingereicht, bewahren Sie Eingangsbestätigung und Nachforderung auf.',
  ];
  const summary:Pair=[
   'Bước đầu là đối chiếu chỗ sai trên giấy kết hôn với hộ chiếu và giấy khai sinh. Còn cần xác minh với nơi tiếp nhận họ yêu cầu bản giấy nào để kiểm tra chỗ sai.',
   'Vergleichen Sie zuerst die fehlerhafte Stelle mit Reisepass und Geburtsurkunde. Klären Sie dann, welches Dokument die zuständige Stelle für die Prüfung benötigt.',
  ];
  if(history.includes(normalized(summary[locale])))return [
   'Khi hỏi nơi giữ sổ, nêu năm đăng ký, loại giấy đang có và mục họ tên cần đối chiếu. Hỏi họ cần bản chính, bản sao hay thêm giấy tờ thể hiện tên đúng. Chưa có nguồn đã duyệt xác nhận hồ sơ cụ thể cho trường hợp này.',
   'Nennen Sie der registerführenden Stelle das Jahr der Eheschließung, das vorhandene Dokument und das abweichende Namensfeld. Fragen Sie nach Original, Kopie oder einem Beleg zum richtigen Namen. Eine geprüfte Quelle zu den konkreten Unterlagen liegt nicht vor.',
  ][locale];
  return summaryRequested||history.includes(normalized(verify[locale]))?summary[locale]:history.includes(normalized(compare[locale]))?verify[locale]:compare[locale];
 }
 if(initial.key!=='intake.rent-management-fees'&&rentAndManagementFees(text)){
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng tên khoản, kỳ thu, số tiền và đơn vị lập từng bảng để so với hợp đồng thuê. Còn cần xác minh mục nào đã gộp trong tiền thuê và mục nào được yêu cầu thanh toán riêng.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi đang đối chiếu: Hai bảng đang tính khoản nào cho cùng kỳ, khoản đó đã nằm trong tiền thuê ghi trên hợp đồng chưa, và cần giấy nào để xác nhận nếu cả hai đơn vị cùng ghi một khoản?';
  const compare:Pair=[
   'Ghi riêng từng khoản, kỳ thu và đơn vị lập bảng. Nếu hai bảng ghi cùng một khoản cho cùng kỳ, hỏi từng bên khoản đó dựa trên mục nào trong hợp đồng hoặc thông báo thu.',
   'Notieren Sie jede Position, den Zeitraum und den Aussteller getrennt. Erscheint dieselbe Position für denselben Zeitraum zweimal, fragen Sie nach der jeweiligen Vertrags- oder Abrechnungsgrundlage.',
  ];
  const verify:Pair=/\b(?:da nop|da gui ho so|ho so dang xu ly|ho so cu)\b/.test(text)?[
   'Nếu hồ sơ cũ vẫn đang xử lý, giữ mốc nộp và hỏi nơi đã nhận họ cần bảng phí nào để đối chiếu. Giữ cả hai bảng nếu chưa xác định được khoản nào trùng.',
   'Läuft das frühere Verfahren noch, halten Sie das Einreichungsdatum fest und klären Sie, welche Abrechnung die bisherige Stelle benötigt. Bewahren Sie beide auf, solange die Überschneidung ungeklärt ist.',
  ]:[
   'Nếu chỉ còn bản chụp, kiểm tra cả hai bảng có đọc rõ tên khoản thu, kỳ thu và đơn vị lập không. Ghi lại mục chưa rõ để hỏi đơn vị đã lập bảng và giữ cả hai bản để đối chiếu.',
   'Falls nur Fotos vorliegen, prüfen Sie, ob Positionen, Abrechnungszeiträume und Aussteller auf beiden Abrechnungen lesbar sind. Notieren Sie offene Punkte für Rückfragen und bewahren Sie beide Fassungen zum Vergleich auf.',
  ];
  const summary:Pair=[
   'Bước đầu là đối chiếu hai bảng phí với hợp đồng thuê theo tên khoản và kỳ thu. Còn cần xác minh phí quản lý đã bao gồm trong tiền thuê chưa và vì sao hai đơn vị cùng lập bảng.',
   'Vergleichen Sie zuerst beide Abrechnungen nach Position und Zeitraum mit dem Mietvertrag. Zu klären bleibt, ob die Verwaltungskosten in der Miete enthalten sind und warum zwei Stellen abrechnen.',
  ];
  return summaryRequested||history.includes(normalized(verify[locale]))?summary[locale]:history.includes(normalized(compare[locale]))?verify[locale]:compare[locale];
 }
 if(initial.key!=='intake.insurance-contribution-gap'&&insuranceContributionGap(text)){
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng mốc kết thúc ở đơn vị cũ và mốc bắt đầu ở đơn vị mới để khoanh khoảng cần kiểm tra. Còn cần đối chiếu bản ghi quá trình đóng để biết tháng nào thực sự thiếu và đơn vị nào có chứng từ cho tháng đó.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi tiếp nhận: Tôi có thể đối chiếu trước thời gian chuyển giữa hai đơn vị bằng bản ghi đang có không, và nếu còn thiếu tháng nào thì cần xác nhận từ đơn vị nào?';
  const compare:Pair=[
   'Bạn có thể ghi lại tháng bắt đầu, tháng kết thúc và đơn vị liên quan cho từng giai đoạn. Đối chiếu các mốc đó với bản ghi quá trình đóng để xác định tháng còn thiếu.',
   'Notieren Sie Beginn, Ende und zuständige Stelle für jeden Zeitraum. Vergleichen Sie diese Daten mit dem Beitragsverlauf, um die fehlenden Monate zu bestimmen.',
  ];
  const verify:Pair=[
   'Với tháng còn thiếu, hãy kiểm tra chứng từ nào thể hiện đơn vị đã ghi nhận khoản đóng. Nếu chứng từ và bản ghi khác nhau, hỏi đơn vị liên quan về đúng tháng đó.',
   'Prüfen Sie für fehlende Monate, welcher Beleg die Beitragsmeldung zeigt. Weichen Beleg und Beitragsverlauf ab, fragen Sie bei der zuständigen Stelle nach dem konkreten Monat.',
  ];
  const summary:Pair=[
   'Bước đầu là so tháng cuối ở đơn vị cũ với tháng đầu ở đơn vị mới. Còn cần xác minh tháng nào chưa được ghi nhận và nơi nào có chứng từ cho tháng đó.',
   'Vergleichen Sie zuerst den letzten Monat beim früheren Arbeitgeber mit dem ersten beim neuen. Zu klären bleibt, welche Monate fehlen und wo es Belege dafür gibt.',
  ];
  return summaryRequested||history.includes(normalized(verify[locale]))?summary[locale]:history.includes(normalized(compare[locale]))?verify[locale]:compare[locale];
 }
 if(initial.key!=='intake.multiple-wage-statements'&&multipleWageStatements(text)){
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Đối chiếu kỳ trả tiền và khoản tiền công trên chứng từ của từng tổ chức. Ghi riêng khoản thuế đã khấu trừ nếu chứng từ có thể hiện. Còn cần xác minh nơi nhận muốn đối chiếu chứng từ nào của mỗi bên và cần hình thức bản nào.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi xử lý: Với tiền công cùng kỳ từ hai tổ chức, tôi có thể dùng chứng từ hiện có để đối chiếu trước không, và bên chưa có chứng từ cần xác nhận những mục nào?';
  const comparison:Pair=[
   'Ghi riêng khoản mỗi nơi trả và số thuế mỗi nơi đã khấu trừ. Nếu một nơi chưa cấp chứng từ, hãy xác minh giấy xác nhận họ có thể cung cấp cho cùng kỳ.',
   'Erfassen Sie die Zahlungen und Steuerabzüge beider Stellen getrennt. Fehlt ein Beleg, klären Sie, welche Bescheinigung die Zahlstelle für denselben Zeitraum ausstellen kann.',
  ];
  const summary:Pair=[
   'Bước đầu là đối chiếu số tiền và kỳ trên chứng từ của từng nơi. Cần xem còn thiếu chứng từ của bên nào và khoản khấu trừ đã được thể hiện ở đâu.',
   'Vergleichen Sie zuerst Betrag und Zeitraum der Belege. Prüfen Sie, welcher Nachweis fehlt und wo der Steuerabzug ausgewiesen ist.',
  ];
  const discrepancy:Pair=[
   'Đánh dấu khoản đã khấu trừ và khoản chưa rõ trên từng chứng từ. Nếu kỳ hoặc số tiền không khớp, hỏi đúng nơi chi trả về chênh lệch trước khi dùng chứng từ.',
   'Markieren Sie auf jedem Beleg den einbehaltenen und den ungeklärten Betrag. Weichen Zeitraum oder Betrag ab, klären Sie die Differenz mit der jeweiligen Zahlstelle.',
  ];
  return summaryRequested||history.includes(normalized(discrepancy[locale]))?summary[locale]:history.includes(normalized(comparison[locale]))?discrepancy[locale]:comparison[locale];
 }
 if(initial.key!=='intake.refund-office-after-move'&&refundOfficeAfterMove(text)){
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng kỳ thuế, mốc đổi địa chỉ và ngày nộp trên biên nhận nếu đã nộp. Còn cần xác minh hồ sơ có được chuyển hay chưa, hoặc đơn vị nào nhận hồ sơ mới nếu bạn chưa nộp.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Nếu đã nộp, hỏi đơn vị ghi trên biên nhận họ còn giữ hồ sơ hoàn thuế sau khi bạn đổi địa chỉ không và có thể bổ sung qua kênh nào. Nếu chưa nộp, hỏi nơi dự kiến tiếp nhận họ cần mốc cư trú nào để xác định nơi nộp.';
  const receipt:Pair=[
   'Nếu đã nộp hồ sơ, dùng thông tin trên biên nhận để hỏi cơ quan đã tiếp nhận xem hồ sơ còn ở đó hay đã được chuyển. Bạn không cần gửi mã hồ sơ trong cuộc trò chuyện này.',
   'Wenn der Antrag bereits eingereicht wurde, klären Sie anhand der Eingangsbestätigung, ob die bisherige Stelle ihn noch bearbeitet oder weitergeleitet hat. Geben Sie hier kein Aktenzeichen an.',
  ];
  const newFiling:Pair=[
   'Nếu chưa nộp, đối chiếu kỳ thuế và nơi cư trú cũ, mới trên hướng dẫn của cơ quan thuế. Nếu hồ sơ đang xử lý, giữ lại mốc nộp và xác nhận của nơi đã nhận.',
   'Wenn noch kein Antrag vorliegt, vergleichen Sie Steuerzeitraum und früheren sowie neuen Wohnsitz mit den Hinweisen der Steuerbehörde. Bei laufender Bearbeitung bewahren Sie Eingangsdatum und Bestätigung auf.',
  ];
  const summary:Pair=[
   'Bước đầu là xác định kỳ thuế và hồ sơ đã nộp hay chưa. Dữ kiện còn thiếu là cơ quan nào đang giữ hồ sơ hoặc nơi nào xác nhận tiếp nhận hồ sơ mới sau khi đổi nơi cư trú.',
   'Klären Sie zuerst den Steuerzeitraum und ob der Antrag bereits eingereicht ist. Offen ist, welche Stelle ihn derzeit bearbeitet oder nach dem Umzug einen neuen Antrag annimmt.',
  ];
  if(history.includes(normalized(summary[locale])))return [
   'Nếu đã nộp, kiểm tra tên cơ quan trên biên nhận và có thông báo chuyển hồ sơ hay chưa. Nếu chưa nộp, hỏi nơi tiếp nhận dự kiến, nêu kỳ thuế và thời điểm đổi nơi cư trú. Chưa có nguồn đã duyệt xác nhận cơ quan cụ thể cho hồ sơ này.',
   'Falls der Antrag schon eingereicht ist, prüfen Sie die Stelle auf der Eingangsbestätigung und ob eine Weiterleitung mitgeteilt wurde. Andernfalls fragen Sie bei der vorgesehenen Stelle unter Angabe des Steuerzeitraums und des Umzugsdatums nach. Eine geprüfte Quelle zur konkreten Zuständigkeit liegt nicht vor.',
  ][locale];
  return summaryRequested||history.includes(normalized(newFiling[locale]))?summary[locale]:history.includes(normalized(receipt[locale]))?newFiling[locale]:receipt[locale];
 }
 if(initial.key!=='intake.married-surname-change'&&marriedSurnameChange(text)){
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng họ ghi trên hộ chiếu và giấy kết hôn để đối chiếu cách ghi tên. Còn cần xác minh giấy nào nối được họ cũ với họ mới và nơi tiếp nhận cần dùng họ mới cho thủ tục nào.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi tiếp nhận: Tôi có thể dùng hộ chiếu hiện tại cùng giấy kết hôn để đối chiếu trước không, và nếu chưa đủ để nối họ cũ với họ mới thì cần bổ sung giấy nào?';
  const next:Pair=[
   'Nếu hộ chiếu vẫn ghi họ cũ, hãy hỏi nơi nhận họ cần giấy tờ nào nối họ cũ với họ mới. Chỉ mô tả loại giấy và nơi cấp, không cần gửi họ tên đầy đủ.',
   'Steht im Reisepass noch der frühere Name, fragen Sie nach dem Nachweis, der beide Namen verbindet. Nennen Sie nur Dokumentart und Ausstellungsstelle, nicht den vollständigen Namen.',
  ];
  const summary:Pair=[
   'Bước đầu là đối chiếu họ trên giấy kết hôn và hộ chiếu. Dữ kiện còn thiếu là nơi nhận cần chứng minh họ mới để làm việc gì và chấp nhận giấy nào.',
   'Vergleichen Sie zunächst die Namen in Heiratsurkunde und Reisepass. Zu klären ist, wofür und mit welchem Dokument der neue Name nachgewiesen werden soll.',
  ];
  const evidence:Pair=[
   'Ghi riêng giấy nào còn họ cũ và giấy nào đã có họ mới. Nếu giấy kết hôn không ghi họ mới, hỏi nơi nhận xem họ chấp nhận loại giấy xác nhận nào.',
   'Listen Sie auf, welche Dokumente den früheren und welche den neuen Namen zeigen. Fehlt der neue Name in der Heiratsurkunde, klären Sie, welchen Nachweis die Stelle akzeptiert.',
  ];
  const pending:Pair=[
   'Nếu hồ sơ đã nộp, hỏi nơi đang giữ hồ sơ họ có cần bổ sung giấy xác nhận đổi họ hay chỉ cần đối chiếu hai giấy tờ đã nộp.',
   'Falls die Unterlagen eingereicht sind, fragen Sie, ob ein zusätzlicher Namensnachweis nötig ist oder die vorhandenen Dokumente abgeglichen werden können.',
  ];
  return summaryRequested?summary[locale]:history.includes(normalized(evidence[locale]))?pending[locale]:history.includes(normalized(next[locale]))?evidence[locale]:next[locale];
 }
 if(initial.key!=='intake.foreign-marriage-recording'&&foreignMarriageRecording(text)){
  if(/\bchua chuyen ho so\b/.test(latest))return 'Hỏi trước đơn vị đã xác nhận vẫn đang giữ hồ sơ. Dùng ngày nộp ban đầu để họ tra và hỏi bản dịch giấy kết hôn đã có trong hồ sơ chưa hoặc cần bổ sung theo cách nào.';
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng giấy kết hôn, bản dịch hiện có và ngày nộp ban đầu để đối chiếu với hồ sơ. Còn cần xác minh nơi giữ hồ sơ muốn xem bản gốc, bản sao hay cần bản dịch theo hình thức khác.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi đang giữ hồ sơ: Tôi có thể dùng giấy kết hôn và bản dịch hiện có để đối chiếu trước không, và nếu cần bổ sung thì thiếu mục nào trong hồ sơ đã nộp?';
  const next:Pair=[
   'Bản dịch đã có thì kiểm tra thông tin khớp với giấy kết hôn. Hãy xác minh với nơi ghi nhận họ cần bản chính hay bản sao và yêu cầu gì đối với bản dịch.',
   'Vergleichen Sie die fertige Übersetzung mit der Heiratsurkunde. Fragen Sie die zuständige Stelle, ob sie Original oder Kopie benötigt und welche Anforderungen an die Übersetzung gelten.',
  ];
  const summary:Pair=[
   'Bước đầu là đối chiếu giấy kết hôn và bản dịch. Dữ kiện còn cần xác minh là nơi ghi nhận yêu cầu phiên bản giấy tờ và hình thức bản dịch nào.',
   'Vergleichen Sie zuerst Heiratsurkunde und Übersetzung. Zu klären ist, welche Urkundenversion und Übersetzungsform die zuständige Stelle verlangt.',
  ];
  const evidence:Pair=[
   'Nếu đã nộp hồ sơ, đối chiếu yêu cầu bổ sung với giấy đã gửi. Hỏi nơi giữ hồ sơ họ cần xem giấy kết hôn, bản dịch hay xác nhận bổ sung.',
   'Falls der Antrag bereits eingereicht wurde, vergleichen Sie die Nachforderung mit den eingereichten Dokumenten. Fragen Sie die zuständige Stelle, welche Urkunde, Übersetzung oder Bestätigung noch benötigt wird.',
  ];
  const pending:Pair=[
   'Giữ ngày nộp và nội dung phản hồi của nơi đang xử lý. Nếu người thân thực hiện thay, hỏi nơi đó cách xác nhận người nộp thay và họ có cần người đó mang bản chính để đối chiếu không.',
   'Halten Sie Einreichungsdatum und Rückmeldung fest. Handelt ein Angehöriger für Sie, klären Sie, wie die Vertretung nachgewiesen wird und ob das Original vorgelegt werden muss.',
  ];
  return summaryRequested?summary[locale]:history.includes(normalized(evidence[locale]))?pending[locale]:history.includes(normalized(next[locale]))?evidence[locale]:next[locale];
 }
 if(initial.key!=='intake.utility-account-change'&&utilityAccountChange(text)){
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng ngày bàn giao, chỉ số công tơ và kỳ hóa đơn để đối chiếu phần sử dụng trước và sau khi người đứng tên chuyển đi. Còn cần xác minh nhà cung cấp đang ghi tài khoản của ai và có thể đổi tên trực tiếp không.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nhà cung cấp: Tôi có thể dùng hóa đơn và chỉ số tại ngày bàn giao để đối chiếu trước không, và nếu người đứng tên cũ đã chuyển đi thì ai cần xác nhận việc đổi người đứng tên?';
  const provider:Pair=[
   'Hãy hỏi đơn vị cung cấp có thể đổi người đứng tên trực tiếp hay cần chốt hợp đồng cũ và mở hợp đồng mới. Giữ lại chỉ số công tơ và mốc bàn giao để đối chiếu hóa đơn.',
   'Fragen Sie den Anbieter, ob ein direkter Vertragswechsel möglich ist oder ein Neuvertrag nötig wird. Bewahren Sie Zählerstand und Übergabedatum für die Abrechnung auf.',
  ];
  const summary:Pair=[
   'Bước đầu là xác định đơn vị cung cấp, tình trạng hợp đồng cũ và chỉ số công tơ khi bàn giao. Dữ kiện cần xác minh là đơn vị đó yêu cầu thủ tục và giấy tờ gì để đổi người đứng tên.',
   'Klären Sie zunächst Anbieter, Vertragsstatus und Zählerstand bei Übergabe. Prüfen Sie anschließend, welche Unterlagen der Anbieter für den Wechsel verlangt.',
  ];
  const handover:Pair=[
   'Nếu người đứng tên cũ đã chuyển đi, hãy hỏi đơn vị cung cấp họ cần bằng chứng bàn giao hay cần người đó xác nhận. Đối chiếu kỳ hóa đơn cuối với ngày bàn giao.',
   'Wenn die bisherige Vertragspartei ausgezogen ist, klären Sie, ob der Anbieter einen Übergabenachweis oder ihre Bestätigung benötigt. Vergleichen Sie die letzte Abrechnung mit dem Übergabedatum.',
  ];
  const pending:Pair=[
   'Nếu chưa rõ người cũ đã chốt hợp đồng chưa, xác minh ngày chấm dứt với nhà cung cấp và hỏi họ tính phần sử dụng sau ngày bàn giao cho tài khoản nào.',
   'Ist die Beendigung unklar, klären Sie Datum und Zuordnung des Verbrauchs nach der Übergabe mit dem Anbieter.',
  ];
  return summaryRequested?summary[locale]:history.includes(normalized(handover[locale]))?pending[locale]:history.includes(normalized(provider[locale]))?handover[locale]:provider[locale];
 }
 if(initial.key!=='intake.post-contract-confidentiality'&&postContractConfidentiality(text)){
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng đường dẫn công khai và ngày đăng để đối chiếu với ngày hợp đồng kết thúc. Còn cần đọc điều khoản về thời hạn bảo mật và xác minh ngoại lệ có đề cập đúng phần thông tin đã đăng hay không.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi đang xem xét: Có thể dùng đường dẫn và ngày công khai để đối chiếu trước không, và họ cần xem mục nào về thời hạn hoặc ngoại lệ trong điều khoản bảo mật? Chỉ gửi phần cần đối chiếu qua kênh được phép.';
  const evidence:Pair=[
   'Ghi lại nơi và thời điểm thông tin được công khai, rồi đối chiếu với ngày hợp đồng kết thúc. Khi kiểm tra điều khoản, chỉ chia sẻ phần mô tả ngoại lệ và thời hạn nếu có.',
   'Halten Sie Ort und Zeitpunkt der Veröffentlichung fest und vergleichen Sie diese mit dem Vertragsende. Geben Sie zur Prüfung nur die Beschreibung von Ausnahmen und Fristen weiter.',
  ];
  const summary:Pair=[
   'Bước đầu là đối chiếu thời điểm công khai với ngày kết thúc hợp đồng. Còn cần kiểm tra câu chữ về thời hạn bảo mật và ngoại lệ cho thông tin đã công khai.',
   'Vergleichen Sie zunächst Veröffentlichungszeitpunkt und Vertragsende. Zu prüfen bleiben die Geheimhaltungsfrist und die Ausnahme für öffentlich bekannte Informationen.',
  ];
  const scope:Pair=[
   'Đối chiếu phạm vi thông tin mà điều khoản nêu với phần thực sự đã công khai. Nếu chỉ một phần được công khai, ghi riêng hai phần để kiểm tra ngoại lệ cho từng phần.',
   'Vergleichen Sie den Anwendungsbereich der Klausel mit den tatsächlich veröffentlichten Informationen. Wenn nur ein Teil öffentlich ist, halten Sie beide Teile für die Prüfung der Ausnahme getrennt fest.',
  ];
  const pending:Pair=[
   'Nếu hai bên hiểu khác nhau về phần đã công khai, ghi lại phần đang cần xác minh và nguồn công khai tương ứng. Dùng mô tả chung để trao đổi, không gửi nội dung cần giữ kín.',
   'Wenn die Parteien den veröffentlichten Teil unterschiedlich verstehen, notieren Sie die offene Frage und die entsprechende öffentliche Quelle, ohne vertrauliche Inhalte zu teilen.',
  ];
  return summaryRequested?summary[locale]:history.includes(normalized(scope[locale]))?pending[locale]:history.includes(normalized(evidence[locale]))?scope[locale]:evidence[locale];
 }
 if(initial.key!=='intake.contract-version-history'&&hasContractVersionHistory(normalized(state.text))){
  const language=german(question)?1:0;
  const nextStep:Pair=[
   'Nếu chưa lấy được nhật ký của nền tảng, hãy tìm email hoặc thông báo gửi ký để đối chiếu thời điểm gửi từng bản. Bên quản lý nền tảng hay bên gửi hợp đồng có thể cung cấp nhật ký này không?',
   'Falls das Plattformprotokoll fehlt, vergleichen Sie die Versandzeitpunkte anhand der E-Mails oder Signaturbenachrichtigungen. Kann der Plattformbetreiber oder der Absender das Protokoll bereitstellen?',
  ];
  const summary:Pair=[
   'Bước đầu là giữ nguyên hai bản và đối chiếu dấu thời gian. Dữ kiện cần xác minh là nhật ký sửa đổi hoặc lịch sử gửi ký. Nếu chưa có, hãy hỏi bên quản lý nền tảng và nơi tiếp nhận xem họ cần đối chiếu tài liệu nào.',
   'Bewahren Sie beide Fassungen auf und vergleichen Sie zuerst die Zeitstempel. Zu prüfen sind das Änderungsprotokoll oder der Signaturverlauf. Fragen Sie bei Bedarf die Plattform und die empfangende Stelle nach den erforderlichen Unterlagen.',
  ];
  if(/\b(?:tom tat|zusammenfassung)\b/.test(normalized(state.text.split('\n').at(-1)||'')))return summary[language];
  const receiverStep:Pair=[
   'Nếu hồ sơ đã được nộp, hãy hỏi nơi đang giữ hồ sơ xem họ cần đối chiếu hai bản hợp đồng hay cần thêm xác nhận của nền tảng. Giữ lại phản hồi cùng mốc nộp hồ sơ.',
   'Wenn die Unterlagen bereits eingereicht wurden, fragen Sie die zuständige Stelle, ob beide Vertragsfassungen ausreichen oder eine Bestätigung der Plattform nötig ist. Bewahren Sie die Antwort mit dem Einreichungsdatum auf.',
  ];
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Giữ nguyên hai bản và đối chiếu tên tệp, ngày gửi và điều khoản khác nhau. Còn cần xác minh bản nào được gửi ký và bản nào đã được nơi tiếp nhận ghi nhận.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi nơi tiếp nhận: Tôi có thể dùng hai bản đang có cùng email gửi ký để đối chiếu trước không, và cần bổ sung mục nào từ nhật ký nền tảng?';
  const pending:Pair=[
   'Nếu nơi giữ hồ sơ chưa xác nhận sẽ dùng bản nào, ghi lại ngày gửi từng bản và ngày họ nhận. Hỏi họ cần bản nào để đối chiếu với nhật ký gửi ký.',
   'Hat die zuständige Stelle noch keine Fassung bestätigt, halten Sie Versand- und Eingangsdatum beider Fassungen fest. Fragen Sie, welche Fassung sie mit dem Signaturprotokoll abgleichen möchte.',
  ];
  return isRepeatedClarification(receiverStep[language],previous)?pending[language]:isRepeatedClarification(nextStep[language],previous)?receiverStep[language]:nextStep[language];
 }

 const suffix=initial.key.split('.').at(-1),slot=state.topic?.slots.find(slot=>slot.key.split('.').at(-1)===suffix);
 const cancellation=suffix==='timeline'&&cancellingContract.test(normalized(state.text));
 const workplaceEmail=suffix==='workplace'&&/\b(?:email|thu dien tu)\b/.test(normalized(state.text))
  &&/\b(?:kiem tra|xac minh|buoc dau tien|buoc tiep theo)\b/.test(normalized(state.text.split('\n').at(-1)||''));
 const workplaceSteps:Pair=[
   'Trước tiên, bạn kiểm tra email có ghi địa điểm làm việc mới và ngày bắt đầu hay không, rồi đối chiếu với mục địa điểm làm việc trong hợp đồng. Nếu email không ghi rõ, bạn có thể hỏi lại bên gửi để xác nhận bằng văn bản. Email có nêu quốc gia nơi bạn sẽ làm việc không?',
   'Prüfen Sie zuerst, ob die E-Mail den neuen Arbeitsort und das Startdatum nennt, und vergleichen Sie die Angaben mit dem Arbeitsort im Vertrag. Bei Unklarheiten können Sie den Absender um schriftliche Bestätigung bitten. Nennt die E-Mail das Land des neuen Arbeitsorts?',
 ];
 const workplaceSummary:Pair=[
  'Dữ kiện còn thiếu là quốc gia và địa chỉ nơi làm việc mới. Nếu email không ghi địa chỉ, bước tiếp theo là xin bên gửi xác nhận địa điểm và ngày có hiệu lực bằng văn bản. Khi có thông tin đó mới xác định được cần tra nguồn ở đâu.',
  'Es fehlen das Land und die Adresse des neuen Arbeitsorts. Falls die E-Mail keine Adresse enthält, bitten Sie den Absender um schriftliche Bestätigung des Arbeitsorts und des Datums. Dann lässt sich die passende Quelle bestimmen.',
 ];
 const contractDocument=initial.key==='contract.kind'&&/\b(?:lich su sua doi hop dong|(?:ban sao|ban chup)\b[^.!?]*\bhop dong)\b/.test(normalized(state.text));
 const variants:Pair[]=contractDocument?[
  ['Bạn cho biết hợp đồng này thuộc nhóm lao động, thuê nhà, mua bán hay dịch vụ được không?','Geht es um einen Arbeits-, Miet-, Kauf- oder Dienstleistungsvertrag?'],
  ['Hợp đồng này dùng cho việc gì? Nếu chưa rõ tên loại hợp đồng, bạn có thể mô tả mục đích ký.','Wofür wurde der Vertrag geschlossen? Falls die Vertragsart unklar ist, beschreiben Sie den Zweck.'],
 ]:cancellation?[
  ['Bên cung cấp đã nhận được yêu cầu hủy hợp đồng của bạn chưa?','Hat der Anbieter Ihren Widerruf oder Ihre Kündigung schon erhalten?'],
  ['Bạn mới cân nhắc hủy hay đã báo cho bên cung cấp qua email, tin nhắn hoặc cách khác?','Erwägen Sie den Widerruf noch oder haben Sie ihn dem Anbieter schon mitgeteilt?'],
 ]:suffix==='country'?[
  ['Bạn cho biết quốc gia nơi sự việc xảy ra nhé?','In welchem Land findet die Angelegenheit statt?'],
  ['Sự việc diễn ra ở Việt Nam, Đức hay một nước khác?','Geht es um Vietnam, Deutschland oder ein anderes Land?'],
 ]:suffix==='workplace'?[
  ['Thông báo ghi nơi làm việc mới ở Việt Nam, Đức hay nước khác?','Nennt die Mitteilung Vietnam, Deutschland oder ein anderes Land als neuen Arbeitsort?'],
  ['Bạn dự kiến sẽ làm việc tại nước nào sau khi đổi địa điểm?','In welchem Land sollen Sie nach dem Wechsel arbeiten?'],
 ]:suffix==='owner'?[
  ['Người đứng tên là bạn, người thân hay một bên khác?','Sind Sie selbst, Angehörige oder eine andere Person eingetragen?'],
  ['Bạn biết ai đang đứng tên không? Nếu chưa rõ, cứ nói mình chưa biết nhé.','Wissen Sie, wer eingetragen ist? Falls nicht, sagen Sie einfach, dass Sie es noch nicht wissen.'],
 ]:suffix==='document'?[
  ['Đất đã được cấp giấy chứng nhận, chưa có hay bạn chưa rõ?','Gibt es bereits einen Nachweis, noch keinen, oder wissen Sie es noch nicht?'],
  ['Bạn đã thấy sổ đỏ hoặc giấy chứng nhận của mảnh đất chưa?','Haben Sie den Eigentumsnachweis für das Grundstück schon gesehen?'],
 ]:suffix==='timeline'?[
  ['Bạn đã bắt đầu thực hiện việc này chưa?','Haben Sie mit diesem Vorhaben schon begonnen?'],
  ['Việc này vẫn là dự định hay đã có bước nào được thực hiện?','Ist das noch geplant oder wurden bereits Schritte unternommen?'],
 ]:suffix==='kind'&&state.topic?.id==='exam'?[
  ['Bạn có thể cho biết tên kỳ thi hoặc lĩnh vực được kiểm tra không?','Wie heißt die Prüfung oder welches Fach wird geprüft?'],
 ]:[texts[suffix as DetailKind]||texts.situation,texts.goal];
 const language=german(question)?1:0;
 if(initial.key!=='intake.workplace-change-email'&&suffix!=='workplace'&&workplaceChangeByEmail(text)){
  if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng địa điểm và ngày áp dụng ghi trong email để đối chiếu mục nơi làm việc trong hợp đồng nếu còn đọc được. Còn cần xác minh thời hạn áp dụng và có văn bản cập nhật kèm theo hay không.';
  if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi bên gửi email: Địa điểm mới áp dụng từ ngày nào, trong bao lâu, và tôi có thể xin bản điều khoản hoặc thông báo chính thức về thay đổi này ở đâu?';
  const confirm:Pair=[
   'Nếu email thiếu địa chỉ hoặc ngày áp dụng, hãy hỏi bên gửi xác nhận bằng văn bản. Nếu đã có yêu cầu bổ sung hồ sơ, đối chiếu yêu cầu đó với email và phần hợp đồng về nơi làm việc.',
   'Fehlt die Adresse oder das Datum, bitten Sie den Absender um schriftliche Bestätigung. Gibt es eine Nachforderung, gleichen Sie diese mit der E-Mail und der Vertragsklausel zum Arbeitsort ab.',
  ];
  const followup:Pair=[
   'Ghi lại ngày nhận email và ngày bắt đầu ghi trong thông báo. Nếu hai mốc khác nhau hoặc chưa ghi ngày bắt đầu, hãy hỏi bên gửi ngày nào được dùng để chuyển địa điểm.',
   'Halten Sie den Eingang der E-Mail und den angekündigten Beginn fest. Sind die Daten unterschiedlich oder fehlt der Beginn, fragen Sie nach dem maßgeblichen Umzugstermin.',
  ];
  return summaryRequested?workplaceSummary[language]:history.includes(normalized(confirm[language]))?followup[language]:history.includes(normalized(workplaceSteps[language]))?confirm[language]:workplaceSteps[language];
 }
 const workplaceGuidance=workplaceEmail?[workplaceSteps[language],workplaceSummary[language]].find(value=>!isRepeatedClarification(value,previous)):undefined;
 const candidates=[...(workplaceGuidance?[workplaceGuidance]:[]),initial.text,...(slot&&!cancellation&&!contractDocument?[slot.text,...(slot.retry?[slot.retry]:[])].map(pair=>pair[german(question)?1:0]):[]),...variants.map(pair=>pair[german(question)?1:0])];
 const unused=candidates.find(value=>!history.includes(normalized(value)));
 if(unused)return unused;
 return candidates.reduce((oldest,value)=>history.indexOf(normalized(value))>history.indexOf(normalized(oldest))?value:oldest,initial.text);
}

export function rentalRepairPreparation(question:string):string|null{
 const state=intakeState(question.replace(/\nCâu hỏi tiếp: /g,'\n'));
 const text=normalized(state.text);
 if(!/\b(?:bao hong|hong thiet bi)\b/.test(text)||!/\bnha thue\b/.test(text)
  ||!/\b(?:chuan bi|kiem tra|doi chieu|xac minh|buoc dau tien)\b/.test(text)
  ||/\b(?:tranh chap|khieu nai|boi thuong|ai phai tra|tu choi sua)\b/.test(text))return null;
 const latest=normalized(state.text.split('\n').at(-1)||'');
 if(/\bdu kien co the dung ngay\b/.test(latest))return 'Dùng ngày bảo trì, thời điểm phát hiện hỏng và dấu hiệu bạn đã thấy để mô tả sự cố. Còn cần xác minh thiết bị có hoạt động sau bảo trì hay không và ai nhận báo hỏng theo hợp đồng.';
 if(/\bchua lay duoc them giay to\b/.test(latest))return 'Hỏi đầu mối báo hỏng: Tôi có thể báo sự cố bằng mô tả thiết bị và thời điểm phát hiện trước không, và họ cần thông tin nào về lần bảo trì để sắp lịch kiểm tra?';
 if(/\btom tat\b/.test(latest))return 'Bước đầu là ghi tên thiết bị, dấu hiệu hỏng và thời điểm phát hiện so với lần bảo trì. Còn cần kiểm tra hợp đồng hoặc thông báo bảo trì để biết đầu mối nhận báo hỏng. Mình chưa tìm thấy nguồn đã duyệt xác nhận quy trình cụ thể.';
 if(/\b(?:hai buoc|theo thu tu)\b/.test(latest))return '1. Đối chiếu thời điểm phát hiện hỏng với ngày bảo trì và ghi lại thiết bị có hoạt động sau bảo trì hay không. 2. Xem hợp đồng hoặc thông báo bảo trì ghi ai nhận báo hỏng và qua kênh nào. Khi báo, mô tả dấu hiệu và thời điểm phát hiện.';
 if(/\b(?:thong tin|du kien) nao (?:con )?can lam ro\b/.test(latest))return 'Cần làm rõ thiết bị nào bị hỏng, dấu hiệu cụ thể và thiết bị có hoạt động sau lần bảo trì hay không. Nếu có hợp đồng thuê hoặc thông báo bảo trì, kiểm tra giấy nào ghi đầu mối báo sự cố.';
 if(/\b(?:tu kiem tra|du kien co the doi chieu)\b/.test(latest))return 'Bạn có thể tự ghi thiết bị nào hỏng, lần cuối còn hoạt động, thời điểm bảo trì và dấu hiệu khi phát hiện. Đối chiếu các mốc với thông báo bảo trì và mục báo sự cố trong hợp đồng, không cần gửi ảnh giấy tờ.';
 if(/\bgiay to (?:nao|gi) can doi chieu\b/.test(latest))return 'Nếu có, đặt hợp đồng thuê, biên bản bàn giao và thông báo bảo trì cạnh nhau. Tìm mục ghi tên thiết bị, ngày đã bảo trì và đầu mối nhận báo hỏng.';
 if(/\bchua chuyen ho so\b/.test(latest))return 'Hỏi trước đơn vị xác nhận họ vẫn giữ hồ sơ. Nêu ngày nộp ban đầu và hỏi họ cần thêm thông báo bảo trì, mô tả thiết bị hỏng hay tài liệu khác trước khi chuyển.';
 if(/\bho so cu\b/.test(latest))return 'Giữ biên nhận hồ sơ cũ và tin nhắn báo hỏng đã gửi. Ghi ngày nộp cùng thời điểm thiết bị hỏng để hỏi đơn vị đang xử lý họ còn cần đối chiếu gì.';
 if(/\bban chup\b/.test(latest))return /\b(?:kha ro|chua lay lai)\b/.test(latest)
  ?'Dùng bản chụp rõ để tìm phần ghi tên thiết bị, ngày bảo trì hoặc đầu mối báo hỏng. Hỏi nơi nhận họ có cần bản gốc để đối chiếu và có thể dùng bản chụp trong lúc chờ không.'
  :'Xem bản chụp có đủ trang và đọc được mục báo hỏng hoặc thông tin bảo trì hay không. Ghi lại mục còn thiếu để hỏi người đang giữ bản gốc.';
 if(/\bxu ly truc tuyen\b/.test(latest))return 'Mở thông báo bổ sung trong hồ sơ trực tuyến. Hỏi đơn vị gửi họ cần đối chiếu việc báo hỏng hay lần bảo trì và họ muốn nhận tài liệu nào qua kênh đó.';
 if(/\bnoi mieng\b/.test(latest))return 'Ghi lại yêu cầu đã được báo. Qua kênh đang xử lý, hỏi họ xác nhận bằng văn bản cần giấy nào về thiết bị hỏng hoặc lần bảo trì.';
 if(asksForCrossBorderSteps(latest))return 'Ở nơi lập giấy, hỏi ai lưu thông báo hoặc biên bản bảo trì và có thể xác nhận ngày làm việc không. Ở nơi nhận, hỏi họ cần đối chiếu thông tin nào trong giấy đó và muốn nhận bản nào.';
 if(/\bchua co huong dan\b/.test(latest))return 'Hỏi nơi nhận họ cần xác minh thời điểm báo hỏng, lần bảo trì hay việc bàn giao thiết bị. Mô tả giấy đang có trước khi yêu cầu bên lập giấy bổ sung.';
 if(/\bban dich\b/.test(latest))return /\b(?:hinh thuc|de doc noi dung)\b/.test(latest)
  ?'Có, hãy hỏi nơi nhận họ chỉ cần bản dịch để đọc hay có yêu cầu về hình thức và người dịch. Xác nhận họ cần dịch mục nào và có muốn xem giấy gốc kèm theo không.'
  :'Hỏi nơi nhận họ cần dịch hợp đồng, thông báo bảo trì hay biên bản báo hỏng. Ghi rõ phần cần dịch và giấy gốc nào phải nộp cùng, nếu họ có yêu cầu.';
 if(/\bphieu hen\b/.test(latest))return /\bkhong ghi\b/.test(latest)
  ?'Có, hãy hỏi đơn vị trên phiếu cuộc hẹn để tiếp nhận báo hỏng hay để đối chiếu tài liệu đã nộp. Hỏi họ muốn xem gì liên quan đến thiết bị và lần bảo trì.'
  :'Kiểm tra phiếu hẹn ghi tên nơi xử lý, ngày hẹn và nội dung gì. Nếu chỉ có ngày, hỏi qua thông tin liên hệ trên phiếu cần chuẩn bị giấy nào về thiết bị bị hỏng.';
 if(/\buy quyen\b/.test(latest))return /\b(?:mau uy quyen|chua ky)\b/.test(latest)
  ?'Hỏi nơi nhận mẫu đó cho phép người thân chỉ gửi báo hỏng hay cả hẹn kiểm tra và nhận phản hồi. Xác minh ai cần ký, rồi dùng đúng kênh mà nơi nhận yêu cầu.'
  :'Ghi rõ người thân cần giúp báo hỏng, gửi tài liệu hay sắp xếp lịch kiểm tra. Hỏi nơi nhận họ cần xác nhận việc người thân làm thay ở bước nào.';
 return 'Mình chưa tìm thấy nguồn đã duyệt về quy trình báo hỏng này. Để chuẩn bị, bạn có thể ghi lại tên thiết bị, dấu hiệu và thời điểm phát hiện hỏng, rồi đối chiếu với mục báo sự cố trong hợp đồng thuê và thông báo bảo trì nếu có. Thiết bị nào đang bị hỏng?';
}

export const isOpeningClarification=(question:string)=>[...texts.goal,...texts.situation].some(value=>normalized(value)===normalized(question));
export const intakeUnavailableText=(question:string)=>german(question)?'Ich kann Ihre Frage gerade nicht verarbeiten. Bitte versuchen Sie es erneut oder bitten Sie um Unterstützung durch eine Fachkraft.':'Mình chưa xử lý được câu hỏi này lúc này. Bạn có thể thử lại hoặc yêu cầu chuyên viên hỗ trợ.';

export const isRepeatedClarification=(question:string,previous:readonly string[])=>previous.some(value=>normalized(value)===normalized(question));
