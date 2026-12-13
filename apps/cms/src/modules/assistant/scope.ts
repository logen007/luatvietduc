// Stored legacy scope remains useful internally; visitors never need to classify a question.
function mentionedScopes(question:string):string[]|null{
 // Explicitly rejected places do not widen evidence scope. Genuine comparisons remain.
 const relevant=question.normalize('NFC').replace(/(?<!\p{L})(?:anh|ông|chị|bạn|chú|cậu|bác|cô|ong|chi|ban|chu|cau|bac|co)\s+(?:Đức|Duc)(?!\p{L})/giu,'person').replace(/(?:không\s+(?:(?:phải|còn)\s+)?(?:(?:ở|tại|sang)\s+)?|nicht\s+(?:mehr\s+)?(?:in\s+)?|not\s+(?:in\s+)?)(?:Việt\s+Nam|Vietnam|Đức|Deutschland|Germany|German)(?![\p{L}])/giu,' ');
 const text=relevant.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase();
 const vietnam=/\b(viet nam|vietnam)\b/.test(text),germany=/(?:^|[^\p{L}])Đức(?:$|[^\p{L}])/iu.test(relevant)||/\b(germany|deutschland|german|nuoc duc|tai duc|luat duc|o duc|sang duc)\b/.test(text);
 if(vietnam||germany)return [...(vietnam?['VN']:[]),...(germany?['DE']:[]),'BOTH'];
 // An explicit country outside the catalog must stop fallback to an older scope.
 if(/\b(?:osterreich|austria)\b/.test(text)||/(?<!\p{L})(?:(?:ở|tại|sang|nước|là)\s+)?Áo(?=$|[,.!?])/u.test(relevant.trim())
  ||/(?<!\p{L})(?:ở|tại|sang|nước|là)\s+Áo(?!\p{L})/iu.test(relevant))return [];
 return null;
}
export function sourceScopes(country:string,question=''){
 if(country==='VN'||country==='DE')return [country,'BOTH'];
 const marker='\nCâu hỏi tiếp: ',position=question.lastIndexOf(marker);
 if(question.startsWith('Hội thoại trước:\n')&&position>=0){
  const latest=mentionedScopes(question.slice(position+marker.length));if(latest)return latest;
  // Short follow-ups inherit the most recently stated country. Comparisons
  // mentioning both countries in one turn still admit both sources.
  for(const turn of question.slice('Hội thoại trước:\n'.length,position).split('\n\n').reverse()){const scopes=mentionedScopes(turn);if(scopes)return scopes;}
 }
 return mentionedScopes(question)||['VN','DE','BOTH'];
}
export const sourceInScope=(scope:string,country:string,question='')=>sourceScopes(country,question).includes(scope);

// A shared article can contain passages that apply in only one jurisdiction.
export function passageInScope(passage:string,country:string,question:string){
 const scopes=sourceScopes(country,question);
 const text=passage.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'d').toLowerCase();
 const vietnam=/\b(?:\d+\/\d{4}\/(?:nd-cp|tt-btc|tt-nhnn|qh\d+)|(?:phap luat|luat|co quan thue) (?:cua )?viet nam)\b/.test(text);
 const germany=/\b(?:estg|aufenthg|bgb|sgb|(?:phap luat|luat) (?:cua )?duc)\b/.test(text);
 const relevantQuestion=question.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'d').toLowerCase();
 const scholarshipChange=/\bhoc bong\b/.test(relevantQuestion)&&/\b(?:doi|thay doi) chuong trinh hoc\b/.test(relevantQuestion);
 if(scholarshipChange&&!/\b(?:hoc bong|stipendium|stipendien|scholarship)\b/.test(text))return false;
 return scopes.length>0&&(!vietnam||scopes.includes('VN'))&&(!germany||scopes.includes('DE'));
}
