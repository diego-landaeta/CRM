import { query } from '../../shared/config/db.js';
import { listaDelAmbito, campusDeTodos } from '../../shared/utils/ambito.js';

/**
 * QUÉ TIENE CONECTADO CADA CAMPUS CON META (Anuncios › Conexión con Meta): su
 * cuenta de anuncios, su Instagram y su píxel. Solo los campus de quien pide, y
 * sin claves: nombres y estado.
 */
export async function conexionesPorCampus(ids) {
  const { rows } = await query(
    `SELECT p.id, p.nombre,
            (SELECT COALESCE(json_agg(json_build_object(
                      'nombre', COALESCE(a.ad_account_nombre, a.ad_account_id),
                      'falla', a.last_sync_status = 'error', 'ultima', a.last_synced_at) ORDER BY a.id), '[]')
               FROM meta_ad_accounts a WHERE a.project_id = p.id) AS anuncios,
            (SELECT COALESCE(json_agg(json_build_object(
                      'nombre', COALESCE('@' || i.username, i.ig_user_id::text), 'encendida', i.active,
                      'falla', i.token_error IS NOT NULL OR i.webhook_error IS NOT NULL) ORDER BY i.id), '[]')
               FROM ig_accounts i WHERE i.project_id = p.id) AS instagram,
            (SELECT json_build_object('id', c.pixel_id, 'conectado', c.token_cifrado IS NOT NULL, 'encendido', c.activo)
               FROM compras_meta_ajustes c WHERE c.project_id = p.id AND c.pixel_id IS NOT NULL) AS pixel
       FROM projects p
      WHERE p.id = ANY($1::int[]) AND p.active
      ORDER BY p.nombre`, [ids]);
  return rows;
}

export async function listar(req, res, next) {
  try {
    const ids = (await listaDelAmbito(req)) ?? (await campusDeTodos(req));
    res.json({ success: true, data: await conexionesPorCampus(ids) });
  } catch (err) { next(err); }
}
