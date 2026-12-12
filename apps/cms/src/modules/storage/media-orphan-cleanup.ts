import config from '@payload-config';
import {getPayload} from 'payload';
import {pool} from '../shared/db';
import {scanMediaOrphanCandidates} from './media-orphan-candidates';

export async function cleanOrphanMedia(){
 await scanMediaOrphanCandidates();
 const {rows}=await pool.query<{media_id:number}>(`
  SELECT media_id FROM lvd_media_orphan_candidates
  WHERE unused_since <= now() - interval '24 hours'
  ORDER BY unused_since, media_id LIMIT 12
 `);
 if(!rows.length)return;
 const payload=await getPayload({config});
 for(const {media_id:id} of rows){
  try{
   await payload.delete({collection:'media',id,overrideAccess:true,context:{lvdOrphanCleanup:true}});
  }catch{
   // Leave the candidate for a later scan. The guarded delete preserves the
   // media row if the usage check or R2 cleanup fails.
   console.warn('Orphan media cleanup deferred',id);
  }
 }
}
