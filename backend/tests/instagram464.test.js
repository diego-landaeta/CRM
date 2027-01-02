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
const { mergeLeads } = await import('../src/modules/leads/lead.model.js');
const { instagramActivo } = await import('../src/shared/config/soloEnPruebas.js');

const q = async (sql, p) => (await query(sql, p)).rows;
const MARCA = `ig464${Date.now().toString(36)}`;
const IG = `1784${Date.now()}`;
const SECRETO = 'secreto-de-instagram';
const TOKEN = 'EAA-token-largo-de-prueba-0123456789';
let campus; let otro; let admin; let gestora; let sesion; let cuenta; let fetchReal;
let enviados; let publicos; let meta;

const resp = (status, body) => ({ ok: status < 400, status, json: async () => body });
let n = 0;
function fetchFalso() {
  return async (url, { method, body, headers } = {}) => {
    const u = new URL(url);
    if (u.hostname !== 'graph.facebook.com') throw new Error(`Sale a la red: ${u.hostname}`);
    expect(headers.Authorization).toBe(`Bearer ${TOKEN}`);
    const camino = u.pathname.replace(/^\/v[\d.]+/, '');
    if (camino === '/me/assigned_instagram_accounts') return resp(200, { data: meta.cuentas });
    if (camino.endsWith('/subscribed_apps')) return meta.suscribir;
    if (camino.endsWith('/messages')) {
      if (meta.fallaEnvio) return resp(400, { error: { message: 'fuera de la ventana' } });
      const b = JSON.parse(body);
      n += 1;
      enviados.push(b);
      return resp(200, { recipient_id: b.recipient.id || meta.quienComenta, message_id: `mid-sale-${MARCA}-${n}` });
    }
    if (camino.endsWith('/replies') && method === 'POST') { publicos.push(JSON.parse(body).message); return resp(200, { id: 'r1' }); }
    if (camino.endsWith('/media')) return resp(200, { data: [{ id: 'media1', comments_count: meta.comentarios.length }] });
    if (camino === '/media1/comments') {
      meta.lecturas += 1;
      const desde = Number(u.searchParams.get('after') || 0);
      const hay = meta.comentarios.length > desde + 50;
      return resp(200, { data: meta.comentarios.slice(desde, desde + 50), paging: { cursors: { after: String(desde + 50) }, ...(hay ? { next: 'https://…' } : {}) } });
    }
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
const config = (cambio) => q(`UPDATE ig_bot_config SET ${cambio} WHERE ig_account_id = $1`, [cuenta]);
const dormir = (ms) => new Promise((r) => { setTimeout(r, ms); });
const pasaLaPausa = (igsid) => q(`UPDATE ig_conversations SET paused_until = NOW() - INTERVAL '1 minute' WHERE ig_account_id = $1 AND igsid = $2`, [cuenta, igsid]);
const avisosA = (tipo) => q('SELECT * FROM admin_notifications WHERE type = $1 AND target_user_ids && $2::int[] ORDER BY id', [tipo, [admin, gestora]]);
const eco = (a, text, mid = `mid-humano-${MARCA}-${++n}`) => avisar({ messaging: [{ sender: { id: IG }, recipient: { id: a }, message: { mid, text, is_echo: true } }] });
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
  meta = { cuentas: [{ id: IG, username: 'campus_prueba' }], suscribir: resp(200, { success: true }), quienComenta: 'p-com', comentarios: [], lecturas: 0, fallaEnvio: false };
  fetchReal = globalThis.fetch;
  globalThis.fetch = fetchFalso();
  await q('DELETE FROM ig_accounts WHERE project_id = ANY($1::int[])', [[campus, otro]]);
  await q(`DELETE FROM webhook_events WHERE source = 'instagram' AND payload->>'cuenta' = $1`, [IG]);
  const r = await api('post', '/accounts').send({ project_id: campus, access_token: TOKEN });
  expect(r.status).toBe(200);
  cuenta = r.body.data.id;
  await api('put', `/accounts/${cuenta}/rules`).send({ keyword: 'Info', private_message: '¿Qué formación buscas?', public_reply: 'Te escribo por privado 💬' });
  await api('patch', `/accounts/${cuenta}/active`).send({ active: true });
  // Sin esperar a que termine de escribir; el agrupado tiene sus pruebas.
  await config('debounce_seconds = 0');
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

describe('los avisos de la app', () => {
  const APP = { META_APP_ID: '1234567', META_APP_SECRET: 'b'.repeat(32), CRM_BASE_URL: 'https://crm.test/crm' };
  const AQUI = 'https://crm.test/crm/api/instagram/webhook';
  let antes; let puesta; let pedidos; let superadmin; let jefa;
  const como = (m, ruta) => request(app)[m](`/api/instagram${ruta}`).set('Authorization', `Bearer ${superadmin}`);
  beforeAll(async () => {
    [{ id: jefa }] = await q(`INSERT INTO users (nombre, email, password_hash, role) VALUES ($1, $2, 'x', 'superadmin') RETURNING id`, [`${MARCA} S`, `s-${MARCA}@prueba.test`]);
    superadmin = jwt.sign({ userId: jefa, role: 'superadmin' }, process.env.JWT_SECRET, { expiresIn: '10m' });
  });
  afterAll(() => q('DELETE FROM users WHERE id = $1', [jefa]).catch(() => {}));
  beforeEach(() => {
    antes = Object.fromEntries(Object.keys(APP).map((k) => [k, process.env[k]]));
    Object.assign(process.env, APP);
    puesta = null; pedidos = [];
    globalThis.fetch = async (url, { method, body, headers } = {}) => {
      const u = new URL(url);
      expect(u.pathname).toMatch(/\/1234567\/subscriptions$/);
      expect(u.search).toBe(''); // el secreto va en la cabecera
      expect(headers.Authorization).toBe(`Bearer ${APP.META_APP_ID}|${APP.META_APP_SECRET}`);
      if (method === 'POST') {
        const b = JSON.parse(body); pedidos.push(b);
        puesta = { object: 'instagram', active: true, callback_url: b.callback_url, fields: b.fields.split(',').map((name) => ({ name })) };
        return resp(200, { success: true });
      }
      return resp(200, { data: puesta ? [puesta] : [] });
    };
  });
  afterEach(() => { for (const [k, v] of Object.entries(antes)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });

  it('se ponen con un botón, y Meta valida la dirección con la frase que se le dio', async () => {
    expect((await como('get', '/avisos')).body.data.estado).toBe('sin_poner');
    const r = await como('post', '/avisos').send({});
    expect(r.body.data).toMatchObject({ estado: 'bien', direccion: AQUI });
    expect(JSON.stringify(r.body)).not.toContain(APP.META_APP_SECRET);
    expect(pedidos[0]).toMatchObject({ callback_url: AQUI, fields: 'messages,comments' });
    const v = await request(app).get('/api/instagram/webhook').query({ 'hub.mode': 'subscribe', 'hub.verify_token': pedidos[0].verify_token, 'hub.challenge': '55' });
    expect([v.status, v.text]).toEqual([200, '55']);
  });
  it('si van a otro sitio no se quitan sin confirmarlo', async () => {
    puesta = { object: 'instagram', active: true, callback_url: 'https://otro.test/aviso', fields: [{ name: 'messages' }] };
    expect((await como('get', '/avisos')).body.data).toMatchObject({ estado: 'otra', van_a: 'https://otro.test/aviso' });
    expect((await como('post', '/avisos').send({})).body.code).toBe('VAN_A_OTRO_SITIO');
    expect(pedidos).toHaveLength(0);
    expect((await como('post', '/avisos').send({ cambiar: true })).body.data.estado).toBe('bien');
  });
  it('un admin de sus campus no los cambia', async () => {
    expect((await api('post', '/avisos').send({})).status).toBe(403);
    expect(pedidos).toHaveLength(0);
  });
});

describe('qué tiene conectado cada campus', () => {
  it('solo los suyos, con su Instagram y sin claves', async () => {
    const r = await request(app).get('/api/meta-ads/conexiones').set('Authorization', `Bearer ${sesion}`);
    expect(r.body.data.map((c) => c.id)).toEqual([campus]);
    expect(r.body.data[0]).toMatchObject({ anuncios: [], pixel: null, instagram: [{ nombre: '@campus_prueba', encendida: true, falla: false }] });
    expect(JSON.stringify(r.body)).not.toMatch(/cifrado|EAA-/);
    const ajeno = await request(app).get(`/api/meta-ads/conexiones?projectId=${otro}`).set('Authorization', `Bearer ${sesion}`);
    expect(ajeno.status).toBe(403);
  });
});

describe('conectar', () => {
  it('guarda el token cifrado, no lo devuelve y nace apagada', async () => {
    const [f] = await q('SELECT access_token_cifrado FROM ig_accounts WHERE id = $1', [cuenta]);
    expect(f.access_token_cifrado).not.toContain(TOKEN);
    const r = await api('get', `/accounts?projectId=${campus}`);
    expect(JSON.stringify(r.body)).not.toMatch(/token_cifrado|EAA-/);
    expect(r.body.data.cuentas[0]).toMatchObject({ username: 'campus_prueba', webhook_error: null });
  });
  it('si Meta no deja suscribir los avisos, se conecta igual y lo dice', async () => {
    meta.suscribir = resp(400, { error: { message: 'necesita acceso avanzado' } });
    const r = await api('post', '/accounts').send({ project_id: campus, access_token: TOKEN });
    expect(r.body.data.webhook_error).toMatch(/acceso avanzado/);
  });
  it('un token que da paso a varias cuentas, o a ninguna, no se acepta', async () => {
    meta.cuentas = [{ id: '1', username: 'uno' }, { id: '2', username: 'dos' }];
    const varias = await api('post', '/accounts').send({ project_id: campus, access_token: TOKEN });
    expect(varias.status).toBe(400);
    expect(varias.body).toMatchObject({ code: 'VARIAS_CUENTAS', error: expect.stringContaining('@uno, @dos') });
    meta.cuentas = [];
    expect((await api('post', '/accounts').send({ project_id: campus, access_token: TOKEN })).status).toBe(400);
  });
  it('el aviso de un comentario vale con `id` y con `comment_id`', () => {
    const de = (value) => svc.separar({ object: 'instagram', entry: [{ id: IG, changes: [{ field: 'comments', value }] }] });
    expect(de({ comment_id: 'c9', text: 'info' })[0]).toMatchObject({ id: 'comment:c9', aviso: { dato: { id: 'c9', text: 'info' } } });
    expect(de({ id: 'c9', text: 'info' })[0].id).toBe('comment:c9');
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
    await dm('p-rep', 'info', `mid-rep-${MARCA}`); await dm('p-rep', 'info', `mid-rep-${MARCA}`);
    expect(enviados).toHaveLength(2);
  });

  it('comentarios sin la palabra, o de la propia cuenta: nada', async () => {
    await comentario(`c3-${MARCA}`, 'Qué buen informe');
    await comentario(`c4-${MARCA}`, 'Comenta INFO', { id: IG, username: 'campus_prueba' });
    expect(enviados).toEqual([]);
  });

  it('el eco de lo nuestro no cambia nada', async () => {
    await dm('p-eco', 'info');
    await eco('p-eco', enviados[0].message.text);
    expect(await conv('p-eco')).toMatchObject({ step: 'preguntado', paused_until: null });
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

describe('quien vuelve', () => {
  const entregada = async (igsid) => {
    await dm(igsid, 'info'); await dm(igsid, 'El máster de dislexia');
    expect(await conv(igsid)).toMatchObject({ step: 'entregado', pause_reason: 'handoff' });
    enviados = [];
  };
  it('comenta INFO pasada la pausa: se le pregunta, su respuesta se contesta y se avisa a su gestora, sin otra ficha', async () => {
    await entregada('p-com');
    const { lead_id: lead } = await conv('p-com');
    await pasaLaPausa('p-com');
    await comentario(`v1-${MARCA}`, 'INFO');
    expect(await conv('p-com')).toMatchObject({ step: 'preguntado' });
    const antes = (await avisosA('instagram_vuelve')).length;
    await dm('p-com', 'Ahora el de TDAH');
    expect(enviados).toHaveLength(2);
    expect(await conv('p-com')).toMatchObject({ step: 'entregado', lead_id: lead });
    const avisos = await avisosA('instagram_vuelve');
    expect(avisos).toHaveLength(antes + 1);
    expect(avisos.at(-1)).toMatchObject({ target_user_ids: [gestora], link_path: `/prospectos/${lead}` });
    expect(avisos.at(-1).message).toContain('Ahora el de TDAH');
    expect(await q('SELECT id FROM lead_utms WHERE igsid = $1 AND ig_account_id = $2', ['p-com', cuenta])).toHaveLength(1);
  });
  it('por privado, solo la palabra sola lo empieza de nuevo', async () => {
    await entregada('p-dm2');
    await dm('p-dm2', 'info');
    expect(enviados).toEqual([]); // en la pausa la lleva una persona
    await pasaLaPausa('p-dm2');
    await dm('p-dm2', 'Quiero más info del pago');
    expect(enviados).toEqual([]);
    await dm('p-dm2', 'INFO');
    expect(enviados).toHaveLength(1);
  });
  it('si comenta mientras la lleva una persona, el bot no escribe: a su ficha y aviso', async () => {
    await entregada('p-com');
    const { lead_id: lead } = await conv('p-com');
    const antes = (await avisosA('instagram_vuelve')).length;
    await comentario(`v2-${MARCA}`, 'info please');
    expect([enviados, publicos]).toEqual([[], []]);
    expect(await avisosA('instagram_vuelve')).toHaveLength(antes + 1);
    const notas = await q('SELECT nota FROM lead_interactions WHERE lead_id = $1', [lead]);
    expect(notas.some((x) => x.nota === 'Comentario en Instagram: info please')).toBe(true);
  });
});

describe('a quién le llega y qué ficha es', () => {
  const entregada = async (igsid) => {
    await dm(igsid, 'info'); await dm(igsid, 'El máster');
    await pasaLaPausa(igsid);
    enviados = [];
    return (await conv(igsid)).lead_id;
  };
  it('pasada la pausa, si escribe otra cosa no se le contesta y se avisa a su gestora una vez', async () => {
    await entregada('p-otra');
    const antes = (await avisosA('instagram_vuelve')).length;
    await dm('p-otra', '¿Sigue abierta la matrícula?'); await dm('p-otra', '¿Hola?');
    expect(enviados).toEqual([]);
    const avisos = await avisosA('instagram_vuelve');
    expect(avisos).toHaveLength(antes + 1);
    expect(avisos.at(-1)).toMatchObject({ target_user_ids: [gestora] });
    expect(avisos.at(-1).message).toContain('¿Sigue abierta la matrícula?');
  });
  it.each([
    ['de baja', () => q('UPDATE users SET active = false WHERE id = $1', [gestora]), () => q('UPDATE users SET active = true WHERE id = $1', [gestora])],
    ['fuera del campus', () => q('UPDATE user_projects SET active = false WHERE user_id = $1', [gestora]), () => q('UPDATE user_projects SET active = true WHERE user_id = $1', [gestora])],
  ])('con su gestora %s, el aviso va a quien lleva la cuenta', async (_, quitar, poner) => {
    await entregada('p-baja');
    try {
      await quitar();
      await dm('p-baja', '¿Hola?');
      const { target_user_ids: para } = (await avisosA('instagram_vuelve')).at(-1);
      expect(para).toContain(admin);
      expect(para).not.toContain(gestora);
    } finally { await poner(); }
  });
  it('al fusionar fichas, la conversación pasa a la que se queda', async () => {
    const pierde = await entregada('p-fus');
    const [{ id: gana }] = await q('INSERT INTO leads (project_id, nombre, responsable_id) VALUES ($1, $2, $3) RETURNING id', [campus, 'Ficha Buena', gestora]);
    await mergeLeads({ winnerId: gana, loserId: pierde, userId: admin });
    expect((await conv('p-fus')).lead_id).toBe(gana);
    await dm('p-fus', '¿Hola?');
    expect((await avisosA('instagram_vuelve')).at(-1).link_path).toBe(`/prospectos/${gana}`);
    const notas = await q('SELECT nota FROM lead_interactions WHERE lead_id = $1', [gana]);
    expect(notas.some((x) => x.nota === 'Instagram: ¿Hola?')).toBe(true);
  });
  it('una pregunta sin contestar caduca a los 7 días', async () => {
    const hace = (dias) => q(`UPDATE ig_conversations SET last_outgoing_at = NOW() - make_interval(days => $2) WHERE ig_account_id = $1`, [cuenta, dias]);
    await dm('p-cad', 'info'); await hace(8);
    await dm('p-cad', 'No me abre el campus');
    expect(enviados).toHaveLength(1);
    expect(await conv('p-cad')).toMatchObject({ step: 'nuevo', lead_id: null });
    await dm('p-cad', 'info'); await hace(6);
    await dm('p-cad', 'El máster');
    expect((await conv('p-cad')).lead_id).toBeTruthy();
  });
});

describe('si contesta el equipo desde Instagram', () => {
  it('antes de la entrega: el bot calla, y al decir qué busca entra como prospecto', async () => {
    await config('human_pause_hours = 5');
    await dm('p-hum', 'info');
    await eco('p-hum', 'Hola, soy Marta. ¿Qué te interesa?');
    const c = await conv('p-hum');
    expect(c).toMatchObject({ step: 'preguntado', pause_reason: 'eco', lead_id: null });
    expect((new Date(c.paused_until) - Date.now()) / 3600000).toBeCloseTo(5, 1);
    await dm('p-hum', 'El de dislexia');
    expect(enviados).toHaveLength(1);
    const despues = await conv('p-hum');
    expect(despues).toMatchObject({ step: 'entregado', assigned_user_id: gestora });
    const [lead] = await q('SELECT notas FROM leads WHERE id = $1', [despues.lead_id]);
    expect(lead.notas).toContain('Busca: El de dislexia');
  });
  it('solo es una pausa: al acabar, la palabra clave vuelve a contestar', async () => {
    await eco('p-pau', 'Hola, te escribo por tu matrícula');
    await dm('p-pau', 'info');
    expect(enviados).toEqual([]);
    await pasaLaPausa('p-pau');
    await dm('p-pau', 'info');
    expect(enviados).toHaveLength(1);
  });
});

describe('sin palabra clave', () => {
  it('no se contesta ni se crea prospecto, por muchos mensajes que mande', async () => {
    await dm('p-alu', 'No puedo entrar al campus'); await dm('p-alu', '¿Me ayudáis?');
    expect(enviados).toEqual([]);
    expect(await conv('p-alu')).toMatchObject({ step: 'nuevo', lead_id: null, reply_due_at: null });
  });
  it('con la bienvenida encendida, sí', async () => {
    const r = await api('put', `/accounts/${cuenta}/texts`).send({ welcome_message: '¡Hola! ¿Qué buscas?', handoff_message: null, welcome_enabled: true });
    expect(r.body.data).toMatchObject({ welcome_enabled: true });
    await dm('p-bie', 'Hola');
    expect(enviados.map((e) => e.message.text)).toEqual(['¡Hola! ¿Qué buscas?']);
  });
});

describe('mensajes seguidos', () => {
  it('se contestan juntos, una vez, y el prospecto lleva todo lo que dijo', async () => {
    await dm('p-seg', 'info');
    await config('debounce_seconds = 1');
    await dm('p-seg', 'Hola'); await dm('p-seg', 'Quería info'); await dm('p-seg', 'del máster');
    expect(enviados).toHaveLength(1);
    await dormir(1500); await svc.encolar([]);
    expect(enviados).toHaveLength(2);
    const c = await conv('p-seg');
    expect(c).toMatchObject({ step: 'entregado', reply_due_at: null });
    const [lead] = await q('SELECT notas FROM leads WHERE id = $1', [c.lead_id]);
    expect(lead.notas).toContain('Busca: Hola / Quería info / del máster');
  });
  it('si el servidor se reinicia mientras espera, lo atiende la tarea', async () => {
    await config('debounce_seconds = 300');
    await dm('p-rei', 'info');
    expect(enviados).toEqual([]);
    await q(`UPDATE ig_conversations SET reply_due_at = NOW() - INTERVAL '1 second' WHERE ig_account_id = $1`, [cuenta]);
    await svc.vuelta(); await svc.vuelta();
    expect(enviados).toHaveLength(1);
  });
});

describe('si no se puede crear el prospecto', () => {
  const vencer = async () => {
    await q(`UPDATE ig_conversations SET reply_due_at = NOW() WHERE ig_account_id = $1 AND reply_due_at IS NOT NULL`, [cuenta]);
    await svc.vuelta();
  };
  const campusActivo = (si) => q('UPDATE projects SET active = $2 WHERE id = $1', [campus, si]);
  afterEach(() => campusActivo(true));

  it('se reintenta solo, y al entrar se le contesta una vez', async () => {
    await dm('p-alta', 'info');
    await campusActivo(false);
    await dm('p-alta', 'El máster');
    expect(await conv('p-alta')).toMatchObject({ step: 'preguntado', lead_id: null, lead_attempts: 1 });
    expect(enviados).toHaveLength(1);
    await campusActivo(true);
    await vencer(); await vencer();
    expect(enviados).toHaveLength(2);
    const c = await conv('p-alta');
    expect(c).toMatchObject({ step: 'entregado', lead_error: null, lead_attempts: 0, reply_due_at: null });
    expect(c.lead_id).toBeTruthy();
  });
  it('si sigue escribiendo, no gasta los reintentos', async () => {
    await dm('p-alta3', 'info');
    await campusActivo(false);
    for (const t of ['El máster', '¿Hola?', '¿Hay alguien?', '??']) await dm('p-alta3', t);
    expect((await conv('p-alta3')).lead_attempts).toBe(1);
    expect(await avisosA('instagram_sin_prospecto')).toHaveLength(0);
    await campusActivo(true);
    await vencer();
    expect(await conv('p-alta3')).toMatchObject({ step: 'entregado', lead_error: null });
  });
  it('si el origen no se puede apuntar ni a la tercera, la ficha entra igual y no se pide crearla a mano', async () => {
    await q(`ALTER TABLE lead_utms ADD CONSTRAINT prueba464b CHECK (igsid IS DISTINCT FROM 'p-origen2') NOT VALID`);
    try {
      await dm('p-origen2', 'info');
      await dm('p-origen2', 'El máster');
      await vencer(); await vencer();
    } finally { await q('ALTER TABLE lead_utms DROP CONSTRAINT prueba464b'); }
    const c = await conv('p-origen2');
    expect(c).toMatchObject({ step: 'entregado', lead_error: null });
    expect(c.lead_id).toBeTruthy();
    expect(await avisosA('instagram_sin_prospecto')).toHaveLength(0);
  });
  it('si falla al apuntar el origen, el reintento lo guarda sin avisar de que «vuelve»', async () => {
    await q(`ALTER TABLE lead_utms ADD CONSTRAINT prueba464 CHECK (igsid IS DISTINCT FROM 'p-origen') NOT VALID`);
    try {
      await dm('p-origen', 'info');
      await dm('p-origen', 'El máster');
      expect(await conv('p-origen')).toMatchObject({ step: 'preguntado', lead_id: null, lead_attempts: 1 });
    } finally { await q('ALTER TABLE lead_utms DROP CONSTRAINT prueba464'); }
    const antes = (await avisosA('instagram_vuelve')).length;
    await vencer();
    const c = await conv('p-origen');
    expect(c.step).toBe('entregado');
    expect(await q('SELECT igsid FROM lead_utms WHERE lead_id = $1', [c.lead_id])).toEqual([{ igsid: 'p-origen' }]);
    expect(await avisosA('instagram_vuelve')).toHaveLength(antes);
  });
  it('a la tercera se avisa a quien lleva la cuenta, una vez, y se ve en la pantalla', async () => {
    await dm('p-alta2', 'info');
    await campusActivo(false);
    await dm('p-alta2', 'El máster');
    await vencer(); await vencer(); await vencer();
    const avisos = await avisosA('instagram_sin_prospecto');
    expect(avisos).toHaveLength(1);
    expect(avisos[0].target_user_ids).toContain(admin);
    expect(avisos[0].target_user_ids).not.toContain(gestora);
    expect(avisos[0].message).toContain('El máster');
    const r = await api('get', `/accounts/${cuenta}/conversations`);
    expect(r.body.data[0].lead_error).toBeTruthy();
    expect(enviados).toHaveLength(1);
  });
});

describe('lo menor', () => {
  it('empieza con INFO y contesta con otra palabra clave: es lo que busca, y entra como prospecto', async () => {
    await api('put', `/accounts/${cuenta}/rules`).send({ keyword: 'Máster', private_message: '¿Cuál?', applies_to: 'comment' });
    await dm('p-pal', 'info');
    expect((await conv('p-pal')).started_with).toBe('info');
    await dm('p-pal', 'Info');
    expect((await conv('p-pal')).step).toBe('preguntado');
    await dm('p-pal', 'Máster');
    const c = await conv('p-pal');
    expect(c.step).toBe('entregado');
    expect((await q('SELECT notas FROM leads WHERE id = $1', [c.lead_id]))[0].notas).toContain('Busca: Máster');
  });
  it('a quien solo ha dicho la palabra ya se le conoce por su usuario', async () => {
    await dm('NOM', 'info');
    expect(await conv('NOM')).toMatchObject({ step: 'preguntado', lead_id: null, username: 'lucia_p' });
  });
  it('añadir una palabra que ya está no pisa la otra; editarla con su id, sí', async () => {
    const [regla] = await q('SELECT id FROM ig_keyword_rules WHERE ig_account_id = $1', [cuenta]);
    const r = await api('put', `/accounts/${cuenta}/rules`).send({ keyword: 'INFO', private_message: 'Otro' });
    expect(r.status).toBe(409);
    expect(r.body.error).toContain('ya está puesta');
    const e = await api('put', `/accounts/${cuenta}/rules`).send({ id: Number(regla.id), keyword: 'info', private_message: 'Cambiado' });
    expect(e.status).toBe(200);
    expect(await q('SELECT private_message FROM ig_keyword_rules WHERE ig_account_id = $1', [cuenta])).toEqual([{ private_message: 'Cambiado' }]);
  });
  it('lee todas las páginas de comentarios, y no relee la publicación si no hay nuevos', async () => {
    const ahora = new Date(Date.now() + 1000).toISOString();
    meta.comentarios = Array.from({ length: 120 }, (_, i) => ({ id: `pg${i}-${MARCA}`, text: i === 119 ? 'info' : 'qué bonito', timestamp: ahora, username: `u${i}` }));
    await svc.repasarComentarios();
    expect(enviados.map((e) => e.recipient.comment_id)).toEqual([`pg119-${MARCA}`]);
    expect(meta.lecturas).toBe(3);
    await svc.repasarComentarios();
    expect(meta.lecturas).toBe(3);
  });
  it('al quitar o apagar la última palabra, la cuenta se apaga y lo dice', async () => {
    const [regla] = await q('SELECT id FROM ig_keyword_rules WHERE ig_account_id = $1', [cuenta]);
    const r = await api('delete', `/accounts/${cuenta}/rules/${regla.id}`);
    expect(r.body.data).toMatchObject({ cuenta_apagada: true });
    expect((await q('SELECT active FROM ig_accounts WHERE id = $1', [cuenta]))[0].active).toBe(false);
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
    expect(decidirMensaje({ paso: 'preguntado', textos: ['info'], reglas, config: {} })).toMatchObject({ respuesta: 'A', entregar: false });
    expect(decidirMensaje({ paso: 'preguntado', textos: ['info del máster'], reglas, config: {} }).entregar).toBe(true);
  });
  it('una palabra de «solo comentarios» por privado tampoco es una respuesta', () => {
    const soloComentarios = [{ keyword: 'info', applies_to: 'comment', private_message: 'A' }];
    expect(decidirMensaje({ paso: 'preguntado', textos: ['INFO'], reglas: soloComentarios, config: {} })).toMatchObject({ respuesta: 'A', entregar: false });
    // Pero si empezó con otra palabra, «Info» sí contesta a qué busca.
    expect(decidirMensaje({ paso: 'preguntado', textos: ['INFO'], reglas: soloComentarios, config: {}, empezo: 'beca' }).entregar).toBe(true);
    expect(decidirMensaje({ paso: 'nuevo', textos: ['INFO'], reglas: soloComentarios, config: {} }).respuesta).toBeNull();
    expect(decidirMensaje({ paso: 'entregado', textos: ['INFO'], reglas: soloComentarios, config: {} })).toMatchObject({ respuesta: null, avisar: true });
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
