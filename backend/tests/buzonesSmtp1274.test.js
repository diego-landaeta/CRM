import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import express from 'express';
import supertest from 'supertest';
import jwt from 'jsonwebtoken';

/**
 * Lo que faltaba probar de CRM#1274 (SMTP de salida y copia en Enviados por
 * buzón): que quedó anotado en el registro de credenciales, y «Probar envío».
 *
 * Los 3 escenarios de salida (pantalla / solo .env / ninguno) ya los cubren
 * `buzonesCorreo1032.test.js` («4 · con SMTP») y `salidaPorElBuzon.test.js`;
 * aquí no se repiten.
 *
 *   npx vitest run tests/buzonesSmtp1274.test.js
 */

const MARCA = `SM${Date.now().toString(36)}`;
const dom = `${MARCA.toLowerCase()}.test`;
const CLAVE_BUENA = 'Clave-Buena-1274';

// El servidor IMAP de mentira, igual que en buzonesCorreo1032: solo hace
// falta para la ruta /probar (la del IMAP, ya existente) con credenciales buenas.
class ImapFlowFalso {
  constructor(opciones) { this.op = opciones; }
  on() { return this; }
  async connect() {
    const { user, pass } = this.op.auth;
    if (user !== `imap@${dom}` || pass !== CLAVE_BUENA) {
      const e = new Error('Command failed'); e.authenticationFailed = true; throw e;
    }
  }
  async mailboxOpen(_caja, { readOnly } = {}) {
    if (!readOnly) throw new Error('El CRM abrió el buzón para escribir');
    return { exists: 3 };
  }
  async logout() {}
}
vi.mock('imapflow', () => ({ ImapFlow: ImapFlowFalso }));

// El transporte SMTP de mentira: sin red en las pruebas. Manda bien con
// cualquier usuario/clave no vacíos — la credencial mala ya la prueba
// `buzonesCorreo1032.test.js`; aquí lo que importa es la ruta y el registro.
const mandados = [];
class TransporteFalso {
  constructor(opciones) { this.op = opciones; }
  async sendMail(msg) {
    const { user, pass } = this.op.auth;
    if (!user || !pass) throw new Error('Sin credenciales SMTP');
    // El remitente que importa es el del mensaje (`msg.from`), no el login SMTP:
    // pueden ser distintos a propósito (CRM#1274).
    const de = typeof msg.from === 'string' ? msg.from : msg.from?.address;
    mandados.push({ de, para: msg.to, asunto: msg.subject });
    return { messageId: `<prueba-${mandados.length}@${dom}>` };
  }
}
vi.mock('nodemailer', () => ({ default: { createTransport: (op) => new TransporteFalso(op) } }));

const { default: pool } = await import('../src/shared/config/db.js');
const { errorHandler } = await import('../src/shared/middleware/errorHandler.js');
const { default: correos } = await import('../src/modules/correos/index.js');
const { resolutor } = await import('../src/shared/services/correo-destino.js');
const { historial } = await import('../src/modules/credentials/credentials.registro.js');

// DNS de mentira, igual que en buzonesCorreo1032: sin red en las pruebas.
const IP_PUBLICA = '203.0.113.20';
resolutor.lookup = async () => [{ address: IP_PUBLICA, family: 4 }];

const app = express();
app.use(express.json());
app.use(correos.prefix, correos.router);
app.use(errorHandler);
const request = supertest(app);

const q = (sql, p) => pool.query(sql, p).then((r) => r.rows);
const one = (sql, p) => q(sql, p).then((r) => r[0]);
const ids = { users: [], buzones: [] };
// A diferencia de buzonesCorreo1032: el token lleva el email, porque «Probar
// envío» manda la prueba a `req.user.email` (CRM#1274).
const como = (u) => ({ Authorization: `Bearer ${jwt.sign({ userId: u.id, role: u.role, email: u.email }, process.env.JWT_SECRET, { expiresIn: '10m' })}` });

let SUPER;

beforeAll(async () => {
  const email = `super.${MARCA.toLowerCase()}@${dom}`;
  const u = await one(
    `INSERT INTO users (nombre, email, password_hash, role) VALUES ($1, $2, 'x', 'superadmin') RETURNING id, role`,
    [`${MARCA} Super`, email]);
  ids.users.push(u.id);
  SUPER = { ...u, email };
}, 60000);

afterEach(async () => {
  vi.unstubAllEnvs();
  // Borrar los buzones de cada prueba al terminar, y no solo al final del
  // archivo: mientras quedan activos, `buzonesCorreo1032.test.js` (que corre en
  // paralelo y asume la tabla vacía para probar el .env) los ve y falla.
  if (ids.buzones.length) {
    await q('DELETE FROM correo_buzones WHERE id = ANY($1::int[])', [ids.buzones]);
    ids.buzones.length = 0;
  }
});

afterAll(async () => {
  const intenta = (sql, p) => q(sql, p).catch(() => {});
  await intenta('DELETE FROM user_activity_log WHERE user_id = ANY($1::int[])', [ids.users]);
  await intenta('DELETE FROM correo_buzones WHERE id = ANY($1::int[])', [ids.buzones]);
  await intenta('DELETE FROM users WHERE id = ANY($1::int[])', [ids.users]);
  await pool.end();
}, 60000);

async function conectar(cuerpo) {
  const r = await request.post('/api/correos/buzones').set(como(SUPER)).send(cuerpo);
  if (r.body?.data?.id) ids.buzones.push(r.body.data.id);
  return r;
}

describe('el registro de credenciales ahora cubre Buzones (CRM#1274)', () => {
  it('conectar un buzón con SMTP anota el IMAP y el SMTP, sin ninguna contraseña', async () => {
    const direccion = `fact1@${dom}`;
    const r = await conectar({
      nombre: 'Facturación', direccion, clave: CLAVE_BUENA, usuario: `imap@${dom}`,
      project_id: null, smtp_mismo: true,
    });
    expect(r.status).toBe(201);
    expect(r.body.data.smtp_configurado).toBe(true);

    const imap = await historial({ servicio: 'correo_imap', userId: SUPER.id });
    const smtp = await historial({ servicio: 'correo_smtp', userId: SUPER.id });
    expect(imap.find((f) => f.action === 'credencial.crear' && f.details.id === r.body.data.id)).toBeTruthy();
    expect(smtp.find((f) => f.action === 'credencial.crear' && f.details.id === r.body.data.id)).toBeTruthy();
    // La regla del archivo: nunca un valor de credencial, solo el qué.
    const fila = smtp.find((f) => f.details.id === r.body.data.id);
    expect(Object.keys(fila.details).sort()).toEqual(['entorno', 'id', 'project_id', 'servicio'].sort());
  });

  it('cambiar el servidor SMTP anota correo_smtp.cambiar', async () => {
    const direccion = `fact2@${dom}`;
    const creado = await conectar({
      nombre: 'Facturación 2', direccion, clave: CLAVE_BUENA, usuario: `imap@${dom}`,
      project_id: null, smtp_mismo: true,
    });
    // Tocar SOLO `copiar_en_enviados` no anota: no es una credencial, no cambia
    // ninguna conexión. Aquí se cambia de verdad el puerto del SMTP, con su
    // contraseña (molinangel 28/12: «misma clave» ya no la salta).
    const r = await request.patch(`/api/correos/buzones/${creado.body.data.id}`).set(como(SUPER))
      .send({ smtp_puerto: 587, smtp_clave: CLAVE_BUENA });
    expect(r.status).toBe(200);
    const smtp = await historial({ servicio: 'correo_smtp', userId: SUPER.id });
    expect(smtp.find((f) => f.action === 'credencial.cambiar' && f.details.id === creado.body.data.id)).toBeTruthy();
  });

  it('cambiar SMTP: «misma clave» no salta la contraseña si cambia el puerto (molinangel 28/12)', async () => {
    const direccion = `fact2b@${dom}`;
    const creado = await conectar({
      nombre: 'Facturación 2b', direccion, clave: CLAVE_BUENA, usuario: `imap@${dom}`,
      project_id: null, smtp_mismo: true,
    });
    const r = await request.patch(`/api/correos/buzones/${creado.body.data.id}`).set(como(SUPER))
      .send({ smtp_mismo: true, smtp_puerto: 587 });
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('CLAVE_OBLIGATORIA');
  });

  it('quitar un buzón con SMTP anota el borrado de los dos', async () => {
    const direccion = `fact3@${dom}`;
    const creado = await conectar({
      nombre: 'Facturación 3', direccion, clave: CLAVE_BUENA, usuario: `imap@${dom}`,
      project_id: null, smtp_mismo: true,
    });
    const r = await request.delete(`/api/correos/buzones/${creado.body.data.id}`).set(como(SUPER));
    expect(r.status).toBe(200);

    const imap = await historial({ servicio: 'correo_imap', userId: SUPER.id });
    const smtp = await historial({ servicio: 'correo_smtp', userId: SUPER.id });
    expect(imap.find((f) => f.action === 'credencial.borrar' && f.details.id === creado.body.data.id)).toBeTruthy();
    expect(smtp.find((f) => f.action === 'credencial.borrar' && f.details.id === creado.body.data.id)).toBeTruthy();
  });

  it('«Probar» el IMAP (la ruta de siempre) también queda anotado', async () => {
    const direccion = `fact4@${dom}`;
    const creado = await conectar({
      nombre: 'Facturación 4', direccion, clave: CLAVE_BUENA, usuario: `imap@${dom}`, project_id: null,
    });
    const r = await request.post(`/api/correos/buzones/${creado.body.data.id}/probar`).set(como(SUPER)).send({});
    expect(r.status).toBe(200);
    expect(r.body.data.ok).toBe(true);

    const imap = await historial({ servicio: 'correo_imap', userId: SUPER.id });
    expect(imap.find((f) => f.action === 'credencial.probar' && f.details.id === creado.body.data.id)).toBeTruthy();
  });
});

describe('«Probar envío» (CRM#1274)', () => {
  it('sin SMTP configurado, 400 y no manda nada', async () => {
    const direccion = `sololeer@${dom}`;
    const creado = await conectar({
      nombre: 'Solo lee', direccion, clave: CLAVE_BUENA, usuario: `imap@${dom}`, project_id: null,
    });
    const antes = mandados.length;
    const r = await request.post(`/api/correos/buzones/${creado.body.data.id}/probar-envio`).set(como(SUPER)).send({});
    expect(r.status).toBe(400);
    expect(mandados.length).toBe(antes);
  });

  it('fuera de la lista blanca de pruebas, no manda (y no hay EMAIL_LISTA_BLANCA)', async () => {
    vi.stubEnv('EMAIL_LISTA_BLANCA', '');
    const direccion = `sale1@${dom}`;
    const creado = await conectar({
      nombre: 'Sale 1', direccion, clave: CLAVE_BUENA, usuario: `imap@${dom}`,
      project_id: null, smtp_mismo: true,
    });
    const antes = mandados.length;
    const r = await request.post(`/api/correos/buzones/${creado.body.data.id}/probar-envio`).set(como(SUPER)).send({});
    expect(r.status).toBe(400);
    expect(mandados.length).toBe(antes);
  });

  it('en la lista blanca, manda la prueba y lo anota', async () => {
    vi.stubEnv('EMAIL_LISTA_BLANCA', SUPER.email);
    const direccion = `sale2@${dom}`;
    const creado = await conectar({
      nombre: 'Sale 2', direccion, clave: CLAVE_BUENA, usuario: `imap@${dom}`,
      project_id: null, smtp_mismo: true,
    });
    const r = await request.post(`/api/correos/buzones/${creado.body.data.id}/probar-envio`).set(como(SUPER)).send({});
    expect(r.status).toBe(200);
    expect(r.body.data.sent).toBe(true);
    expect(mandados.at(-1)).toMatchObject({ de: direccion, para: SUPER.email });

    const smtp = await historial({ servicio: 'correo_smtp', userId: SUPER.id });
    expect(smtp.find((f) => f.action === 'credencial.probar' && f.details.id === creado.body.data.id)).toBeTruthy();
  });
});