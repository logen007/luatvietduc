import icons from '../../../public/social-icons.json';
export type SocialLink={label:string;url:string;id?:string|null};
export function socialIcon(link:SocialLink,catalog=icons){
 const label=String(link.label||'').trim().toLowerCase();
 const named=catalog.find(icon=>icon.name.toLowerCase()===label);if(named)return named;
 try{const host=new URL(link.url).hostname.toLowerCase();return catalog.find(icon=>icon.hosts.some(domain=>host===domain||host.endsWith('.'+domain)));}catch{return undefined;}
}
export function configuredSocialLinks(links:SocialLink[]=[],catalog=icons){
 return links.filter(link=>{try{const url=new URL(String(link.url||'').trim());return url.protocol==='https:'&&!url.username&&!url.password&&(!catalog.some(icon=>icon.hosts.some(host=>url.hostname===host||url.hostname.endsWith('.'+host)))||url.pathname.replace(/\//g,'').length>0);}catch{return false;}}).map(link=>({...link,url:link.url.trim(),icon:socialIcon(link,catalog)}));
}
