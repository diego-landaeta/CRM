import crypto from 'crypto';
import { AppError } from '../../shared/utils/AppError.js';
import { logger } from '../../shared/utils/logger.js';
import { packToken, unpackToken } from '../meta-ads/meta-ads.service.js';
import { appEnUso } from '../meta-ads/meta-app.config.js';
import { createFromExternalWebhook } from '../leads/lead.service.js';
import { createInteraction } from '../leads/lead.model.js';
import * as model from './instagram.model.js';
import * as ig from './instagram.client.js';
import { buscarRegla, decidirMensaje, normalizar, trocear } from './instagram.flow.js';

const DIA_MS = 24 * 60 * 60 * 1000;

// ── La puerta: la firma de Meta ─────────────────────────────────────────────

/**
 * Con qué secretos puede venir firmado. Con «Instagram Login», la app tiene DOS
 * parejas de ID y secreto (la de Meta y la de Instagram): valen las dos.
 */
async function secretos() {
  const { appSecret } = await appEnUso({ marcar: false });
  return [process.env.IG_APP_SECRET, appSecret].filter(Boolean);
}

export async function firmaValida(cuerpo, cabecera) {
  const recibida = Buffer.from(String(cabecera || ''));
  let ok = false;
  for (const s of await secretos()) {
    const buena = Buffer.from(`sha256=${crypto.createHmac('sha256', s).update(cuerpo).digest('hex')}`);
    if (buena.length === recibida.length && crypto.timingSafeEqual(buena, recibida)) ok = true;
  }
  return ok;
}

export function verificacionValida(q) {
  const esperado = process.env.IG_WEBHOOK_VERIFY_TOKEN;
  return !!esperado && q['hub.mode'] === 'subscribe' && q['hub.verify_token'] === esperado;
}

// ── Recibir: se guarda, se contesta 200 y se procesa después ────────────────

/** Un envío de Meta trae varios avisos: cada uno, con el id que lo hace único. */
export function separar(payload) {
  if (payload?.object !== 'instagram') return [];
  const out = [];
  for (const entry of payload.entry || []) {
    const cuenta = String(entry.id || '');
    for (const m of entry.messaging || []) {
      if (m.message?.mid) out.push({ id: `dm:${m.message.mid}`, aviso: { tipo: 'dm', cuenta, dato: m } });
    }
    for (const c of entry.changes || []) {
      if (c.field === 'comments' && c.value?.id) {
        out.push({ id: `comment:${c.value.id}`, aviso: { tipo: 'comment', cuenta, dato: c.value } });
      }
    }
  }
  return out;
}

export async function recibir(payload) {
  const ids = [];
  for (const { id, aviso } of separar(payload)) {
    const fila = await model.guardarAviso(id, aviso);
    if (fila) ids.push(fila.id);
  }
  return ids;
}

export async function procesarAviso(id) {
  const fila = await model.cogerAviso(id);
  if (!fila) return;
  const { tipo, cuenta: igUserId, dato } = fila.payload;
  let cuenta = null;
  try {
    cuenta = await model.cuentaDeMeta(igUserId);
    if (!cuenta) return void await model.cerrarAviso(id, 'Cuenta no conectada');
    if (tipo === 'dm') await procesarMensaje(cuenta, dato);
    else await procesarComentario(cuenta, dato);
    await model.cerrarAviso(id, null, cuenta.project_id);
  } catch (err) {
    logger.warn({ err: err.message, avisoId: id }, 'Instagram: aviso con error');
    await model.cerrarAviso(id, err.message.slice(0, 500), cuenta?.project_id ?? null);
  }
}

// En orden y de uno en uno: quien escribe tres mensajes seguidos no recibe tres respuestas.
let cola = Promise.resolve();
export function encolar(ids) {
  for (const id of ids) {
    cola = cola.then(() => procesarAviso(id)).catch((err) => logger.error({ err: err.message }, 'Instagram: cola'));
  }
  return cola;
}

// ── Mensajes privados ───────────────────────────────────────────────────────

/** Se guarda ANTES de enviar: así se reconoce su eco aunque llegue antes que la respuesta. */
async function decir(conv, texto, mandar) {
  for (const parte of trocear(texto)) {
    const { id } = await model.prepararSaliente(conv.id, parte);
    try {
      const r = await mandar(parte);
      await model.cerrarSaliente(id, conv.id, { mid: r?.message_id || null });
    } catch (err) {
      await model.cerrarSaliente(id, conv.id, { error: err.message.slice(0, 500) });
      throw err;
    }
  }
}

async function procesarMensaje(cuenta, m) {
  const msg = m.message;
  if (msg.is_deleted || msg.is_unsupported) return;
  const texto = msg.text || (msg.attachments?.length ? '[adjunto]' : '');
  if (!texto) return;

  if (msg.is_echo) {
    // Un eco es algo que salió de la cuenta. Si no lo mandó el CRM, contestó una
    // persona desde la app de Instagram: el bot se calla.
    const conv = await model.abrirConversacion(cuenta, String(m.recipient.id));
    if (await model.esEcoNuestro(conv.id, msg.mid, texto)) return;
    await model.guardarHumano(conv.id, texto, msg.mid);
    await model.pasarAPersona(conv.id, cuenta.human_pause_hours ?? 24, 'eco');
    return;
  }

  let conv = await model.abrirConversacion(cuenta, String(m.sender.id));
  if (!(await model.guardarEntrante(conv.id, texto, msg.mid))) return;

  // Ya es prospecto: lo que escribe va a su historial, conteste quien conteste.
  if (conv.lead_id) await createInteraction(conv.lead_id, 'nota', `Instagram: ${texto}`.slice(0, 2000), null, null);
  if (!cuenta.active) return;

  const token = unpackToken(cuenta.access_token_cifrado);
  const d = decidirMensaje({
    paso: conv.step, pausada: conv.pausada, texto, reglas: await model.reglas(cuenta.id), config: cuenta,
  });
  if (!d.respuesta) return;
  if (d.paso !== conv.step && !(await model.cambiarPaso(conv.id, conv.step, d.paso))) return;

  if (d.entregar) {
    try {
      if (!conv.nombre) conv = await ponerPerfil(conv, token);
      await entregar(cuenta, conv, texto);
    } catch (err) {
      // Sin prospecto no se le dice «te paso con el equipo»: su próximo mensaje lo reintenta.
      await model.cambiarPaso(conv.id, d.paso, conv.step);
      throw err;
    }
  }
  await decir(conv, d.respuesta, (t) => ig.enviarMensaje(token, cuenta.ig_user_id, conv.igsid, t));
}

async function ponerPerfil(conv, token) {
  try {
    return { ...conv, ...(await model.ponerNombre(conv.id, await ig.perfil(token, conv.igsid))) };
  } catch (err) {
    logger.warn({ err: err.message }, 'Instagram: sin el nombre de la persona');
    return conv;
  }
}

/** Prospecto del campus con el reparto y el aviso de siempre (los hace `createFromExternalWebhook`). */
async function entregar(cuenta, conv, texto) {
  if (conv.lead_id) return;
  const usuario = conv.username ? `@${conv.username}` : null;
  const r = await createFromExternalWebhook(cuenta.project_id, {
    nombre: conv.nombre || usuario || 'Contacto de Instagram',
    canal: 'instagram',
    notas: `Escribe por Instagram${usuario ? ` (${usuario})` : ''} a @${cuenta.username || cuenta.ig_user_id}. Busca: ${texto}`.slice(0, 2000),
    custom_fields: usuario ? { instagram: usuario } : null,
    idempotency_key: `ig-${cuenta.id}-${conv.igsid}`,
  });
  await model.ponerProspecto(conv.id, r.lead_id, r.responsable_id);
  await model.apuntarOrigen(r.lead_id, conv.igsid, cuenta.id);
}

// ── Comentarios ─────────────────────────────────────────────────────────────

async function procesarComentario(cuenta, v) {
  if (!cuenta.active) return;
  const username = v.from?.username || v.username || null;
  const propio = String(v.from?.id || '') === cuenta.ig_user_id || (!!username && username === cuenta.username);
  const regla = propio ? null : buscarRegla(await model.reglas(cuenta.id), v.text, 'comment');
  const nuevo = await model.guardarComentario(cuenta, {
    id: String(v.id), mediaId: v.media?.id || null, parentId: v.parent_id || null,
    fromId: v.from?.id || null, username, text: v.text || null, ignorar: !regla,
  });
  if (!nuevo || !regla) return;

  const token = unpackToken(cuenta.access_token_cifrado);
  const hecho = {};
  try {
    // Una sola respuesta privada por comentario: si no cabe en un mensaje, va lo primero.
    const [texto] = trocear(regla.private_message);
    const r = await ig.responderEnPrivado(token, cuenta.ig_user_id, String(v.id), texto);
    hecho.privada = texto;
    const conv = await model.abrirConversacion(cuenta, String(r.recipient_id || v.from?.id), username);
    const { id } = await model.prepararSaliente(conv.id, texto);
    await model.cerrarSaliente(id, conv.id, { mid: r.message_id || null });
    await model.cambiarPaso(conv.id, 'nuevo', 'preguntado');
    if (regla.public_reply) {
      hecho.publicaId = (await ig.responderEnPublico(token, String(v.id), regla.public_reply)).id || null;
      hecho.publica = regla.public_reply;
    }
    await model.cerrarComentario(String(v.id), hecho);
  } catch (err) {
    await model.cerrarComentario(String(v.id), { ...hecho, error: err.message.slice(0, 500) });
    throw err;
  }
}

/**
 * Leer los comentarios cada pocos minutos. Meta solo AVISA de los comentarios a
 * las apps con «acceso avanzado» (su revisión); leer los de una cuenta propia no
 * lo pide. Cuando avise, esto no estorba: cada comentario se atiende una vez.
 */
export async function repasarComentarios({ ahora = Date.now() } = {}) {
  let atendidos = 0;
  for (const cuenta of await model.cuentasActivas()) {
    try {
      const reglas = await model.reglas(cuenta.id);
      if (!reglas.some((r) => r.active && r.applies_to !== 'dm')) continue;
      const token = unpackToken(cuenta.access_token_cifrado);
      const desde = Math.max(new Date(cuenta.activated_at || ahora).getTime(), ahora - 6 * DIA_MS);
      for (const media of await ig.ultimasPublicaciones(token, cuenta.ig_user_id)) {
        if (!media.comments_count) continue;
        for (const c of await ig.comentariosDe(token, media.id)) {
          if (new Date(c.timestamp).getTime() < desde) continue;
          const fila = await model.guardarAviso(`comment:${c.id}`,
            { tipo: 'comment', cuenta: cuenta.ig_user_id, dato: { ...c, media: { id: media.id } } });
          if (fila) { await encolar([fila.id]); atendidos += 1; }
        }
      }
    } catch (err) {
      logger.warn({ err: err.message, cuentaId: cuenta.id }, 'Instagram: no se pudieron leer los comentarios');
    }
  }
  return { atendidos };
}

export async function vuelta() {
  const pendientes = await model.avisosSinCoger();
  await encolar(pendientes.map((a) => a.id));
  return { recuperados: pendientes.length, ...(await repasarComentarios()) };
}

// ── La pantalla ─────────────────────────────────────────────────────────────

export async function conectar({ projectId, token, userId }) {
  const { igUserId, username } = await ig.quienSoy(token);
  if (!igUserId) throw new AppError('Instagram no dice de qué cuenta es ese token', 400, 'INSTAGRAM_ERROR');
  let webhookError = null;
  try { await ig.suscribir(token, igUserId); } catch (err) { webhookError = err.message.slice(0, 500); }
  const id = await model.guardarCuenta({
    projectId, igUserId, username, tokenCifrado: packToken(token), webhookError, userId,
    // Los tokens largos de Instagram duran 60 días; la tarea diaria los renueva (#471).
    expiresAt: new Date(Date.now() + 60 * DIA_MS),
  });
  if (!id) throw new AppError('Esa cuenta de Instagram ya está conectada a otro campus', 409, 'YA_CONECTADA');
  return model.cuenta(id);
}

export async function activar(cuenta, active) {
  if (active && !(await model.reglas(cuenta.id)).some((r) => r.active)) {
    throw new AppError('Pon al menos una palabra clave antes de encenderla', 400, 'SIN_PALABRAS');
  }
  await model.activar(cuenta.id, active);
  return model.cuenta(cuenta.id);
}

export async function guardarRegla(cuenta, datos, userId) {
  const keyword = normalizar(datos.keyword);
  if (!keyword) throw new AppError('La palabra clave tiene que llevar letras o números', 400, 'VALIDATION_ERROR');
  return model.guardarRegla(cuenta.id, { ...datos, keyword }, userId);
}

/** El chat de prueba: lo mismo que contestaría, sin enviar ni guardar nada. */
export async function probar(cuenta, { texto, paso, donde }) {
  const reglas = await model.reglas(cuenta.id);
  if (donde === 'comment') {
    const r = buscarRegla(reglas, texto, 'comment');
    return { respuesta: r?.private_message || null, publica: r?.public_reply || null, paso: r ? 'preguntado' : paso, entregar: false };
  }
  return decidirMensaje({ paso, texto, reglas, config: cuenta });
}
