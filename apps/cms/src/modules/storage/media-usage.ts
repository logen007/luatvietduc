import type {PoolClient} from 'pg';
import {bundledFile} from './bundled';
import heroRenditions from '../settings/hero-video-renditions.json';

type Query = Pick<PoolClient,'query'>;
type LibraryFile = {
 id: number;
 filename: string | null;
 sizes_thumbnail_filename: string | null;
 sizes_medium_filename: string | null;
 sizes_large_filename: string | null;
};
type UsageRow = {value: string | null; media_id?: number | null};
const referenceRows = `
 SELECT to_jsonb(a)::text AS value, featured_image_id AS media_id FROM articles a
 UNION ALL SELECT to_jsonb(v)::text, version_featured_image_id FROM _articles_v v
 UNION ALL SELECT to_jsonb(k)::text, NULL FROM knowledge k
 UNION ALL SELECT to_jsonb(v)::text, NULL FROM _knowledge_v v
 UNION ALL SELECT body, NULL FROM quick_replies
 UNION ALL SELECT body, NULL FROM lvd_messages
 UNION ALL SELECT NULL::text, avatar_id FROM users WHERE avatar_id IS NOT NULL
`;

export function isUnreferencedMedia(file:LibraryFile,usage:readonly UsageRow[]){
 if(!file.filename||/^avatar-/i.test(file.filename)||bundledFile(file.filename))return false;
 const names=[file.filename,file.sizes_thumbnail_filename,file.sizes_medium_filename,file.sizes_large_filename]
  .filter((name):name is string=>Boolean(name))
  .flatMap(name=>[name,encodeURIComponent(name)]);
 // Treat even a filename match without a URL as a reference. A false
 // positive preserves a file, which is safer than breaking a page.
 return !usage.some(row=>row.media_id===file.id||names.some(name=>row.value?.includes(name)));
}

async function settingsTables(db:Query){
 const {rows}=await db.query<{table_name:string}>(`
  SELECT table_name FROM information_schema.tables
  WHERE table_schema='public' AND table_type='BASE TABLE'
    AND (table_name='site_settings' OR left(table_name,14)='site_settings_')
 `);
 const tables=rows.map(row=>row.table_name);
 if(tables.some(table=>!/^site_settings(?:_[a-z0-9_]+)?$/.test(table)))throw new Error('Unexpected settings table');
 return tables.sort();
}

async function directMediaRelations(db:Query){
 const {rows}=await db.query<{table_name:string;column_name:string}>(`
  SELECT r.relname AS table_name, a.attname AS column_name
  FROM pg_constraint c JOIN pg_class r ON r.oid=c.conrelid
  JOIN pg_namespace n ON n.oid=r.relnamespace
  JOIN pg_attribute a ON a.attrelid=r.oid AND a.attnum=c.conkey[1]
  WHERE c.contype='f' AND c.confrelid='public.media'::regclass
    AND n.nspname='public' AND cardinality(c.conkey)=1 AND r.relname NOT IN ('media','lvd_media_orphan_candidates')
 `);
 if(rows.some(row=>!/^[_a-z][_a-z0-9]*$/.test(row.table_name)||!/^[_a-z][_a-z0-9]*$/.test(row.column_name)))throw new Error('Unexpected media relation');
 return rows;
}

export async function mediaUsageTables(db:Query){
 const relations=await directMediaRelations(db);
 return [...new Set(['articles','_articles_v','knowledge','_knowledge_v','quick_replies','users','lvd_messages',
  ...await settingsTables(db),...relations.map(row=>row.table_name)])].sort();
}

/** Read-only check. Run against a consistent database snapshot for lifecycle decisions. */
export async function findUnreferencedMedia(db:Query,ids:readonly number[]){
 if(!ids.length)return [];
 const {rows:files}=await db.query<LibraryFile>(`
  SELECT id,filename,sizes_thumbnail_filename,sizes_medium_filename,sizes_large_filename
  FROM media WHERE id=ANY($1::int[]) AND legacy_parent_id IS NULL
 `,[ids]);
 if(!files.length)return [];
 const {rows:usage}=await db.query<UsageRow>(referenceRows);
 for(const {table_name:table,column_name:column} of await directMediaRelations(db)){
  const {rows}=await db.query<UsageRow>(`
   SELECT DISTINCT NULL::text AS value, "${column}" AS media_id FROM public."${table}"
   WHERE "${column}"=ANY($1::int[])
  `,[ids]);
  usage.push(...rows);
 }
 // Payload stores arrays and groups in separate tables. Include every
 // settings table so saved banners and nested settings retain their assets.
 for(const table of await settingsTables(db)){
  const {rows}=await db.query<UsageRow>(`SELECT to_jsonb(settings_row)::text AS value FROM public."${table}" settings_row`);
  usage.push(...rows);
 }
 usage.push({value:JSON.stringify(heroRenditions)});
 return files.filter(file=>isUnreferencedMedia(file,usage)).map(file=>file.id);
}
