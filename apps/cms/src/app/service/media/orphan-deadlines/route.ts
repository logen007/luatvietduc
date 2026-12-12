import config from '@payload-config';
import {getPayload} from 'payload';
import {canEnterAdmin} from '../../../../modules/identity/permissions';
import {pool} from '../../../../modules/shared/db';

export const dynamic='force-dynamic';
const reply=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store'}});

export async function GET(request:Request){
 try{
  const payload=await getPayload({config}),{user}=await payload.auth({headers:request.headers});
  if(!canEnterAdmin(user))return reply({},user?403:401);
  const ids=(new URL(request.url).searchParams.get('ids')||'').split(',').map(Number);
  if(ids.length>96||ids.some(id=>!Number.isInteger(id)||id<1||id>2147483647))return reply({},400);
  const {rows}=await pool.query<{media_id:number;deadline:Date}>(`
   SELECT media_id,unused_since+interval '24 hours' AS deadline
   FROM lvd_media_orphan_candidates WHERE media_id=ANY($1::int[])
  `,[ids]);
  return reply(Object.fromEntries(rows.map(row=>[row.media_id,row.deadline.getTime()])));
 }catch{return reply({},503);}
}
