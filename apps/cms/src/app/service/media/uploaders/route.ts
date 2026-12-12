import config from '@payload-config';
import {getPayload} from 'payload';
import {canEnterAdmin} from '../../../../modules/identity/permissions';
import {pool} from '../../../../modules/shared/db';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
 const headers = {'Cache-Control': 'private, no-store'};
 try {
  const payload = await getPayload({config});
  const {user} = await payload.auth({headers: req.headers});
  if (!canEnterAdmin(user)) return Response.json({}, {status: user ? 403 : 401, headers});

  const ids = (new URL(req.url).searchParams.get('ids') ?? '').split(',').map(Number);
  if (ids.length > 96 || ids.some(id => !Number.isInteger(id) || id < 1 || id > 2147483647)) {
   return Response.json({}, {status: 400, headers});
  }

  const {rows} = await pool.query<{id: number; name: string}>(`
   SELECT m.id, u.name FROM media m JOIN users u ON u.id = m.uploaded_by_id
   WHERE m.id = ANY($1::int[]) AND m.legacy_parent_id IS NULL
     AND (m.filename IS NULL OR m.filename NOT ILIKE 'avatar-%')
  `, [ids]);
  return Response.json(Object.fromEntries(rows.map(({id,name}) => [id,name])), {headers});
 } catch {
  return Response.json({}, {status: 503, headers});
 }
}
