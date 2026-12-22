"use client";

import {useLocale} from '../shared/locale';

export function ArticleLanguageNotice({articleLanguage}:{articleLanguage:'vi'|'de'}){
 const {language}=useLocale();
 if(language===articleLanguage)return null;
 return <p className="live-article-language-notice" role="status">{language==='de'
  ?'Sie lesen die vietnamesische Fassung dieses Beitrags.'
  :'Bạn đang đọc bản tiếng Đức của bài viết.'}</p>;
}
