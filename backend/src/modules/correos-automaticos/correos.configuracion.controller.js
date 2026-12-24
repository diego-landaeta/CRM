import { AppError } from '../../shared/utils/AppError.js';
import { query } from '../../shared/config/db.js';
import { logger } from '../../shared/utils/logger.js';
import * as service from './correos.configuracion.service.js';
import { guardarCorreoSchema } from './correos.configuracion.validation.js';

/**
 * Configuración › «Correos automáticos» (#1203): informe mensual y facturas
 * de colaboradores, encendido y destinatarios desde la pantalla. Solo
 * `correos_automaticos.view`/`.configurar` (de serie, admin).
 */

function validar(schema, datos) {
  const r = schema.safeParse(datos);
  if (!r.success) throw new AppError(r.error.issues[0]?.message || 'Datos no válidos', 400, 'VALIDATION_ERROR');
  return r.data;
}

/** GET /api/correos-automaticos — cada correo, con su estado y su último envío. */
export async function listar(req, res, next) {
  try { res.json({ success: true, data: await service.leerTodo() }); } catch (err) { next(err); }
}

/** GET /api/correos-automaticos/:correoId */
export async function uno(req, res, next) {
  try { res.json({ success: true, data: await service.leerUno(req.params.correoId) }); } catch (err) { next(err); }
}

/** PUT /api/correos-automaticos/:correoId — guarda los campos cambiados. */
export async function guardar(req, res, next) {
  try {
    const { cambios } = validar(guardarCorreoSchema, req.body || {});
    const datos = await service.guardarCorreo(req.params.correoId, cambios, req.user.userId);
    if (datos.cambiados?.length) {
      await anotarCambio(req, req.params.correoId, datos.cambiados);
      logger.info({ userId: req.user.userId, correo: req.params.correoId, campos: datos.cambiados },
        'Correos automáticos: cambiados desde la pantalla');
    }
    res.json({ success: true, data: datos });
  } catch (err) { next(err); }
}

/** POST /api/correos-automaticos/:correoId/probar — manda una prueba a quien la pide. */
export async function probar(req, res, next) {
  try {
    const r = await service.enviarPrueba(req.params.correoId, req.user.email, req.user.email);
    res.json({ success: true, data: r });
  } catch (err) { next(err); }
}

/** El Registro (user_activity_log): qué correo, qué campos y quién. Nunca el valor. */
async function anotarCambio(req, correoId, campos) {
  try {
    await query(
      `INSERT INTO user_activity_log (user_id, action, details, ip_address) VALUES ($1, 'correos_automaticos.editar', $2, $3)`,
      [req.user?.userId || null, JSON.stringify({ correoId, campos }), req.ip || req.headers['x-forwarded-for'] || null],
    );
  } catch (err) {
    logger.error({ err: err.message }, 'Correos automáticos: no se pudo anotar en el Registro');
  }
}

