import { AppError } from '../../shared/utils/AppError.js';
import { exigirCampusSuyo, veTodoElCrm } from '../../shared/utils/ambito.js';
import { logger } from '../../shared/utils/logger.js';
import * as svc from './instagram.service.js';
import * as model from './instagram.model.js';
import { TEXTOS_DE_SERIE } from './instagram.flow.js';
import * as v from './instagram.validation.js';

const leer = (schema, body) => {
  const r = schema.safeParse(body ?? {});
  if (!r.success) throw new AppError(r.error.errors[0].message, 400, 'VALIDATION_ERROR');
  return r.data;
};
const ruta = (fn) => async (req, res, next) => {
  try { res.json({ success: true, data: await fn(req) }); } catch (err) { next(err); }
};
async function cuentaSuya(req) {
  const c = await model.cuenta(Number(req.params.id) || 0);
  if (!c) throw new AppError('Cuenta no encontrada', 404, 'NOT_FOUND');
  await exigirCampusSuyo(req, c.project_id, 'Cuenta no encontrada');
  return c;
}

// ── Público: lo llama Meta ──────────────────────────────────────────────────
export async function verificar(req, res, next) {
  try {
    if (!(await svc.verificacionValida(req.query))) return res.sendStatus(403);
    return res.type('text/plain').send(String(req.query['hub.challenge'] ?? ''));
  } catch (err) { return next(err); }
}

export async function recibir(req, res, next) {
  try {
    const cuerpo = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!(await svc.firmaValida(cuerpo, req.get('x-hub-signature-256')))) {
      logger.warn('Instagram: aviso con firma no válida');
      return res.status(401).json({ success: false, error: 'Firma no válida', code: 'INVALID_SIGNATURE' });
    }
    let payload;
    try { payload = JSON.parse(cuerpo.toString('utf8')); } catch {
      return res.status(400).json({ success: false, error: 'El aviso no es JSON', code: 'INVALID_JSON' });
    }
    // Guardado antes del 200: si la base falla, Meta lo reintenta.
    const ids = await svc.recibir(payload);
    res.sendStatus(200);
    svc.encolar(ids);
  } catch (err) { next(err); }
}

// ── Los avisos de la app (Anuncios › Conexión con Meta) ─────────────────────
export const avisos = ruta(async () => svc.avisos());
export const ponerAvisos = ruta(async (req) => {
  // Como la app: es de todo el CRM, no de un campus.
  if (!veTodoElCrm(req.user)) throw new AppError('Los avisos de la app son de todo el CRM: los pone quien lo ve entero.', 403, 'FORBIDDEN');
  return svc.ponerAvisos(leer(v.avisosSchema, req.body));
});

// ── La pantalla ─────────────────────────────────────────────────────────────
export const listar = ruta(async (req) => {
  const projectId = Number(req.query.projectId);
  if (!projectId) throw new AppError('projectId requerido', 400, 'MISSING_PROJECT');
  await exigirCampusSuyo(req, projectId, 'Campus no encontrado');
  const cuentas = await model.listarCuentas(projectId);
  return {
    textos_de_serie: TEXTOS_DE_SERIE,
    cuentas: await Promise.all(cuentas.map(async (c) => ({ ...c, reglas: await model.reglas(c.id) }))),
  };
});
export const conectar = ruta(async (req) => {
  const d = leer(v.conectarSchema, req.body);
  await exigirCampusSuyo(req, d.project_id, 'Campus no encontrado');
  return svc.conectar({ projectId: d.project_id, token: d.access_token, userId: req.user.userId });
});
export const activar = ruta(async (req) => svc.activar(await cuentaSuya(req), leer(v.activarSchema, req.body).active));
export const guardarTextos = ruta(async (req) => {
  const c = await cuentaSuya(req);
  await model.guardarTextos(c.id, leer(v.textosSchema, req.body), req.user.userId);
  return model.cuenta(c.id);
});
export const guardarRegla = ruta(async (req) => {
  const c = await cuentaSuya(req);
  return svc.guardarRegla(c, leer(v.reglaSchema, req.body), req.user.userId);
});
export const borrarRegla = ruta(async (req) => {
  const c = await cuentaSuya(req);
  return svc.borrarRegla(c, Number(req.params.reglaId) || 0);
});
export const probar = ruta(async (req) => svc.probar(await cuentaSuya(req), leer(v.probarSchema, req.body)));
export const conversaciones = ruta(async (req) => model.conversaciones((await cuentaSuya(req)).id));
