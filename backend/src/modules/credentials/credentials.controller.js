import * as model from './credentials.model.js';
import { upsertCredentialSchema, listCredentialsSchema, ajustarCorreoSistemaSchema } from './credentials.validation.js';
import { AppError } from '../../shared/utils/AppError.js';
import { query } from '../../shared/config/db.js';
import { decrypt } from '../../shared/utils/crypto.js';
import { refreshGoogleAdsAccessToken } from '../../shared/services/googleAds.service.js';
import { anotar, historial, ACCIONES } from './credentials.registro.js';
import { veTodoElCrm, campusDeLaPersona } from '../../shared/utils/ambito.js';
import { claveDeIA, ORIGENES, DONDE_SE_CONFIGURA, probarClaveDeIA } from './clave-ia.js';
import { ajustesDeCorreoSistemaConDb, SERVICIO_CORREO_SISTEMA } from './correo-sistema.js';
import { probarCredencial as probarCredencialGA4 } from '../google-analytics/google-analytics.client.js';
import { probarCredencial as probarCredencialGSC } from '../search-console/search-console.client.js';
import { sendPruebaCorreoSistemaEmail } from '../../shared/services/brevo.service.js';

/**
 * Lo que ve de las claves quien no ve todo el CRM (CRM#632).
 *
 * Diego, 03/11: «el admin debe ver todo de todo», pero cada uno con los datos
 * de sus campus. Superadmin y soporte, todo. El admin, las claves de SUS campus
 * y que existen las generales (la de Claude, por ejemplo: Informes pregunta si
 * está puesta), sin los cuatro últimos caracteres de esas, que no son suyas.
 * Guardar, probar, borrar y revelar siguen siendo de soporte: otro permiso.
 */
async function recortar(req, filas, { generales = true } = {}) {
  if (veTodoElCrm(req.user)) return filas;
  const mios = await campusDeLaPersona(req.user?.userId);
  return filas
    .filter((c) => (c.project_id == null ? generales : mios.includes(Number(c.project_id))))
    .map((c) => (c.project_id == null && 'masked_value' in c
      ? { ...c, cola: null, masked_value: '••••••••' }
      : c));
}

/**
 * GET /api/credentials/ia[?projectId=N] — qué clave de IA se usa DE VERDAD
 * (CRM#893): la del campus, la global de la web o la del servidor. Nunca la
 * clave: solo de dónde sale. Con un campus que no es suyo, la global.
 */
export async function iaEnUso(req, res, next) {
  try {
    let projectId = req.query.projectId ? Number(req.query.projectId) : null;
    if (!Number.isInteger(projectId) || projectId <= 0) projectId = null;
    if (projectId && !veTodoElCrm(req.user)) {
      const mios = await campusDeLaPersona(req.user?.userId);
      if (!mios.includes(projectId)) projectId = null;
    }
    const { origen } = await claveDeIA(projectId, { soloMirar: true });
    res.json({
      success: true,
      data: {
        origen,
        texto: origen ? `La IA usa ${ORIGENES[origen]}.` : `No hay ninguna clave de Claude: la IA no funciona. Se pone en ${DONDE_SE_CONFIGURA}.`,
      },
    });
  } catch (err) { next(err); }
}

/**
 * GET /api/credentials/correo-sistema/ajustes — los ajustes efectivos del
 * correo del sistema (CRM#1211): remitente, su nombre, y el buzón/nombre de
 * los avisos a tutores (con precedencia DB→.env).
 */
export async function ajustesCorreoSistema(req, res, next) {
  try {
    const [ajustes, filas] = await Promise.all([
      ajustesDeCorreoSistemaConDb(), model.list({ projectId: null, service: SERVICIO_CORREO_SISTEMA }),
    ]);
    const guardado = filas[0]?.metadata?.ajustes || {};
    const desdePantalla = Object.fromEntries(Object.keys(ajustes).map((k) => [k, guardado[k] !== undefined]));
    res.json({ success: true, data: { ajustes, desdePantalla } });
  } catch (err) { next(err); }
}

/**
 * PATCH /api/credentials/correo-sistema/ajustes — los guarda en
 * `metadata.ajustes` de la fila global de Brevo. Si todavía no hay clave
 * guardada, no hay fila donde guardarlos: se avisa en vez de inventar una.
 */
export async function ajustarCorreoSistema(req, res, next) {
  try {
    const parsed = ajustarCorreoSistemaSchema.safeParse(req.body);
    if (!parsed.success) throw new AppError(parsed.error.errors[0].message, 400, 'VALIDATION_ERROR');
    const fila = await model.ajustarMetadata({ service: SERVICIO_CORREO_SISTEMA, ajustes: parsed.data, userId: req.user.userId });
    if (!fila) throw new AppError('Guarda primero la clave de Brevo: los ajustes se guardan junto a ella.', 409, 'SIN_CREDENCIAL');
    await anotar(req, ACCIONES.AJUSTAR_CORREO_SISTEMA, { id: fila.id, servicio: SERVICIO_CORREO_SISTEMA, projectId: null });
    res.json({ success: true, data: await ajustesDeCorreoSistemaConDb() });
  } catch (err) { next(err); }
}

export async function list(req, res, next) {
  try {
    const parsed = listCredentialsSchema.safeParse(req.query);
    if (!parsed.success) throw new AppError(parsed.error.errors[0].message, 400, 'VALIDATION_ERROR');
    const creds = await recortar(req, await model.list(parsed.data));
    res.json({ success: true, data: creds });
  } catch (err) { next(err); }
}

export async function upsert(req, res, next) {
  try {
    const parsed = upsertCredentialSchema.safeParse(req.body);
    if (!parsed.success) throw new AppError(parsed.error.errors[0].message, 400, 'VALIDATION_ERROR');
    // Se mira si ya existia ANTES de escribir, para poder decir en el registro
    // si esto fue crear o cambiar. Despues ya no se distingue.
    const previas = await model.list({
      projectId: parsed.data.project_id ?? null, service: parsed.data.service,
    });
    const cred = await model.upsert({ ...parsed.data, userId: req.user.userId });
    await anotar(req, previas.length ? ACCIONES.CAMBIAR : ACCIONES.CREAR, {
      id: cred.id, servicio: cred.service,
      projectId: cred.project_id, entorno: cred.metadata?.entorno,
    });
    res.status(201).json({ success: true, data: cred });
  } catch (err) { next(err); }
}

/**
 * GET /api/credentials/:id/revelar — el valor entero, UNA credencial.
 *
 * Llamada aparte del listado y **registrada**, que es lo que pide la #80: «ver
 * el valor entero es una llamada aparte, y queda registrada: quien lo miro y
 * cuando».
 *
 * Se anota ANTES de contestar. Si se anotara despues y algo fallara por medio,
 * el valor habria salido sin dejar rastro — que es justo el caso que no puede
 * darse.
 */
export async function revelar(req, res, next) {
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) throw new AppError('ID invalido', 400, 'INVALID_ID');
    const cred = await model.revelar(id);
    if (!cred) throw new AppError('Credencial no encontrada', 404, 'NOT_FOUND');

    await anotar(req, ACCIONES.VER, {
      id: cred.id, servicio: cred.service,
      projectId: cred.project_id, entorno: cred.entorno,
    });

    res.json({ success: true, data: cred });
  } catch (err) { next(err); }
}

/** GET /api/credentials/paridad — que le falta a un entorno que el otro si tiene. */
export async function paridad(req, res, next) {
  try {
    res.json({ success: true, data: await recortar(req, await model.paridad(), { generales: false }) });
  } catch (err) { next(err); }
}

/** GET /api/credentials/registro — quien ha tocado que. */
export async function registro(req, res, next) {
  try {
    const filas = await historial({ limite: req.query.limit, servicio: req.query.servicio });
    // Cada apunte lleva el campus en `details.project_id`: el admin, solo los suyos.
    const conCampus = filas.map((f) => ({ ...f, project_id: f.details?.project_id ?? null }));
    const quedan = await recortar(req, conCampus, { generales: false });
    res.json({ success: true, data: quedan.map(({ project_id: _p, ...f }) => f) });
  } catch (err) { next(err); }
}

export async function remove(req, res, next) {
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) throw new AppError('ID invalido', 400, 'INVALID_ID');
    // Se lee antes de borrar: despues ya no se sabe que era.
    const cred = await model.revelar(id);
    await model.remove(id);
    if (cred) {
      await anotar(req, ACCIONES.BORRAR, {
        id, servicio: cred.service, projectId: cred.project_id, entorno: cred.entorno,
      });
    }
    res.json({ success: true, data: { message: 'Credencial eliminada' } });
  } catch (err) { next(err); }
}

export async function test(req, res, next) {
  const id = parseInt(req.params.id);
  try {
    if (isNaN(id)) throw new AppError('ID invalido', 400, 'INVALID_ID');

    // Carga la fila completa para conocer el `service`. Necesario para decidir
    // si hacemos validacion real (google_ads) o stub.
    const { rows } = await query(
      `SELECT ac.service, ac.project_id, ac.encrypted_value, ac.iv, ac.auth_tag, p.gsc_property
         FROM api_credentials ac LEFT JOIN projects p ON p.id = ac.project_id
        WHERE ac.id = $1`,
      [id]
    );
    const row = rows[0];
    if (!row) throw new AppError('Credencial no encontrada', 404, 'NOT_FOUND');

    if (row.service === 'brevo' && row.project_id == null) {
      // CRM#1211: la cuenta del sistema se prueba mandando un correo real a
      // quien pulsa el botón, con el remitente guardado.
      //
      // El token no lleva el nombre (`req.user.nombre` no existe: ver
      // `generateAccessToken` en auth.service.js), solo el email — se pide
      // aparte, para que el correo de prueba salude bien.
      const { rows: quien } = await query('SELECT nombre FROM users WHERE id = $1', [req.user.userId]);
      const r = await sendPruebaCorreoSistemaEmail({ nombre: quien[0]?.nombre, email: req.user.email });
      const resultado = r?.sent
        ? { result: 'ok', message: `Correo de prueba enviado a ${req.user.email}.` }
        : { result: 'failed', message: r?.detalle || r?.motivo || r?.reason || 'No se pudo mandar el correo de prueba.' };
      await model.recordTestResult(id, resultado.result);
      return res.json({ success: true, data: resultado });
    }

    if (row.service === 'google_ads') {
      // F2-014: validacion real contra el endpoint OAuth2 de Google.
      let refreshToken;
      try {
        refreshToken = decrypt(row.encrypted_value, row.iv, row.auth_tag);
      } catch (err) {
        await model.recordTestResult(id, 'failed');
        return res.json({ success: true, data: { result: 'failed', message: `Decrypt fallo: ${err.message}` } });
      }
      const result = await refreshGoogleAdsAccessToken({
        clientId: process.env.GOOGLE_OAUTH_CLIENT_ID,
        clientSecret: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
        refreshToken,
      });
      const stored = result.ok ? 'ok' : 'expired';
      await model.recordTestResult(id, stored);
      return res.json({
        success: true,
        data: result.ok
          ? { result: 'ok', message: `Token refrescado, expira en ${result.expiresIn}s.` }
          : { result: stored, code: result.code, message: result.message },
      });
    }

    if (row.service === 'claude') {
      // CRM#893: la clave de IA se prueba contra Anthropic, sin gastar tokens.
      let clave;
      try {
        clave = decrypt(row.encrypted_value, row.iv, row.auth_tag);
      } catch (err) {
        await model.recordTestResult(id, 'failed');
        return res.json({ success: true, data: { result: 'failed', message: `Decrypt fallo: ${err.message}` } });
      }
      const r = await probarClaveDeIA(clave);
      await model.recordTestResult(id, r.result);
      return res.json({ success: true, data: r });
    }

    if (row.service === 'google_analytics') {
      // CRM#55: la cuenta de servicio contra la propiedad de GA4 (un informe de ayer).
      let valor;
      try {
        valor = decrypt(row.encrypted_value, row.iv, row.auth_tag);
      } catch (err) {
        await model.recordTestResult(id, 'failed');
        return res.json({ success: true, data: { result: 'failed', message: `Decrypt fallo: ${err.message}` } });
      }
      const r = await probarCredencialGA4(valor);
      await model.recordTestResult(id, r.result);
      return res.json({ success: true, data: r });
    }

    if (row.service === 'gsc') {
      // CRM#36: la cuenta de servicio contra la propiedad de Search Console (los clics de una semana).
      let valor;
      try {
        valor = decrypt(row.encrypted_value, row.iv, row.auth_tag);
      } catch (err) {
        await model.recordTestResult(id, 'failed');
        return res.json({ success: true, data: { result: 'failed', message: `Decrypt fallo: ${err.message}` } });
      }
      const r = await probarCredencialGSC(valor, row.gsc_property);
      await model.recordTestResult(id, r.result);
      return res.json({ success: true, data: r });
    }

    // Resto de servicios: stub (no prueba la clave contra su servicio).
    await model.recordTestResult(id, 'ok');
    res.json({ success: true, data: { result: 'ok', message: 'Credencial decrypted correctamente. Test real disponible solo para google_ads (F2-014).' } });
  } catch (err) {
    if (err.message?.includes('ENCRYPTION_KEY')) throw err;
    try { await model.recordTestResult(id, 'failed'); } catch {}
    next(err);
  }
}
