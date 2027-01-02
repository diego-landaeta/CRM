import crypto from 'crypto';
import { AppError } from '../../shared/utils/AppError.js';
import { logger } from '../../shared/utils/logger.js';
import { packToken, unpackToken } from '../meta-ads/meta-ads.service.js';
import { appEnUso } from '../meta-ads/meta-app.config.js';
import { createFromExternalWebhook } from '../leads/lead.service.js';
import { createInteraction } from '../leads/lead.model.js';
import * as model from './instagram.model.js';
import * as ig from './instagram.client.js';
import { notifyUsers } from '../notifications/notifications.service.js';
import { quienPuedeReconectar } from '../../jobs/metaTokensScheduler.js';
import { buscarRegla, decidirMensaje, normalizar, queNoCuenta, sinPalabraSola, trocear } from './instagram.flow.js';

const DIA_MS = 24 * 60 * 60 * 1000;

// ── La puerta: la firma de Meta ─────────────────────────────────────────────

/**
 * Con qué secretos puede venir firmado: el de la app de Instagram (`.env`) y el de la
 * app de Meta Ads de la pantalla, por si son la misma.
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

/** La frase de la dirección sale del secreto de la app: nadie la inventa ni la copia. */
const fraseDe = (secreto) => crypto.createHmac('sha256', secreto).update('instagram:webhook').digest('hex');

/** Vale la del `.env`, si la hay, y la que sale de la app puesta en la pantalla. */
export async function verificacionValida(q) {
  const dada = q['hub.verify_token'];
  if (q['hub.mode'] !== 'subscribe' || typeof dada !== 'string' || !dada) return false;
  return [process.env.IG_WEBHOOK_VERIFY_TOKEN, ...(await secretos()).map(fraseDe)].filter(Boolean).includes(dada);
}

// ── Los avisos de la app: a qué dirección los manda Meta ────────────────────

const direccionDeAvisos = () => {
  const base = String(process.env.CRM_BASE_URL || '').trim().replace(/\/+$/, '');
  return base ? `${base}/api/instagram/webhook` : null;
};

/** `estado`: sin_app · sin_poner · otra (van a otro sitio) · incompletos · bien · error. */
export async function avisos() {
  const direccion = direccionDeAvisos();
  const { appId, appSecret } = await appEnUso({ marcar: false });
  if (!appId) return { estado: 'sin_app', direccion };
  try {
    const hay = await ig.avisosDeLaApp(appId, `${appId}|${appSecret}`);
    if (!hay) return { estado: 'sin_poner', direccion };
    if (hay.direccion !== direccion) return { estado: 'otra', direccion, van_a: hay.direccion };
    return { estado: ig.CAMPOS_DE_AVISOS.every((c) => hay.campos.includes(c)) ? 'bien' : 'incompletos', direccion };
  } catch (err) {
    return { estado: 'error', direccion, detalle: err.message };
  }
}

/**
 * Meta guarda UNA dirección por app: ponerla aquí quita la que hubiera. Si es la de
 * otro sitio (pruebas y producción con la misma app), hay que decirlo: `cambiar`.
 */
export async function ponerAvisos({ cambiar = false } = {}) {
  const direccion = direccionDeAvisos();
  if (!direccion?.startsWith('https://')) throw new AppError('Este CRM no tiene una dirección pública a la que Meta pueda avisar.', 400, 'SIN_DIRECCION');
  const { appId, appSecret } = await appEnUso({ marcar: false });
  if (!appId) throw new AppError('Primero pon la app de Meta: su ID y su secreto.', 400, 'SIN_APP');
  const ahora = await avisos();
  if (ahora.estado === 'error') throw new AppError(ahora.detalle, 400, 'INSTAGRAM_ERROR');
  if (ahora.estado === 'otra' && !cambiar) throw new AppError(`Los avisos de esa app van ahora a ${ahora.van_a}.`, 409, 'VAN_A_OTRO_SITIO');
  await ig.ponerAvisosDeLaApp(appId, `${appId}|${appSecret}`, { direccion, frase: fraseDe(appSecret) });
  return avisos();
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
      // Según el ejemplo de Meta, el id del comentario llega como `id` o como `comment_id`.
      const comentarioId = c.value?.comment_id || c.value?.id;
      if (c.field === 'comments' && comentarioId) {
        out.push({ id: `comment:${comentarioId}`, aviso: { tipo: 'comment', cuenta, dato: { ...c.value, id: comentarioId } } });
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

// En orden y de uno en uno: así dos avisos de la misma persona no se pisan.
let cola = Promise.resolve();
function enFila(tarea) {
  cola = cola.then(tarea).catch((err) => logger.error({ err: err.message }, 'Instagram: cola'));
  return cola;
}
export function encolar(ids) {
  for (const id of ids) enFila(() => procesarAviso(id));
  return cola;
}

/** Vuelve a mirar la conversación cuando le toque. Si el servidor se reinicia, lo hace la tarea de cada 5 minutos. */
function programar(convId, segundos) {
  setTimeout(() => enFila(() => atender(convId)), segundos * 1000 + 200).unref();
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
    await model.pausar(conv.id, cuenta.human_pause_hours ?? 24, 'eco');
    return;
  }

  const conv = await model.abrirConversacion(cuenta, String(m.sender.id));
  const espera = cuenta.active ? cuenta.debounce_seconds ?? 10 : null;
  if (!(await model.guardarEntrante(conv.id, texto, msg.mid, espera))) return;

  // Ya es prospecto: lo que escribe va a su historial, conteste quien conteste.
  if (conv.lead_id) await alHistorial(conv.lead_id, `Instagram: ${texto}`);
  if (espera === 0) await atender(conv.id);
  else if (espera) programar(conv.id, espera);
}

/** Una nota que no se puede guardar no deja a la persona sin respuesta. */
async function alHistorial(leadId, nota) {
  try {
    await createInteraction(leadId, 'nota', nota.slice(0, 2000), null, null);
  } catch (err) {
    logger.warn({ err: err.message, leadId }, 'Instagram: sin apuntar en el historial');
  }
}

/** Contesta de una vez a todo lo que ha escrito desde la última. */
export async function atender(convId) {
  let conv = await model.cogerPendiente(convId);
  if (!conv) return; // escribió algo más: le toca después
  const pendientes = await model.sinAtender(conv);
  const hasta = pendientes.at(-1)?.id ?? conv.handled_up_to;
  const cuenta = await model.cuentaConToken(conv.ig_account_id);
  if (!pendientes.length || !cuenta?.active) return void await model.atendido(conv.id, hasta);

  const reglas = await model.reglas(cuenta.id);
  // Una pregunta de hace días ya no se está contestando: lo que escriba es otra cosa.
  const paso = conv.step === 'preguntado' && conv.caducada ? (conv.lead_id ? 'entregado' : 'nuevo') : conv.step;
  const d = decidirMensaje({
    paso, pausada: conv.pausada, textos: pendientes.map((p) => p.text), reglas, config: cuenta, empezo: conv.started_with,
  });
  const token = unpackToken(cuenta.access_token_cifrado);
  // Desde el primer mensaje: sin su nombre, en la lista no se sabe a quién buscar en Instagram.
  if (!conv.username || (d.entregar && !conv.nombre)) conv = await ponerPerfil(conv, token);

  if (d.entregar) {
    const busca = sinPalabraSola(await model.dichoHoy(conv.id), queNoCuenta(reglas, conv.started_with)).join(' / ')
      || pendientes.map((p) => p.text).join(' / ');
    try {
      await entregar(cuenta, conv, busca);
    } catch (err) {
      // Sin prospecto no se le dice «te paso con el equipo».
      return void await reintentarAlta(cuenta, conv, busca, hasta, err);
    }
    await model.altaCreada(conv.id);
  }
  // Se da por atendido ANTES de escribirle: si algo se corta, no recibe dos veces lo mismo.
  if (d.paso !== conv.step) await model.cambiarPaso(conv.id, conv.step, d.paso);
  if (d.paso === 'preguntado' && d.respuesta) await model.empezoCon(conv.id, d.palabra);
  if (d.entregar) await model.pausar(conv.id, cuenta.human_pause_hours ?? 24, 'handoff');
  await model.atendido(conv.id, hasta);
  if (d.avisar && conv.lead_id && !(await model.yaAvisada(conv.id))) {
    await avisarDeQueVuelve(cuenta, conv, `Escribe: ${pendientes.map((p) => p.text).join(' / ')}`, { escribe: String(conv.id) });
  }
  if (d.respuesta) await decir(conv, d.respuesta, (t) => ig.enviarMensaje(token, cuenta.ig_user_id, conv.igsid, t));
}

// Segundos hasta cada reintento del alta. Después se avisa a quien lleva la cuenta.
const REINTENTOS = [60, 300];

async function reintentarAlta(cuenta, conv, busca, hasta, err) {
  const error = err.message.slice(0, 500);
  logger.warn({ err: error, convId: conv.id, intento: conv.lead_attempts + 1 }, 'Instagram: no se pudo crear el prospecto');
  const espera = REINTENTOS[conv.lead_attempts];
  if (espera) {
    await model.altaFallida(conv.id, error, espera);
    return programar(conv.id, espera);
  }
  // Se queda en «preguntado»: si vuelve a escribir, se intenta otra vez.
  await model.atendido(conv.id, hasta);
  await model.altaAbandonada(conv.id, error);
  await avisar((await quienPuedeReconectar(cuenta.project_id)).map((u) => u.id), {
    type: 'instagram_sin_prospecto',
    title: `Instagram: ${quien(conv)} no ha entrado como prospecto`,
    message: `Escribió a @${cuenta.username || cuenta.ig_user_id} y el CRM no ha podido crear su ficha. Contéstale desde Instagram y créala a mano. Busca: ${busca}`.slice(0, 1000),
    link_path: '/instagram',
    metadata: { project_id: cuenta.project_id, conversation_id: conv.id },
  });
}

const quien = (conv) => conv.nombre || (conv.username ? `@${conv.username}` : 'una persona');

/** `notifyUsers` sin destinatarios avisa a TODOS los admin, también de otros campus: sin nadie, no se llama. */
const avisar = (ids, aviso) => (ids.length ? notifyUsers({ targetUserIds: ids, ...aviso }) : null);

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
  if (conv.lead_id) return void await avisarDeQueVuelve(cuenta, conv, `Busca: ${texto}`);
  const usuario = conv.username ? `@${conv.username}` : null;
  const r = await createFromExternalWebhook(cuenta.project_id, {
    nombre: conv.nombre || usuario || 'Contacto de Instagram',
    canal: 'instagram',
    notas: `Escribe por Instagram${usuario ? ` (${usuario})` : ''} a @${cuenta.username || cuenta.ig_user_id}. Busca: ${texto}`.slice(0, 2000),
    custom_fields: usuario ? { instagram: usuario } : null,
    idempotency_key: `ig-${cuenta.id}-${conv.igsid}`,
  });
  // El origen, antes: si falla, el reintento repite todo (el alta devuelve la misma ficha).
  // En el último, la ficha ya está: se sigue sin el origen, en vez de pedir que la creen a mano.
  try {
    await model.apuntarOrigen(r.lead_id, conv.igsid, cuenta.id);
  } catch (err) {
    if (conv.lead_attempts < REINTENTOS.length) throw err;
    logger.warn({ err: err.message, leadId: r.lead_id }, 'Instagram: ficha creada sin apuntar su origen');
  }
  await model.ponerProspecto(conv.id, r.lead_id, r.responsable_id);
}

/** Ya tenía ficha: no se crea otra, se avisa a quien la lleva. */
async function avisarDeQueVuelve(cuenta, conv, detalle, extra = {}) {
  const responsable = await model.responsableDe(conv.lead_id);
  await avisar(responsable ? [responsable] : (await quienPuedeReconectar(cuenta.project_id)).map((u) => u.id), {
    type: 'instagram_vuelve',
    title: `Instagram: ${quien(conv)} vuelve a escribir`,
    // Primero qué hacer: la campana recorta los mensajes largos.
    message: `Contéstale desde Instagram${conv.username ? ` (@${conv.username})` : ''}. ${detalle}`.slice(0, 1000),
    link_path: `/prospectos/${conv.lead_id}`,
    metadata: { project_id: cuenta.project_id, lead_id: conv.lead_id, ...extra },
  });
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

  // Si ya la lleva una persona, el bot no se mete: queda en su ficha y se avisa.
  const ya = await model.buscarConversacion(cuenta.id, v.from?.id ? String(v.from.id) : null, username);
  if (ya?.pausada) {
    if (ya.lead_id) {
      await alHistorial(ya.lead_id, `Comentario en Instagram: ${v.text}`);
      await avisarDeQueVuelve(cuenta, ya, `Ha comentado en una publicación: ${v.text}`);
    }
    return;
  }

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
    await model.preguntada(conv.id, regla.keyword);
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
// Cuántos comentarios tenía cada publicación la última vez: si no ha cambiado, no se
// vuelve a leer (una vez por hora sí, por si borraron uno y pusieron otro).
const leidas = new Map();
const HORA_MS = 60 * 60 * 1000;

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
        const clave = `${cuenta.id}:${media.id}`;
        const antes = leidas.get(clave);
        if (antes?.cuantos === media.comments_count && antes.hasta > ahora) continue;
        for (const c of await ig.comentariosDe(token, media.id)) {
          if (new Date(c.timestamp).getTime() < desde) continue;
          const fila = await model.guardarAviso(`comment:${c.id}`,
            { tipo: 'comment', cuenta: cuenta.ig_user_id, dato: { ...c, media: { id: media.id } } });
          if (fila) { await encolar([fila.id]); atendidos += 1; }
        }
        leidas.set(clave, { cuantos: media.comments_count, hasta: ahora + HORA_MS });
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
  const porAtender = await model.porAtender();
  for (const c of porAtender) await enFila(() => atender(c.id));
  return { recuperados: pendientes.length + porAtender.length, ...(await repasarComentarios()) };
}

// ── La pantalla ─────────────────────────────────────────────────────────────

export async function conectar({ projectId, token, userId }) {
  let cuentas;
  try {
    cuentas = await ig.cuentasDelToken(token);
  } catch (err) {
    logger.warn({ err: err.message, projectId }, 'Instagram: token rechazado al conectar');
    if (err.statusCode === 502) throw err; // no contesta: no es culpa del token
    throw new AppError('Instagram no acepta ese token. Genera otro en la app de Meta y pégalo entero.', 400, 'INSTAGRAM_ERROR');
  }
  if (!cuentas.length) throw new AppError('Ese token no da paso a ninguna cuenta de Instagram. Genera otro y elige la del campus.', 400, 'INSTAGRAM_ERROR');
  // Con varias no se sabe cuál es la del campus, y el token de un campus no debe abrir las de otros.
  if (cuentas.length > 1) {
    const cuales = cuentas.map((c) => (c.username ? `@${c.username}` : c.igUserId)).join(', ');
    throw new AppError(`Ese token da paso a varias cuentas (${cuales}). Genera otro eligiendo solo la de este campus.`, 400, 'VARIAS_CUENTAS');
  }
  const [{ igUserId, username }] = cuentas;
  let webhookError = null;
  try { await ig.suscribir(token, igUserId); } catch (err) { webhookError = err.message.slice(0, 500); }
  const id = await model.guardarCuenta({
    projectId, igUserId, username, tokenCifrado: packToken(token), webhookError, userId,
    expiresAt: null, // no caduca; la tarea diaria mira que siga valiendo (#471)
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
  // Sin id es una palabra NUEVA: si ya estaba, guardarla pisaría sin avisar el mensaje de la otra.
  const igual = (await model.reglas(cuenta.id)).find((r) => r.keyword === keyword);
  if (igual && Number(igual.id) !== datos.id) {
    throw new AppError(`La palabra «${keyword}» ya está puesta. Edítala con el lápiz.`, 409, 'DUPLICATE');
  }
  const regla = await model.guardarRegla(cuenta.id, { ...datos, keyword }, userId);
  return { ...regla, cuenta_apagada: await apagarSinPalabras(cuenta) };
}

export async function borrarRegla(cuenta, reglaId) {
  await model.borrarRegla(cuenta.id, reglaId);
  return { ok: true, cuenta_apagada: await apagarSinPalabras(cuenta) };
}

/** Sin ninguna palabra encendida no hay nada que contestar: se apaga y se dice. */
async function apagarSinPalabras(cuenta) {
  if (!cuenta.active || (await model.reglas(cuenta.id)).some((r) => r.active)) return false;
  await model.activar(cuenta.id, false);
  return true;
}

/** El chat de prueba: lo mismo que contestaría, sin enviar ni guardar nada. */
export async function probar(cuenta, { texto, paso, donde, palabra }) {
  const reglas = await model.reglas(cuenta.id);
  if (donde === 'comment') {
    const r = buscarRegla(reglas, texto, 'comment');
    return { respuesta: r?.private_message || null, publica: r?.public_reply || null, paso: r ? 'preguntado' : paso, entregar: false, palabra: r?.keyword || null };
  }
  return decidirMensaje({ paso, textos: [texto], reglas, config: cuenta, empezo: palabra });
}
