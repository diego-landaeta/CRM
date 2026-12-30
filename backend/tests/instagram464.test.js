import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import crypto from 'crypto';
import request from 'supertest';
import jwt from 'jsonwebtoken';

/**
 * Instagram, primera versión (épica #464; #466, #468, #473): de punta a punta con
 * avisos como los de Meta y su API simulada. Nada sale a la red.
 *
 *   npx vitest run tests/instagram464.test.js
 */
vi.mock('../src/shared/services/brevo.service.js', async (orig) => ({ ...(await orig()), sendEmail: vi.fn(async () => ({ ok: true })) }));

const { default: app } = await import('../src/app.js');
const { query } = await import('../src/shared/config/db.js');
const svc = await import('../src/modules/instagram/instagram.service.js');
const { buscarRegla, decidirMensaje, trocear } = await import('../src/modules/instagram/instagram.flow.js');
const { instagramActivo } = await import('../src/shared/config/soloEnPruebas.js');

const q = async (sql, p) => (await query(sql, p)).rows;
const MARCA = `ig464${Date.now().toString(36)}`;
const IG = `1784${Date.now()}`;
const SECRETO = 'secreto-de-instagram';
const TOKEN = 'IGAA-token-largo-de-prueba-0123456789';
let campus; let otro; let admin; let gestora; let sesion; let cuenta; let fetchReal;
let enviados; let publicos; let meta;

const resp = (status, body) => ({ ok: status < 400, status, json: async () => body });
let n = 0;
function fetchFalso() {
  return async (url, { method, body, headers } = {}) => {
    const u = new URL(url);
    if (u.hostname !== 'graph.instagram.com') throw new Error(`Sale a la red: ${u.hostname}`);
    expect(headers.Authorization).toBe(`Bearer ${TOKEN}`);
    const camino = u.pathname.replace(/^\/v[\d.]+/, '');
    if (camino === '/me') return resp(200, { data: [{ user_id: IG, username: 'campus_prueba' }] });
    if (camino.endsWith('/subscribed_apps')) return meta.suscribir;
    if (camino.endsWith('/messages')) {
      if (meta.fallaEnvio) return resp(400, { error: { message: 'fuera de la ventana' } });
      const b = JSON.parse(body);
      n += 1;
      enviados.push(b);
      return resp(200, { recipient_id: b.recipient.id || meta.quienComenta, message_id: `mid-sale-${MARCA}-${n}` });
    }
    if (camino.endsWith('/replies') && method === 'POST') { publicos.push(JSON.parse(body).message); return resp(200, { id: 'r1' }); }
    if (camino.endsWith('/media')) return resp(200, { data: [{ id: 'media1', comments_count: 2 }] });
    if (camino === '/media1/comments') return resp(200, { data: meta.comentarios });
    return resp(200, { name: 'Lucía Prueba', username: 'lucia_p' });
  };
}

const firmar = (texto, secreto = SECRETO) => `sha256=${crypto.createHmac('sha256', secreto).update(texto).digest('hex')}`;
async function avisar(entry, firma) {
  const texto = JSON.stringify({ object: 'instagram', entry: [{ id: IG, time: Date.now(), ...entry }] });
  const r = await request(app).post('/api/instagram/webhook').set('Content-Type', 'application/json')
    .set('X-Hub-Signature-256', firma ?? firmar(texto)).send(texto);
  await svc.encolar([]); // hasta que la cola termine
  return r;
}
const dm = (de, text, mid = `mid-${MARCA}-${++n}`, extra = {}) => avisar({
  messaging: [{ sender: { id: de }, recipient: { id: IG }, timestamp: Date.now(), message: { mid, text, ...extra } }],
});
const comentario = (id, text, from = { id: 'p-com', username: 'ana_c' }) => avisar({
  changes: [{ field: 'comments', value: { id, text, from, media: { id: 'media1' } } }],
});
const conv = async (igsid) => (await q('SELECT * FROM ig_conversations WHERE ig_account_id = $1 AND igsid = $2', [cuenta, igsid]))[0];
const api = (m, ruta) => request(app)[m](`/api/instagram${ruta}`).set('Authorization', `Bearer ${sesion}`);

beforeAll(async () => {
  [{ id: campus }] = await q(`INSERT INTO projects (nombre, slug, webhook_api_key) VALUES ($1, $1, $1) RETURNING id`, [MARCA]);
  [{ id: otro }] = await q(`INSERT INTO projects (nombre, slug, webhook_api_key) VALUES ($1, $1, $1) RETURNING id`, [`${MARCA}b`]);
  [{ id: admin }] = await q(`INSERT INTO users (nombre, email, password_hash, role) VALUES ($1, $2, 'x', 'admin') RETURNING id`, [MARCA, `${MARCA}@prueba.test`]);
  await q('INSERT INTO user_projects (user_id, project_id) VALUES ($1, $2)', [admin, campus]);
  [{ id: gestora }] = await q(`INSERT INTO users (nombre, email, password_hash, role) VALUES ($1, $2, 'x', 'gestor') RETURNING id`, [`${MARCA} G`, `g-${MARCA}@prueba.test`]);
  await q('INSERT INTO user_projects (user_id, project_id) VALUES ($1, $2)', [gestora, campus]);
  sesion = jwt.sign({ userId: admin, role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '10m' });
  process.env.IG_APP_SECRET = SECRETO;
  process.env.IG_WEBHOOK_VERIFY_TOKEN = 'frase-de-prueba';
});

afterAll(async () => {
  delete process.env.IG_APP_SECRET;
  delete process.env.IG_WEBHOOK_VERIFY_TOKEN;
  await q(`DELETE FROM webhook_events WHERE source = 'instagram' AND payload->>'cuenta' = $1`, [IG]);
  await q('DELETE FROM ig_accounts WHERE project_id = ANY($1::int[])', [[campus, otro]]);
  await q('DELETE FROM admin_notifications WHERE target_user_ids && $1::int[]', [[admin, gestora]]);
  await q('DELETE FROM leads WHERE project_id = $1', [campus]);
  await q('DELETE FROM project_queue_state WHERE project_id = $1', [campus]);
  await q('DELETE FROM user_projects WHERE project_id = $1', [campus]);
  await q('DELETE FROM users WHERE id = ANY($1::int[])', [[admin, gestora]]).catch(() => {});
  await q('DELETE FROM projects WHERE id = ANY($1::int[])', [[campus, otro]]).catch(() => {});
});

beforeEach(async () => {
  enviados = []; publicos = [];
  meta = { suscribir: resp(200, { success: true }), quienComenta: 'p-com', comentarios: [], fallaEnvio: false };
  fetchReal = globalThis.fetch;
  globalThis.fetch = fetchFalso();
  await q('DELETE FROM ig_accounts WHERE project_id = ANY($1::int[])', [[campus, otro]]);
  await q(`DELETE FROM webhook_events WHERE source = 'instagram' AND payload->>'cuenta' = $1`, [IG]);
  const r = await api('post', '/accounts').send({ project_id: campus, access_token: TOKEN });
  expect(r.status).toBe(200);
  cuenta = r.body.data.id;
  await api('put', `/accounts/${cuenta}/rules`).send({ keyword: 'Info', private_message: '¿Qué formación buscas?', public_reply: 'Te escribo por privado 💬' });
  await api('patch', `/accounts/${cuenta}/active`).send({ active: true });
});
afterEach(() => { globalThis.fetch = fetchReal; });

describe('la puerta', () => {
  it('Meta valida la dirección con la frase, y solo con ella', async () => {
    const pedir = (t) => request(app).get('/api/instagram/webhook').query({ 'hub.mode': 'subscribe', 'hub.verify_token': t, 'hub.challenge': '1158201444' });
    const bien = await pedir('frase-de-prueba');
    expect([bien.status, bien.text]).toEqual([200, '1158201444']);
    expect((await pedir('otra')).status).toBe(403);
  });
  it('una firma mala o sin firma: 401 y no se guarda nada', async () => {
    expect((await avisar({ messaging: [] }, firmar('otra cosa'))).status).toBe(401);
    expect((await avisar({ messaging: [] }, '')).status).toBe(401);
  });
  it('en producción va apagado hasta aprobarlo', () => {
    const prod = { NODE_ENV: 'production', CRM_BASE_URL: 'https://360crm.tech/crm' };
    expect(instagramActivo(prod)).toBe(false);
    expect(instagramActivo({ ...prod, INSTAGRAM_EN_PRODUCCION: '1' })).toBe(true);
  });
  it('sin sesión no se entra, y un campus ajeno no se ve', async () => {
    expect((await request(app).get(`/api/instagram/accounts?projectId=${campus}`)).status).toBe(401);
    expect((await api('get', `/accounts?projectId=${otro}`)).status).toBe(404);
    expect((await api('post', '/accounts').send({ project_id: otro, access_token: TOKEN })).status).toBe(404);
  });
});

describe('conectar', () => {
  it('guarda el token cifrado, no lo devuelve y nace apagada', async () => {
    const [f] = await q('SELECT access_token_cifrado FROM ig_accounts WHERE id = $1', [cuenta]);
    expect(f.access_token_cifrado).not.toContain(TOKEN);
    const r = await api('get', `/accounts?projectId=${campus}`);
    expect(JSON.stringify(r.body)).not.toMatch(/token_cifrado|IGAA/);
    expect(r.body.data.cuentas[0]).toMatchObject({ username: 'campus_prueba', webhook_error: null });
  });
  it('si Meta no deja suscribir los avisos, se conecta igual y lo dice', async () => {
    meta.suscribir = resp(400, { error: { message: 'necesita acceso avanzado' } });
    const r = await api('post', '/accounts').send({ project_id: campus, access_token: TOKEN });
    expect(r.body.data.webhook_error).toMatch(/acceso avanzado/);
  });
  it('sin palabras clave no se enciende', async () => {
    await q('DELETE FROM ig_keyword_rules WHERE ig_account_id = $1', [cuenta]);
    expect((await api('patch', `/accounts/${cuenta}/active`).send({ active: true })).body.code).toBe('SIN_PALABRAS');
  });
});

describe('el recorrido', () => {
  it('comenta INFO → privado y respuesta pública → contesta → prospecto con responsable y aviso', async () => {
    await comentario(`c1-${MARCA}`, '¡INFO, por favor!');
    expect(enviados).toEqual([{ recipient: { comment_id: `c1-${MARCA}` }, message: { text: '¿Qué formación buscas?' } }]);
    expect(publicos).toEqual(['Te escribo por privado 💬']);

    await dm('p-com', 'El máster de dislexia');
    expect(enviados).toHaveLength(2);
    expect(enviados[1]).toMatchObject({ recipient: { id: 'p-com' } });
    const c = await conv('p-com');
    expect(c).toMatchObject({ step: 'entregado', assigned_user_id: gestora, nombre: 'Lucía Prueba' });
    const [lead] = await q('SELECT l.*, u.canal_detectado, u.igsid FROM leads l JOIN lead_utms u ON u.lead_id = l.id WHERE l.id = $1', [c.lead_id]);
    expect(lead).toMatchObject({ project_id: campus, nombre: 'Lucía Prueba', canal_detectado: 'instagram', igsid: 'p-com' });
    expect(lead.notas).toContain('El máster de dislexia');

    const [aviso] = await q('SELECT title FROM admin_notifications WHERE $1 = ANY(target_user_ids)', [gestora]);
    expect(aviso).toBeTruthy();

    // Desde ahí, callado: lo que escribe va al historial del prospecto.
    await dm('p-com', '¿Cuánto cuesta?');
    expect(enviados).toHaveLength(2);
    const notas = await q('SELECT nota FROM lead_interactions WHERE lead_id = $1', [c.lead_id]);
    expect(notas.some((x) => x.nota === 'Instagram: ¿Cuánto cuesta?')).toBe(true);
  });

  it('el mismo aviso dos veces se atiende una', async () => {
    await comentario(`c2-${MARCA}`, 'info'); await comentario(`c2-${MARCA}`, 'info');
    await dm('p-rep', 'hola', `mid-rep-${MARCA}`); await dm('p-rep', 'hola', `mid-rep-${MARCA}`);
    expect(enviados).toHaveLength(2);
  });

  it('comentarios sin la palabra, o de la propia cuenta: nada', async () => {
    await comentario(`c3-${MARCA}`, 'Qué buen informe');
    await comentario(`c4-${MARCA}`, 'Comenta INFO', { id: IG, username: 'campus_prueba' });
    expect(enviados).toEqual([]);
  });

  it('el eco de lo nuestro no cambia nada; si contesta una persona, el bot se calla', async () => {
    await dm('p-eco', 'hola');
    const eco = (text, mid) => avisar({ messaging: [{ sender: { id: IG }, recipient: { id: 'p-eco' }, message: { mid, text, is_echo: true } }] });
    await eco(enviados[0].message.text, `mid-otro-${MARCA}`);
    expect((await conv('p-eco')).step).toBe('preguntado');
    await eco('Hola, soy Marta', `mid-humano-${MARCA}`);
    await dm('p-eco', 'Gracias, Marta');
    expect(enviados).toHaveLength(1);
    expect(await conv('p-eco')).toMatchObject({ step: 'entregado', pause_reason: 'eco', lead_id: null });
  });

  it('apagada, guarda lo que llega y no contesta', async () => {
    await api('patch', `/accounts/${cuenta}/active`).send({ active: false });
    await dm('p-off', 'info');
    expect(enviados).toEqual([]);
    expect(await conv('p-off')).toMatchObject({ step: 'nuevo' });
  });

  it('si Instagram rechaza el envío, queda apuntado y no se repite', async () => {
    meta.fallaEnvio = true;
    await dm('p-mal', 'info');
    const c = await conv('p-mal');
    const [m] = await q(`SELECT status, error FROM ig_messages WHERE conversation_id = $1 AND role = 'assistant'`, [c.id]);
    expect(m).toMatchObject({ status: 'fallido' });
    expect(m.error).toMatch(/fuera de la ventana/);
  });

  it('sin avisos de Meta, lee los comentarios nuevos y deja los de antes de encenderla', async () => {
    const hace = (min) => new Date(Date.now() - min * 60000).toISOString();
    await q(`UPDATE ig_accounts SET activated_at = NOW() - INTERVAL '10 minutes' WHERE id = $1`, [cuenta]);
    meta.comentarios = [
      { id: `v-${MARCA}`, text: 'info', timestamp: hace(60), username: 'viejo' },
      { id: `n-${MARCA}`, text: 'info', timestamp: hace(2), username: 'nueva' },
    ];
    await svc.repasarComentarios(); await svc.repasarComentarios();
    expect(enviados.map((e) => e.recipient.comment_id)).toEqual([`n-${MARCA}`]);
  });
});

describe('qué se contesta', () => {
  const reglas = [{ keyword: 'info', applies_to: 'both', private_message: 'A' }, { keyword: 'info dislexia', applies_to: 'comment', private_message: 'B' }];
  it('la palabra entera, sin tildes, y gana la más larga de ese sitio', () => {
    expect(buscarRegla(reglas, 'ÍNFO!!', 'dm').private_message).toBe('A');
    expect(buscarRegla(reglas, 'Info dislexia', 'comment').private_message).toBe('B');
    expect(buscarRegla(reglas, 'Info dislexia', 'dm').private_message).toBe('A');
    expect(buscarRegla(reglas, 'informática', 'dm')).toBeNull();
  });
  it('repetir INFO no cuenta como respuesta', () => {
    expect(decidirMensaje({ paso: 'preguntado', texto: 'info', reglas, config: {} })).toMatchObject({ respuesta: 'A', entregar: false });
    expect(decidirMensaje({ paso: 'preguntado', texto: 'info del máster', reglas, config: {} }).entregar).toBe(true);
  });
  it('trocea a 1.000 bytes sin partir letras', () => {
    const texto = `${'ñandú 😊 '.repeat(200)}${'é'.repeat(700)}`;
    const partes = trocear(texto);
    expect(partes.every((p) => Buffer.byteLength(p) <= 1000)).toBe(true);
    expect(partes.join('').replace(/\s/g, '')).toBe(texto.replace(/\s/g, ''));
  });
  it('el chat de prueba contesta lo mismo sin enviar nada', async () => {
    const r = await api('post', `/accounts/${cuenta}/try`).send({ texto: 'info', donde: 'comment' });
    expect(r.body.data).toMatchObject({ respuesta: '¿Qué formación buscas?', paso: 'preguntado' });
    expect(enviados).toEqual([]);
  });
});
