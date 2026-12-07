import {sql,type MigrateDownArgs,type MigrateUpArgs} from '@payloadcms/db-postgres';

export async function up({db}:MigrateUpArgs){
 await db.execute(sql`
  CREATE TABLE IF NOT EXISTS lvd_media_orphan_candidates (
    media_id integer PRIMARY KEY REFERENCES media(id) ON DELETE CASCADE,
    unused_since timestamptz NOT NULL
  );
 `);
}
export async function down(_args:MigrateDownArgs){
 throw new Error('Preserve detected orphan media timestamps when rolling back application code.');
}
