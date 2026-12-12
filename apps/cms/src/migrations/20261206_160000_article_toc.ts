import {sql,type MigrateUpArgs,type MigrateDownArgs} from '@payloadcms/db-postgres';

export async function up({db}:MigrateUpArgs){
 await db.execute(sql`
  ALTER TABLE articles ADD COLUMN IF NOT EXISTS show_table_of_contents boolean DEFAULT true;
  ALTER TABLE _articles_v ADD COLUMN IF NOT EXISTS version_show_table_of_contents boolean DEFAULT true;
 `);
}

export async function down(_args:MigrateDownArgs){
 throw new Error('Roll back application code without removing saved article table-of-contents preferences.');
}
