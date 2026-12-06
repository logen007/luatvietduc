import {publicArticles} from '../../../../../access/articles';
import {publicPayload} from '../../../../../modules/public-site/server';

export const dynamic='force-dynamic';

export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 if(!/^[1-9]\d{0,9}$/.test(id))return new Response(null,{status:404});
 const payload=await publicPayload();
 const {docs}=await payload.find({
  collection:'articles',overrideAccess:false,draft:false,depth:0,limit:1,
  select:{slug:true},where:{and:[publicArticles,{id:{equals:Number(id)}}]},
 });
 const location=docs[0]
  ? '/bai-viet/'+encodeURIComponent(docs[0].slug)
  : '/bai-viet/xem-truoc?preview='+id;
 return new Response(null,{status:307,headers:{Location:location,'Cache-Control':'private, no-store'}});
}
