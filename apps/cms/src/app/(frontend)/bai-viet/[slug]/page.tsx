import {ArticleLanguageNotice} from '../../../../modules/public-site/ArticleLanguageNotice';
import {headers} from 'next/headers';
import {cache} from 'react';
import {canEnterAdmin} from '../../../../modules/identity/permissions';
import {featuredArticleImage} from '../../../../modules/public-site/article-image';
import {ArticlePhoto} from '../../../../modules/public-site/ArticlePhoto';
import {AppLink} from '../../../../modules/shared/AppLink';
import {photoForArticle} from '../../../../modules/public-site/search';
import {articleOutline} from '../../../../modules/content/article-body';
import {LocaleText,LocaleDate} from "../../../../modules/shared/locale";
import {notFound,permanentRedirect} from "next/navigation";
import {articleParent} from '../../../../modules/content/navigation';
import {content,publicPayload,publicArticle,publicSiteSettings,publicArticleTranslations,publicArticleSummary} from '../../../../modules/public-site/server';
import {publicMetadata,articleSchema} from '../../../../modules/public-site/seo';
import {PublicFrame} from '../../../../modules/public-site/Frame';
import {getPresentationVersion} from '../../../../modules/shared/presentation-version.mjs';
import path from 'node:path';
import {StructuredData} from '../../../../modules/public-site/StructuredData';
import {photo} from '../../../../modules/public-site/photos';
export const dynamic = "force-dynamic";
async function articleForPage(slug:string){
 const article=await publicArticle(slug);if(article)return article;
 const alias=(content.articleAliases as Record<string,string>)[slug];if(alias){const match=/^(.*)-(\d+)$/.exec(alias);if(match)permanentRedirect('/chu-de/'+match[1]+'/'+match[2]);}
 notFound();
}
type PageProps = {
 params: Promise<{slug:string}>;
 searchParams?: Promise<{preview?:string|string[]}>;
};
const previewArticle=cache(async(id:string)=>{
 if(!/^[1-9]\d{0,9}$/.test(id))notFound();
 const payload=await publicPayload();
 const {user}=await payload.auth({headers:await headers()});
 if(!canEnterAdmin(user)||!user)notFound();
 const result=await payload.find({collection:'articles',user,overrideAccess:false,draft:true,depth:1,limit:1,where:{id:{equals:Number(id)}}});
 if(!result.docs[0])notFound();
 return result.docs[0];
});
function previewId(slug:string,value?:string|string[]){
 return slug==='xem-truoc'&&typeof value==='string' ? value : undefined;
}
export async function generateMetadata({params,searchParams}:PageProps){
 const {slug}=await params;
 const id=previewId(slug,(await searchParams)?.preview);
 if(id!==undefined)return {title:(await previewArticle(id)).title||"Bài viết chưa có tiêu đề",robots:{index:false,follow:false}};
 const a=await articleForPage(slug);
 const [settings,translated,summary]=await Promise.all([publicSiteSettings(),publicArticleTranslations(a.translationGroup),publicArticleSummary(slug)]);
 return publicMetadata({title:a.title,path:'/bai-viet/'+encodeURIComponent(a.slug),description:summary?.summary||'',enabled:settings.publicIndexingEnabled===true,indexable:Boolean(summary?.text),image:featuredArticleImage(a.featuredImage)?.url||photo(photoForArticle(a),1440).src,language:a.language||'vi',article:{published:a.createdAt,modified:a.updatedAt},...(translated.length>1?{translations:Object.fromEntries(translated.map(item=>[item.language||'vi','/bai-viet/'+encodeURIComponent(item.slug)]))}:{})});
}
export default async function Page({params,searchParams}:PageProps) {
  const {slug}=await params;
  const id=previewId(slug,(await searchParams)?.preview);
  const preview=id!==undefined;
  const a=preview ? await previewArticle(id) : await articleForPage(slug);
  const summary=preview ? null : await publicArticleSummary(slug);
  const {html,headings}=articleOutline(a.body);
  const tocLabel=a.language==='de'?'Inhaltsverzeichnis':'Mục lục';
  const topLevel=Math.min(...headings.map(heading=>heading.level));
  const news=a.kind==='news'||content.newsSlugs.includes(a.slug),parent=articleParent(news?'news':a.kind,a.jurisdiction),revision=getPresentationVersion(path.join(process.cwd(),'public'),['editorial-ui.css']),scriptRevision=getPresentationVersion(path.join(process.cwd(),'public'),['editorial-ui.js']);
  const pathName='/bai-viet/'+encodeURIComponent(a.slug);
  return (<>{!preview&&<StructuredData value={articleSchema({title:a.title,path:pathName,description:summary?.summary||'',image:featuredArticleImage(a.featuredImage)?.url||photo(photoForArticle(a),1440).src,published:a.createdAt,modified:a.updatedAt,language:a.language||'vi',news,parent})}/>}
    <PublicFrame revision={revision} scriptRevision={scriptRevision} section={news?'news':'lookup'} articleHero>
      <div className="live-reading-page">
        <div className="container">
          <article className="live-reading-article" aria-labelledby="article-title">
            <header className="live-reading-heading live-reading-hero">
              <ArticlePhoto image={featuredArticleImage(a.featuredImage)} name={photoForArticle(a)} width={480} responsive={false} className="live-reading-backdrop" alt="" aria-hidden="true" fetchPriority="high"/>
              <div className="live-reading-heading-inner">
              <div className="live-reading-topline">
                <AppLink className="live-reading-return" href={parent.href}>
                  <span aria-hidden="true">←</span>
                  <LocaleText text={parent.label}/>
                </AppLink>
                <time className="live-reading-meta" dateTime={a.updatedAt}>
                  <LocaleText text="Cập nhật"/> <LocaleDate value={a.updatedAt}/>
                </time>
              </div>
              <h1 id="article-title" lang={a.language==='de'?'de':'vi'}>{a.title||(preview?"Bài viết chưa có tiêu đề":"")}</h1>
              <div className="live-reading-taxonomy">{a.categories?.map(category=>typeof category==='object'&&category?<span key={'category-'+category.id}><LocaleText text={category.name}/></span>:null)}{a.tags?.map(tag=>typeof tag==='object'&&tag?<span key={'tag-'+tag.id}>#{tag.name}</span>:null)}</div>
              </div>
            </header>
            <div className="live-reading-content">
              {featuredArticleImage(a.featuredImage)&&<figure className="live-reading-cover"><ArticlePhoto image={featuredArticleImage(a.featuredImage)} name={photoForArticle(a)} alt={featuredArticleImage(a.featuredImage)?.alt||a.title} loading="eager" decoding="async"/></figure>}
              <ArticleLanguageNotice articleLanguage={a.language==='de'?'de':'vi'}/>
              {a.showTableOfContents!==false&&headings.length>0&&<nav className="live-article-toc" aria-label={tocLabel}>
                <ul>{headings.filter(heading=>heading.level===topLevel).map(heading=><li key={heading.id}><a href={'#'+heading.id}>{heading.label}</a></li>)}</ul>
                {headings.some(heading=>heading.level>topLevel)&&<details>
                  <summary>{a.language==='de'?'Alle Abschnitte anzeigen':'Hiện đầy đủ các mục'}</summary>
                  <ul>{headings.map(heading=><li key={heading.id} data-depth={heading.level-topLevel}><a href={'#'+heading.id}>{heading.label}</a></li>)}</ul>
                </details>}
              </nav>}
              <div id="noi-dung" className="live-body" lang={a.language==='de'?'de':'vi'} dangerouslySetInnerHTML={{__html:html}}/>
              <footer className="live-reading-footer">
                {a.sourceUrl && (
                  <AppLink id="nguon-tham-khao" className="live-reading-source" href={a.sourceUrl} rel="noopener noreferrer">
                    <LocaleText text="Nguồn tham khảo"/>
                    <span aria-hidden="true">↗</span>
                  </AppLink>
                )}
                <AppLink className="live-reading-question" href="/hoi-dap">
                  <LocaleText text="Gửi câu hỏi"/>
                  <span aria-hidden="true">→</span>
                </AppLink>
              </footer>
            </div>
          </article>
        </div>
      </div>
    </PublicFrame></>
  );
}
