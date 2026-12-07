import {transaction} from '../shared/db';
import {findUnreferencedMedia} from './media-usage';

const SCAN_LOCK=73041207;
const PAGE_SIZE=250;

export function scanMediaOrphanCandidates(){
 return transaction(async db=>{
  await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
  await db.query("SET LOCAL statement_timeout = '15s'");
  const {rows:[lock]}=await db.query<{acquired:boolean}>(
   'SELECT pg_try_advisory_xact_lock($1) AS acquired',[SCAN_LOCK],
  );
  if(!lock?.acquired)return;
  let lastId=0;
  while(true){
   const {rows}=await db.query<{id:number}>(
    'SELECT id FROM media WHERE id>$1 ORDER BY id LIMIT $2',[lastId,PAGE_SIZE],
   );
   if(!rows.length)break;
   const ids=rows.map(({id})=>id),unused=await findUnreferencedMedia(db,ids);
   await db.query(`
    DELETE FROM lvd_media_orphan_candidates
    WHERE media_id=ANY($1::int[]) AND NOT (media_id=ANY($2::int[]))
   `,[ids,unused]);
   await db.query(`
    INSERT INTO lvd_media_orphan_candidates(media_id,unused_since)
    SELECT id, now() FROM unnest($1::int[]) AS candidates(id)
    ON CONFLICT (media_id) DO NOTHING
   `,[unused]);
   lastId=ids[ids.length-1];
  }
 });
}
