// Las llamadas a la Instagram API with Unified Login (graph.facebook.com): la única que
// Meta da a las apps nuevas. El token es de un usuario del sistema y no caduca; `/me` es
// ese usuario, no la cuenta de Instagram.
//
// El token va en la cabecera, nunca en la dirección, y ni él ni el cuerpo se
// registran. Un fallo es un AppError con lo que dijo Meta.
import { AppError } from '../../shared/utils/AppError.js';
import { logger } from '../../shared/utils/logger.js';

const BASE = () => `https://graph.facebook.com/${process.env.IG_GRAPH_VERSION || 'v27.0'}`;
const ESPERA_MS = 15_000;
export const CAMPOS_DE_AVISOS = ['messages', 'comments'];

async function llamar(camino, { token, metodo = 'GET', params = {}, cuerpo } = {}) {
  const url = new URL(`${BASE()}${camino}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  let res;
  try {
    res = await fetch(url, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
      signal: AbortSignal.timeout(ESPERA_MS),
    });
  } catch {
    throw new AppError('Instagram no contesta', 502, 'INSTAGRAM_ERROR');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) {
    const e = data?.error || {};
    const mensaje = String(e.error_user_msg || e.message || `HTTP ${res.status}`).slice(0, 400);
    throw new AppError(`Instagram: ${mensaje}`, 400, 'INSTAGRAM_ERROR');
  }
  return data;
}

/** A qué cuentas de Instagram da paso el token. Su `id` es el que llega en los avisos. */
export async function cuentasDelToken(token) {
  const d = await llamar('/me/assigned_instagram_accounts', { token, params: { fields: 'id,username' } });
  return (d.data || []).map((c) => ({ igUserId: String(c.id), username: c.username || null }));
}

/** Los avisos de la app entera: a qué dirección manda Meta lo de Instagram. `token` es «ID|secreto». */
export async function avisosDeLaApp(appId, token) {
  const d = await llamar(`/${appId}/subscriptions`, { token });
  const s = (d.data || []).find((x) => x.object === 'instagram' && x.active !== false);
  return s ? { direccion: s.callback_url || null, campos: (s.fields || []).map((f) => f.name || f) } : null;
}
export const ponerAvisosDeLaApp = (appId, token, { direccion, frase }) => llamar(`/${appId}/subscriptions`, {
  token, metodo: 'POST', cuerpo: { object: 'instagram', callback_url: direccion, verify_token: frase, fields: CAMPOS_DE_AVISOS.join(',') },
});

export const suscribir = (token, igUserId) => llamar(`/${igUserId}/subscribed_apps`, {
  token, metodo: 'POST', params: { subscribed_fields: 'messages,comments' },
});

export const enviarMensaje = (token, igUserId, igsid, text) => llamar(`/${igUserId}/messages`, {
  token, metodo: 'POST', cuerpo: { recipient: { id: igsid }, message: { text } },
});

/** Uno por comentario y hasta 7 días después (regla de Meta). */
export const responderEnPrivado = (token, igUserId, commentId, text) => llamar(`/${igUserId}/messages`, {
  token, metodo: 'POST', cuerpo: { recipient: { comment_id: commentId }, message: { text } },
});

export const responderEnPublico = (token, commentId, message) => llamar(`/${commentId}/replies`, {
  token, metodo: 'POST', cuerpo: { message },
});

export const perfil = (token, igsid) => llamar(`/${igsid}`, { token, params: { fields: 'name,username' } });

/** Todas las páginas de una lista, de 50 en 50, con un tope. */
async function paginas(camino, token, fields, tope) {
  const out = [];
  let after = null;
  for (let i = 0; i < tope; i += 1) {
    const d = await llamar(camino, { token, params: { fields, limit: '50', ...(after ? { after } : {}) } });
    out.push(...(d.data || []));
    after = d.paging?.next ? d.paging.cursors?.after : null;
    if (!after) return out;
  }
  logger.warn({ camino, leidos: out.length }, 'Instagram: hay más de lo que se lee en una vuelta');
  return out;
}

/** Las 100 últimas publicaciones. */
export const ultimasPublicaciones = (token, igUserId) => paginas(`/${igUserId}/media`, token, 'id,comments_count', 2);

/** Hasta 1.000 comentarios de una publicación. */
export const comentariosDe = (token, mediaId) => paginas(`/${mediaId}/comments`, token, 'id,text,timestamp,from,username', 20);
