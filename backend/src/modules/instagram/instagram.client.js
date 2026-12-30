// Las llamadas a la Instagram API with Instagram Login (graph.instagram.com).
//
// El token va en la cabecera, nunca en la dirección, y ni él ni el cuerpo se
// registran. Un fallo es un AppError con lo que dijo Meta.
import { AppError } from '../../shared/utils/AppError.js';

const BASE = () => `https://graph.instagram.com/${process.env.IG_GRAPH_VERSION || 'v25.0'}`;
const ESPERA_MS = 15_000;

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

/** De quién es el token. `user_id` es el id que llega en los avisos. */
export async function quienSoy(token) {
  const d = await llamar('/me', { token, params: { fields: 'user_id,username' } });
  const fila = Array.isArray(d.data) ? d.data[0] : d;
  return { igUserId: String(fila?.user_id || ''), username: fila?.username || null };
}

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

export async function ultimasPublicaciones(token, igUserId) {
  return (await llamar(`/${igUserId}/media`, { token, params: { fields: 'id,comments_count', limit: '15' } })).data || [];
}

export async function comentariosDe(token, mediaId) {
  return (await llamar(`/${mediaId}/comments`, {
    token, params: { fields: 'id,text,timestamp,from,username', limit: '50' },
  })).data || [];
}
