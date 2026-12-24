import {
  describe, it, expect, beforeAll, afterAll, vi,
} from 'vitest';

// Brevo de mentira: solo se mira CON QUÉ se le pidió que mandara el correo.
const { envios } = vi.hoisted(() => ({ envios: { hechos: [] } }));
vi.mock('../src/shared/services/brevo.service.js', () => ({
  sendEmail: vi.fn(async (c) => { envios.hechos.push(c); return { sent: true }; }),
}));

import express from 'express';
import supertest from 'supertest';
import jwt from 'jsonwebtoken';
import { query } from '../src/shared/config/db.js';
import { errorHandler } from '../src/shared/middleware/errorHandler.js';
import feedbackModule from '../src/modules/feedback/index.js';
import * as service from '../src/modules/feedback/feedback.service.js';

/**
 * #1132 (punto 6 de la auditoría #593): la ficha no puede traer el token de
 * la encuesta —es la credencial que la abre sin contraseña—, y el registro
 * de correos tampoco puede guardar el enlace con el token real.
 */

const marca = `f1132${Date.now()}`;
const ids = { users: [], projects: [], leads: [] };
let hayBase = true;
let porQueNo = null;
let proyecto;
let gestora;
let lead;
let lead2;

const uno = async (sql, p) => (await query(sql, p)).rows[0];

const app = express();
app.use(express.json());
app.use(feedbackModule.prefix, feedbackModule.router);
app.use(errorHandler);
const como = (user) => {
  const token = jwt.sign({ userId: user.id, role: user.role }, process.env.JWT_SECRET);
  return (url) => supertest(app).get(url).set('Authorization', `Bearer ${token}`);
};

beforeAll(async () => {
  try {
    proyecto = (await uno('INSERT INTO projects (nombre, slug, webhook_api_key) VALUES ($1, $2, $3) RETURNING id',
      [`Campus ${marca}`, `campus-${marca}`, `${marca}-key`])).id;
    ids.projects.push(proyecto);
    gestora = await uno("INSERT INTO users (nombre, email, password_hash, role) VALUES ($1, $2, 'x', 'gestor') RETURNING id, role",
      [`gestora ${marca}`, `gestora@${marca}.test`]);
    ids.users.push(gestora.id);
    await query('INSERT INTO user_projects (user_id, project_id, active) VALUES ($1, $2, true)', [gestora.id, proyecto]);
    lead = (await uno('INSERT INTO leads (project_id, nombre, email, responsable_id) VALUES ($1, $2, $3, $4) RETURNING id',
      [proyecto, `Prospecto ${marca}`, `prospecto@${marca}.test`, gestora.id])).id;
    ids.leads.push(lead);
    lead2 = (await uno('INSERT INTO leads (project_id, nombre, email, responsable_id) VALUES ($1, $2, $3, $4) RETURNING id',
      [proyecto, `Prospecto2 ${marca}`, `prospecto2@${marca}.test`, gestora.id])).id;
    ids.leads.push(lead2);
  } catch (err) {
    hayBase = false;
    porQueNo = err.message;
  }
});

afterAll(async () => {
  for (const [sql, p] of [
    ['DELETE FROM email_envios WHERE clave = $1', [`feedback:${lead2}`]],
    ['DELETE FROM feedback_envios WHERE lead_id = ANY($1::int[])', [ids.leads]],
    ['DELETE FROM leads WHERE id = ANY($1::int[])', [ids.leads]],
    ['DELETE FROM user_projects WHERE user_id = ANY($1::int[])', [ids.users]],
    ['DELETE FROM users WHERE id = ANY($1::int[])', [ids.users]],
    ['DELETE FROM projects WHERE id = ANY($1::int[])', [ids.projects]],
  ]) {
    try { await query(sql, p); } catch { /* sigue limpiando */ }
  }
});

describe('la ficha no devuelve el token de la encuesta (#1132, punto 6 de #593)', () => {
  it('contra la que probar', () => { expect(hayBase, porQueNo || '').toBe(true); });

  it('GET /api/feedback/lead/:leadId no trae el token', async () => {
    if (!hayBase) return;
    const token = `t1132${marca}`.padEnd(24, 'x');
    await query(
      "INSERT INTO feedback_envios (lead_id, project_id, disparador, estado, token, email) VALUES ($1, $2, 'dia7', 'enviado', $3, 'x@x.test')",
      [lead, proyecto, token]);
    const res = await como(gestora)(`/api/feedback/lead/${lead}`);
    expect(res.status).toBe(200);
    expect(res.body.data).not.toHaveProperty('token');
    expect(JSON.stringify(res.body)).not.toContain(token);
  });

  it('el enlace de la encuesta no se guarda en el registro de correos', async () => {
    if (!hayBase) return;
    envios.hechos.length = 0;
    const r = await service.pedirFeedback(lead2, 'dia7');
    expect(r).toBeTruthy();
    expect(envios.hechos).toHaveLength(1);
    const [correo] = envios.hechos;
    // El correo que de verdad sale SÍ lleva el enlace con el token: si no, la
    // persona no podría contestar la encuesta.
    expect(correo.htmlContent).toContain(r.token);
    // Lo que queda ANOTADO en el registro de correos, no.
    expect(correo.cuerpoGuardado).toBeTruthy();
    expect(correo.cuerpoGuardado).not.toContain(r.token);
  });
});