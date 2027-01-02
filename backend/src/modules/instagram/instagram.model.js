import { query } from '../../shared/config/db.js';

const uno = async (sql, p) => (await query(sql, p)).rows[0] || null;
const todos = async (sql, p) => (await query(sql, p)).rows;

// ── Cuentas (el token nunca sale de aquí hacia la pantalla) ─────────────────
const CAMPOS = `a.id, a.project_id, a.ig_user_id, a.username, a.active, a.activated_at,
  a.token_expires_at, a.token_error, a.webhook_error, c.welcome_message, c.welcome_enabled, c.handoff_message,
  c.human_pause_hours, c.debounce_seconds`;

export const listarCuentas = (projectId) => todos(
  `SELECT ${CAMPOS} FROM ig_accounts a LEFT JOIN ig_bot_config c ON c.ig_account_id = a.id
    WHERE a.project_id = $1 ORDER BY a.id`, [projectId]);

export const cuenta = (id) => uno(
  `SELECT ${CAMPOS} FROM ig_accounts a LEFT JOIN ig_bot_config c ON c.ig_account_id = a.id WHERE a.id = $1`, [id]);

export const cuentaDeMeta = (igUserId) => uno(
  `SELECT ${CAMPOS}, a.access_token_cifrado FROM ig_accounts a LEFT JOIN ig_bot_config c ON c.ig_account_id = a.id
    WHERE a.ig_user_id = $1`, [igUserId]);

export const cuentaConToken = (id) => uno(
  `SELECT ${CAMPOS}, a.access_token_cifrado FROM ig_accounts a LEFT JOIN ig_bot_config c ON c.ig_account_id = a.id
    WHERE a.id = $1`, [id]);

export const cuentasActivas = () => todos(
  `SELECT ${CAMPOS}, a.access_token_cifrado FROM ig_accounts a LEFT JOIN ig_bot_config c ON c.ig_account_id = a.id
    WHERE a.active AND a.access_token_cifrado IS NOT NULL ORDER BY a.id`);

export async function guardarCuenta({ projectId, igUserId, username, tokenCifrado, expiresAt, webhookError, userId }) {
  const fila = await uno(
    `INSERT INTO ig_accounts (project_id, ig_user_id, username, access_token_cifrado, token_expires_at,
                              token_refreshed_at, webhook_error, connected_by)
     VALUES ($1, $2, $3, $4, $5, NOW(), $6, $7)
     ON CONFLICT (ig_user_id) DO UPDATE SET username = EXCLUDED.username,
       access_token_cifrado = EXCLUDED.access_token_cifrado, token_expires_at = EXCLUDED.token_expires_at,
       token_refreshed_at = NOW(), token_error = NULL, webhook_error = EXCLUDED.webhook_error,
       connected_by = EXCLUDED.connected_by, updated_at = NOW()
     WHERE ig_accounts.project_id = EXCLUDED.project_id
     RETURNING id`,
    [projectId, igUserId, username, tokenCifrado, expiresAt, webhookError, userId]);
  if (fila) await query(`INSERT INTO ig_bot_config (ig_account_id) VALUES ($1) ON CONFLICT DO NOTHING`, [fila.id]);
  return fila?.id ?? null;
}

export const activar = (id, active) => query(
  `UPDATE ig_accounts SET active = $2, updated_at = NOW(),
          activated_at = CASE WHEN $2 AND NOT active THEN NOW() ELSE activated_at END
    WHERE id = $1`, [id, active]);

export const guardarTextos = (id, { welcome_message, handoff_message, welcome_enabled }, userId) => query(
  `INSERT INTO ig_bot_config (ig_account_id, welcome_message, handoff_message, updated_by, welcome_enabled) VALUES ($1, $2, $3, $4, $5)
   ON CONFLICT (ig_account_id) DO UPDATE SET welcome_message = EXCLUDED.welcome_message,
     handoff_message = EXCLUDED.handoff_message, updated_by = EXCLUDED.updated_by,
     welcome_enabled = EXCLUDED.welcome_enabled, updated_at = NOW()`,
  [id, welcome_message, handoff_message, userId, welcome_enabled]);

// ── Palabras clave ──────────────────────────────────────────────────────────
export const reglas = (accountId) => todos(
  `SELECT id, keyword, applies_to, private_message, public_reply, active
     FROM ig_keyword_rules WHERE ig_account_id = $1 ORDER BY keyword`, [accountId]);

export const guardarRegla = (accountId, r, userId) => uno(
  `INSERT INTO ig_keyword_rules (ig_account_id, keyword, applies_to, private_message, public_reply, active, updated_by)
   VALUES ($1, $2, $3, $4, $5, $6, $7)
   ON CONFLICT (ig_account_id, keyword) DO UPDATE SET applies_to = EXCLUDED.applies_to,
     private_message = EXCLUDED.private_message, public_reply = EXCLUDED.public_reply,
     active = EXCLUDED.active, updated_by = EXCLUDED.updated_by, updated_at = NOW()
   RETURNING id, keyword, applies_to, private_message, public_reply, active`,
  [accountId, r.keyword, r.applies_to, r.private_message, r.public_reply, r.active, userId]);

export const borrarRegla = (accountId, id) => query(
  `DELETE FROM ig_keyword_rules WHERE ig_account_id = $1 AND id = $2`, [accountId, id]);

// ── Avisos de Meta ──────────────────────────────────────────────────────────
export const guardarAviso = (eventId, payload) => uno(
  `INSERT INTO webhook_events (source, event_id, payload) VALUES ('instagram', $1, $2)
   ON CONFLICT (source, event_id) DO NOTHING RETURNING id`, [eventId, JSON.stringify(payload)]);

/** Coge el aviso para procesarlo. Una sola vez: repetirlo podría escribir dos veces a la persona. */
export const cogerAviso = (id) => uno(
  `UPDATE webhook_events SET attempts = attempts + 1 WHERE id = $1 AND processed_at IS NULL AND attempts = 0
   RETURNING payload`, [id]);

export const cerrarAviso = (id, error = null, projectId = null) => query(
  `UPDATE webhook_events SET processed_at = NOW(), error = $2, project_id = $3 WHERE id = $1`, [id, error, projectId]);

/** Los que se guardaron y no llegó a coger nadie (un reinicio a mitad). Más de 20 h: ya no se puede contestar. */
export const avisosSinCoger = () => todos(
  `SELECT id FROM webhook_events WHERE source = 'instagram' AND processed_at IS NULL AND attempts = 0
     AND received_at < NOW() - INTERVAL '1 minute' AND received_at > NOW() - INTERVAL '20 hours'
   ORDER BY received_at LIMIT 100`);

// ── Conversaciones ──────────────────────────────────────────────────────────
export const abrirConversacion = (c, igsid, username = null) => uno(
  `INSERT INTO ig_conversations (ig_account_id, project_id, igsid, username) VALUES ($1, $2, $3, $4)
   ON CONFLICT (ig_account_id, igsid) DO UPDATE SET username = COALESCE(EXCLUDED.username, ig_conversations.username),
     updated_at = NOW()
   RETURNING *, (paused_until IS NOT NULL AND paused_until > NOW()) AS pausada`,
  [c.id, c.project_id, igsid, username]);

export const ponerNombre = (id, { name, username }) => uno(
  `UPDATE ig_conversations SET nombre = COALESCE($2, nombre), username = COALESCE($3, username) WHERE id = $1 RETURNING *`,
  [id, name?.slice(0, 200) || null, username?.slice(0, 100) || null]);

/** Pasa de un paso a otro solo si sigue en el de antes: dos avisos a la vez no contestan los dos. */
export const cambiarPaso = async (id, de, a) => !!(await uno(
  `UPDATE ig_conversations SET step = $3, updated_at = NOW() WHERE id = $1 AND step = $2 RETURNING id`, [id, de, a]));

/** La lleva una persona: el bot se calla `horas`. El paso no cambia; por él se sabe si falta el prospecto. */
export const pausar = (id, horas, motivo) => query(
  `UPDATE ig_conversations SET paused_until = GREATEST(paused_until, NOW() + make_interval(hours => $2)), pause_reason = $3, updated_at = NOW()
    WHERE id = $1`, [id, horas, motivo]);

/** Se le acaba de preguntar qué busca (desde un comentario), viniera de donde viniera. */
export const preguntada = (id, palabra) => query(
  `UPDATE ig_conversations SET step = 'preguntado', started_with = $2, updated_at = NOW() WHERE id = $1`, [id, palabra]);

/** Con qué palabra ha empezado esta vez (nada = con la bienvenida). */
export const empezoCon = (id, palabra) => query(
  'UPDATE ig_conversations SET started_with = $2 WHERE id = $1', [id, palabra]);

/** Sin crearla. Por su id o, si Meta no lo da al leer los comentarios, por su usuario. */
export const buscarConversacion = (accountId, igsid, username) => uno(
  `SELECT *, (paused_until IS NOT NULL AND paused_until > NOW()) AS pausada FROM ig_conversations
    WHERE ig_account_id = $1 AND (igsid = $2 OR username = $3) ORDER BY (igsid = $2) DESC NULLS LAST LIMIT 1`,
  [accountId, igsid, username]);

export const ponerProspecto = (id, leadId, userId) => query(
  `UPDATE ig_conversations SET lead_id = $2, assigned_user_id = $3 WHERE id = $1`, [id, leadId, userId]);

/** Su gestora, si sigue activa y en ese campus. Las fichas cerradas no se reparten al dar de baja a alguien. */
export const responsableDe = async (leadId) => (await uno(
  `SELECT u.id FROM leads l JOIN users u ON u.id = l.responsable_id AND u.active
     JOIN user_projects up ON up.user_id = u.id AND up.project_id = l.project_id AND up.active
    WHERE l.id = $1 LIMIT 1`, [leadId]))?.id ?? null;

/** ¿Ya se avisó hoy de que esta persona había escrito? Un aviso al día, no uno por mensaje. */
export const yaAvisada = async (convId) => !!(await uno(
  `SELECT 1 FROM admin_notifications WHERE type = 'instagram_vuelve' AND metadata->>'escribe' = $1::text
     AND created_at > NOW() - INTERVAL '24 hours' LIMIT 1`, [convId]));

export const apuntarOrigen = (leadId, igsid, accountId) => query(
  `UPDATE lead_utms SET igsid = $2, ig_account_id = $3 WHERE lead_id = $1`, [leadId, igsid, accountId]);

/**
 * Guarda lo que escribe y, en la misma orden, cuándo toca atenderlo: `espera`
 * segundos después del ÚLTIMO mensaje. `espera: null` = la cuenta está apagada:
 * se da por visto, para no contestarlo al encenderla. Falso si ya estaba.
 */
export const guardarEntrante = async (convId, text, mid, espera) => !!(await uno(
  `WITH m AS (
     INSERT INTO ig_messages (conversation_id, role, text, mid) VALUES ($1, 'user', $2, $3)
     ON CONFLICT DO NOTHING RETURNING id)
   UPDATE ig_conversations v SET last_incoming_at = NOW(), updated_at = NOW(),
          reply_due_at = CASE WHEN $4::int IS NULL THEN v.reply_due_at 
                              -- Con el alta fallando se espera al reintento, por mucho que escriba.
                              WHEN v.lead_attempts > 0 THEN GREATEST(v.reply_due_at, NOW() + make_interval(secs => $4::int))
                              ELSE NOW() + make_interval(secs => $4::int) END,
          handled_up_to = CASE WHEN $4::int IS NULL THEN m.id ELSE v.handled_up_to END
     FROM m WHERE v.id = $1 RETURNING v.id`, [convId, text, mid, espera]));

// ── Lo que está por atender ─────────────────────────────────────────────────
/**
 * Coge la conversación si ya le toca. Le pone 5 minutos por delante en vez de
 * vaciarla: si el servidor se cae a mitad, la tarea la vuelve a coger.
 */
export const cogerPendiente = (id) => uno(
  `UPDATE ig_conversations SET reply_due_at = NOW() + INTERVAL '5 minutes' WHERE id = $1 AND reply_due_at <= NOW()
   RETURNING *, (paused_until IS NOT NULL AND paused_until > NOW()) AS pausada,
     (COALESCE(last_outgoing_at, created_at) < NOW() - INTERVAL '7 days') AS caducada`, [id]);

export const sinAtender = (conv) => todos(
  `SELECT id, text FROM ig_messages WHERE conversation_id = $1 AND role = 'user' AND id > $2 ORDER BY id`,
  [conv.id, conv.handled_up_to]);

/** Atendido hasta ese mensaje. Si mientras tanto llegó otro, su turno sigue en pie. */
export const atendido = (id, hasta) => query(
  `UPDATE ig_conversations SET handled_up_to = $2, lead_attempts = 0,
          reply_due_at = CASE WHEN EXISTS (SELECT 1 FROM ig_messages WHERE conversation_id = $1 AND role = 'user' AND id > $2)
                              THEN reply_due_at END
    WHERE id = $1`, [id, hasta]);

export const altaCreada = (id) => query('UPDATE ig_conversations SET lead_error = NULL WHERE id = $1', [id]);

/** El alta falló: se apunta y se vuelve a intentar dentro de `segundos`. */
export const altaFallida = (id, error, segundos) => query(
  `UPDATE ig_conversations SET lead_attempts = lead_attempts + 1, lead_error = $2,
          reply_due_at = NOW() + make_interval(secs => $3) WHERE id = $1`, [id, error, segundos]);

export const altaAbandonada = (id, error) => query(
  'UPDATE ig_conversations SET lead_error = $2 WHERE id = $1', [id, error]);

/** Las que se quedaron sin atender (un reinicio). Más de 20 h: ya no se les puede escribir. */
export const porAtender = () => todos(
  `SELECT id FROM ig_conversations WHERE reply_due_at < NOW() AND reply_due_at > NOW() - INTERVAL '20 hours'
    ORDER BY reply_due_at LIMIT 100`);

/** Lo que ha escrito en el último día: de ahí sale «qué busca». */
export const dichoHoy = async (id) => (await todos(
  `SELECT text FROM ig_messages WHERE conversation_id = $1 AND role = 'user' AND created_at > NOW() - INTERVAL '24 hours'
    ORDER BY id`, [id])).map((m) => m.text);

export const prepararSaliente = (convId, text) => uno(
  `INSERT INTO ig_messages (conversation_id, role, text, status) VALUES ($1, 'assistant', $2, 'pendiente') RETURNING id`,
  [convId, text]);

export async function cerrarSaliente(id, convId, { mid = null, error = null }) {
  await query(`UPDATE ig_messages SET status = $2, mid = COALESCE($3, mid), error = $4 WHERE id = $1`,
    [id, error ? 'fallido' : 'enviado', mid, error]);
  if (!error) await query(`UPDATE ig_conversations SET last_outgoing_at = NOW() WHERE id = $1`, [convId]);
}

/** ¿Este eco es de algo que mandó el CRM? Por su id o, si llegó antes que la respuesta, por el texto. */
export const esEcoNuestro = async (convId, mid, text) => !!(await uno(
  `SELECT 1 FROM ig_messages WHERE conversation_id = $1 AND role = 'assistant'
     AND (mid = $2 OR (text = $3 AND created_at > NOW() - INTERVAL '5 minutes')) LIMIT 1`, [convId, mid, text]));

export const guardarHumano = (convId, text, mid) => query(
  `INSERT INTO ig_messages (conversation_id, role, text, mid, status) VALUES ($1, 'human', $2, $3, 'enviado')
   ON CONFLICT DO NOTHING`, [convId, text, mid]);

// ── Comentarios ─────────────────────────────────────────────────────────────
/** Falso si ya estaba: cada comentario se contesta una vez. */
export const guardarComentario = async (c, com) => !!(await uno(
  `INSERT INTO ig_comments (ig_account_id, project_id, comment_id, media_id, parent_comment_id, from_id, from_username, text, ignored)
   VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (comment_id) DO NOTHING RETURNING id`,
  [c.id, c.project_id, com.id, com.mediaId, com.parentId, com.fromId, com.username, com.text, com.ignorar]));

export const cerrarComentario = (commentId, { privada = null, publica = null, publicaId = null, error = null }) => query(
  `UPDATE ig_comments SET private_reply = $2, public_reply = $3, public_reply_id = $4, error = $5,
          replied_at = CASE WHEN $2::text IS NULL AND $3::text IS NULL THEN NULL ELSE NOW() END WHERE comment_id = $1`,
  [commentId, privada, publica, publicaId, error]);

// ── Lo que enseña la pantalla ───────────────────────────────────────────────
export const conversaciones = (accountId) => todos(
  `SELECT v.id, v.username, v.nombre, v.step, v.lead_id, v.last_incoming_at, v.paused_until,
          v.lead_error, m.text AS ultimo, m.role AS ultimo_de,
          m.error AS ultimo_error
     FROM ig_conversations v
     LEFT JOIN LATERAL (SELECT text, role, error FROM ig_messages WHERE conversation_id = v.id ORDER BY id DESC LIMIT 1) m ON true
    WHERE v.ig_account_id = $1 ORDER BY v.updated_at DESC LIMIT 50`, [accountId]);
