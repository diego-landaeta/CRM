import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import supertest from 'supertest';
import jwt from 'jsonwebtoken';

/**
 * CRM#1432 · Facturas: igualar el IVA de las de una misma venta.
 *
 * Decisión de dirección (Diego, 10/12): `emitirFacturaDePago` NO toma el IVA
 * de la venta — queda exactamente como en staging (siempre exenta). El aviso
 * y «Igualar IVA» sí valen como herramienta MANUAL: el tratamiento se elige
 * en el diálogo a partir de lo que ya llevan las facturas emitidas, nunca del
 * IVA de la venta, y si una factura tiene un cobro enlazado (o está pagada a
 * mano) su total no se mueve: se recalcula la base hacia atrás.
 *
 *   npx vitest run tests/igualarIva1432.test.js
 */

const { default: pool } = await import('../src/shared/config/db.js');
const { default: modulo } = await import('../src/modules/invoices/index.js');
const { errorHandler } = await import('../src/shared/middleware/errorHandler.js');
const model = await import('../src/modules/invoices/invoices.model.js');
const { olvidarPermisos } = await import('../src/modules/permissions/permissions.service.js');

const app = express();
app.use(express.json());
app.use(modulo.prefix, modulo.router);
app.use(errorHandler);
const request = supertest(app);

const MARCA = `IG1432${Date.now().toString(36)}`;
const ANO = new Date().getFullYear();
const q = (sql, p) => pool.query(sql, p).then((r) => r.rows);
const one = async (sql, p) => (await q(sql, p))[0];
const ids = { users: [], projects: [], leads: [], conversions: [] };
let P; let ADMIN; let GESTORA; let OTRA; let numeroContador = 0;

const como = (u) => ({ Authorization: `Bearer ${jwt.sign({ userId: u.id, role: u.role }, process.env.JWT_SECRET, { expiresIn: '10m' })}` });

async function venta({ ivaExento = false, ivaPct = 21, ivaIncluido = false } = {}) {
  const lead = await one(
    `INSERT INTO leads (nombre, email, project_id) VALUES ($1, $2, $3) RETURNING id`,
    [`${MARCA} alumna`, `${MARCA.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}@test.com`, P]);
  ids.leads.push(lead.id);
  const conv = await one(
    `INSERT INTO conversions (lead_id, project_id, producto_contratado, importe_total, importe_pagado,
                              iva_exento, iva_pct, iva_incluido, fecha_conversion)
     VALUES ($1, $2, 'Máster', 1000, 0, $3, $4, $5, CURRENT_DATE) RETURNING id`,
    [lead.id, P, ivaExento, ivaPct, ivaIncluido]);
  ids.conversions.push(conv.id);
  return conv.id;
}

async function factura(conversionId, {
  ivaPct = 0, ivaIncluido = false, baseImponible = 100, total = 100, estado = 'emitida',
  sentAt = null, anuladaAt = null, items = [], pdfPath = null,
  paymentId = null, fechaPago = null, moneda = 'EUR', tipo = 'normal', rectificaId = null,
} = {}) {
  numeroContador += 1;
  const r = await one(
    `INSERT INTO invoices (project_id, conversion_id, ano, numero, codigo, tipo, estado,
                           cliente_nombre, cliente_nif, cliente_direccion, cliente_ciudad, cliente_cp, cliente_pais,
                           items, base_imponible, iva_pct, iva_incluido, iva_importe, total, sent_at, anulada_at, motivo_anulacion, pdf_path,
                           payment_id, fecha_pago, moneda, rectifica_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'X1234567L', '—', '—', '—', '—', $9::jsonb, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)
     RETURNING id`,
    [P, conversionId, ANO, numeroContador, `${MARCA}-${Math.random().toString(36).slice(2, 8)}`, tipo, estado,
     `${MARCA} Cliente`, JSON.stringify(items), baseImponible, ivaPct, ivaIncluido, total - baseImponible, total, sentAt, anuladaAt,
     anuladaAt ? 'Motivo de prueba' : null, pdfPath, paymentId, fechaPago, moneda, rectificaId]);
  return r.id;
}

beforeAll(async () => {
  const emisor = await one(
    `INSERT INTO invoice_issuers (razon_social, nif, serie, activo) VALUES ($1, 'B12345674', 'IG', true) RETURNING id`,
    [`${MARCA} S.L.`]);
  ids.emisor = emisor.id;
  P = (await one(
    `INSERT INTO projects (nombre, slug, webhook_api_key, factura_serie_default, sociedad_emisora_id) VALUES ($1, $2, $3, 'IG', $4) RETURNING id`,
    [`${MARCA} campus`, `${MARCA.toLowerCase()}-a`, `${MARCA}-k`, emisor.id])).id;
  ids.projects.push(P);
  ADMIN = await one(`INSERT INTO users (nombre, email, password_hash, role) VALUES ($1, $2, 'x', 'admin') RETURNING id, role`,
    [`${MARCA} admin`, `admin@${MARCA.toLowerCase()}.test`]);
  ids.users.push(ADMIN.id);
  await q('INSERT INTO user_projects (user_id, project_id) VALUES ($1, $2)', [ADMIN.id, P]);

  GESTORA = await one(`INSERT INTO users (nombre, email, password_hash, role) VALUES ($1, $2, 'x', 'gestor') RETURNING id, role`,
    [`${MARCA} gestora`, `gestora@${MARCA.toLowerCase()}.test`]);
  ids.users.push(GESTORA.id);
  await q('INSERT INTO user_projects (user_id, project_id) VALUES ($1, $2)', [GESTORA.id, P]);

  OTRA = await one(`INSERT INTO users (nombre, email, password_hash, role) VALUES ($1, $2, 'x', 'gestor') RETURNING id, role`,
    [`${MARCA} otra`, `otra@${MARCA.toLowerCase()}.test`]);
  ids.users.push(OTRA.id);
  await q('INSERT INTO user_projects (user_id, project_id) VALUES ($1, $2)', [OTRA.id, P]);
}, 60000);

afterAll(async () => {
  for (const [sql, v] of [
    [`DELETE FROM user_activity_log WHERE user_id = ANY($1::int[])`, ids.users],
    [`DELETE FROM conversion_payments WHERE conversion_id = ANY($1::int[])`, ids.conversions],
    [`DELETE FROM invoices WHERE conversion_id = ANY($1::int[])`, ids.conversions],
    [`DELETE FROM conversions WHERE id = ANY($1::int[])`, ids.conversions],
    [`DELETE FROM leads WHERE id = ANY($1::int[])`, ids.leads],
    [`DELETE FROM user_projects WHERE user_id = ANY($1::int[])`, ids.users],
    [`DELETE FROM users WHERE id = ANY($1::int[])`, ids.users],
    [`DELETE FROM invoice_sequences WHERE project_id = ANY($1::int[])`, ids.projects],
    [`DELETE FROM projects WHERE id = ANY($1::int[])`, ids.projects],
  ]) {
    await q(sql, [v]);
  }
  if (ids.emisor) await q('DELETE FROM invoice_issuers WHERE id = $1', [ids.emisor]);
});

describe('CRM#1432 · emitirFacturaDePago vuelve a su comportamiento de siempre (decisión de dirección, 10/12)', () => {
  it('venta no exenta al 21 % → la factura del pago sigue saliendo exenta, no toma el IVA de la venta', async () => {
    const convId = await venta({ ivaExento: false, ivaPct: 21, ivaIncluido: false });
    const pago = await one(
      `INSERT INTO conversion_payments (conversion_id, importe, fecha) VALUES ($1, 100, CURRENT_DATE) RETURNING id`,
      [convId]);
    const inv = await model.emitirFacturaDePago(convId, { paymentId: pago.id, importe: 100 }, ADMIN.id);
    expect(Number(inv.iva_pct)).toBe(0);
    expect(Number(inv.iva_importe)).toBe(0);
    expect(Number(inv.base_imponible)).toBeCloseTo(100, 2);
    expect(inv.leyenda_iva).toMatch(/exenta/);
  });

  it('venta exenta → también sigue exenta (sin regresión)', async () => {
    const convId = await venta({ ivaExento: true, ivaPct: 21, ivaIncluido: false });
    const pago = await one(
      `INSERT INTO conversion_payments (conversion_id, importe, fecha) VALUES ($1, 55, CURRENT_DATE) RETURNING id`,
      [convId]);
    const inv = await model.emitirFacturaDePago(convId, { paymentId: pago.id, importe: 55 }, ADMIN.id);
    expect(Number(inv.iva_pct)).toBe(0);
    expect(Number(inv.iva_importe)).toBe(0);
    expect(inv.leyenda_iva).toMatch(/exenta/);
  });
});

describe('CRM#1432 · detección (by-conversion trae los campos de IVA)', () => {
  it('devuelve iva_pct, iva_incluido, base_imponible y sent_at de cada factura', async () => {
    const convId = await venta();
    await factura(convId, { ivaPct: 0, baseImponible: 100, total: 100 });
    await factura(convId, { ivaPct: 21, ivaIncluido: true, baseImponible: 82.64, total: 100 });
    const r = await request.get(`/api/invoices/by-conversion/${convId}?todas=1`).set(como(ADMIN));
    expect(r.status).toBe(200);
    expect(r.body.data).toHaveLength(2);
    for (const f of r.body.data) {
      expect(f).toHaveProperty('iva_pct');
      expect(f).toHaveProperty('iva_incluido');
      expect(f).toHaveProperty('base_imponible');
      expect(f).toHaveProperty('sent_at');
    }
  });
});

describe('CRM#1432 · POST /by-conversion/:id/igualar-iva', () => {
  it('iguala las facturas sin enviar; deja intacta la ya enviada; ignora la anulada', async () => {
    const convId = await venta({ ivaExento: false, ivaPct: 21, ivaIncluido: false });
    const exenta = await factura(convId, { ivaPct: 0, baseImponible: 100, total: 100 });
    const enviada = await factura(convId, { ivaPct: 0, baseImponible: 50, total: 50, sentAt: new Date().toISOString() });
    const anulada = await factura(convId, { ivaPct: 0, baseImponible: 30, total: 30, anuladaAt: new Date().toISOString() });

    const r = await request.post(`/api/invoices/by-conversion/${convId}/igualar-iva`).set(como(ADMIN))
      .send({ ivaPct: 21, ivaIncluido: false });
    expect(r.status).toBe(200);
    expect(r.body.data.actualizadas.map((f) => f.id)).toEqual([exenta]);
    expect(r.body.data.noActualizables.map((f) => f.id)).toEqual([enviada]);

    const filaExenta = await one('SELECT * FROM invoices WHERE id = $1', [exenta]);
    expect(Number(filaExenta.iva_pct)).toBe(21);
    expect(Number(filaExenta.base_imponible)).toBeCloseTo(100, 2); // la base no cambia
    expect(Number(filaExenta.iva_importe)).toBeCloseTo(21, 2);
    expect(Number(filaExenta.total)).toBeCloseTo(121, 2);

    const filaEnviada = await one('SELECT * FROM invoices WHERE id = $1', [enviada]);
    expect(Number(filaEnviada.iva_pct)).toBe(0); // no se tocó

    const filaAnulada = await one('SELECT * FROM invoices WHERE id = $1', [anulada]);
    expect(Number(filaAnulada.iva_pct)).toBe(0); // no se tocó

    const log = await one(
      `SELECT * FROM user_activity_log WHERE user_id = $1 AND action = 'factura.igualar_iva' ORDER BY id DESC LIMIT 1`,
      [ADMIN.id]);
    expect(log).toBeTruthy();
    expect(log.details.conversion_id).toBe(convId);
    expect(log.details.facturas_actualizadas).toHaveLength(1);
    expect(log.details.facturas_no_actualizables).toHaveLength(1);
  });

  it('body inválido (sin ivaPct) → 400', async () => {
    const convId = await venta();
    const r = await request.post(`/api/invoices/by-conversion/${convId}/igualar-iva`).set(como(ADMIN))
      .send({ ivaIncluido: false });
    expect(r.status).toBe(400);
  });
});

describe('CRM#1432 · revisión de molinangel (24/12): anulada_at, ivaIncluido y líneas/PDF', () => {
  it('by-conversion también distingue la anulada de la vigente (trae anulada_at)', async () => {
    const convId = await venta();
    const vigente = await factura(convId, { ivaPct: 21, baseImponible: 100, total: 121 });
    const anulada = await factura(convId, { ivaPct: 21, baseImponible: 50, total: 60.5, anuladaAt: new Date().toISOString() });

    const r = await request.get(`/api/invoices/by-conversion/${convId}?todas=1`).set(como(ADMIN));
    expect(r.status).toBe(200);
    const filaVigente = r.body.data.find((f) => f.id === vigente);
    const filaAnulada = r.body.data.find((f) => f.id === anulada);
    expect(filaVigente.anulada_at).toBeNull();
    expect(filaAnulada.anulada_at).not.toBeNull();
  });

  it('ivaIncluido=true: el total NO se mueve, baja la base y sube el IVA', async () => {
    const convId = await venta({ ivaExento: false, ivaPct: 21, ivaIncluido: true });
    const factId = await factura(convId, { ivaPct: 0, baseImponible: 100, total: 100 });

    const r = await request.post(`/api/invoices/by-conversion/${convId}/igualar-iva`).set(como(ADMIN))
      .send({ ivaPct: 21, ivaIncluido: true });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.data.actualizadas.map((f) => f.id)).toEqual([factId]);

    const fila = await one('SELECT * FROM invoices WHERE id = $1', [factId]);
    expect(Number(fila.total)).toBeCloseTo(100, 2); // el total NO se movió
    expect(Number(fila.base_imponible)).toBeCloseTo(82.64, 2); // 100 / 1.21
    expect(Number(fila.iva_importe)).toBeCloseTo(17.36, 2);
    expect(fila.iva_incluido).toBe(true);
  });

  it('reescala las líneas (items) en proporción y borra el pdf_path viejo al igualar', async () => {
    const convId = await venta();
    const itemsIniciales = [
      { descripcion: 'Máster', cantidad: 1, precio_unitario: 70, subtotal: 70 },
      { descripcion: 'Apostilla', cantidad: 1, precio_unitario: 30, subtotal: 30 },
    ];
    const factId = await factura(convId, {
      ivaPct: 0, baseImponible: 100, total: 100, items: itemsIniciales, pdfPath: '/tmp/factura-vieja.pdf',
    });

    const r = await request.post(`/api/invoices/by-conversion/${convId}/igualar-iva`).set(como(ADMIN))
      .send({ ivaPct: 21, ivaIncluido: false });
    expect(r.status, JSON.stringify(r.body)).toBe(200);

    const fila = await one('SELECT * FROM invoices WHERE id = $1', [factId]);
    expect(Number(fila.total)).toBeCloseTo(121, 2);
    expect(fila.pdf_path).toBeNull();

    const nuevosItems = Array.isArray(fila.items) ? fila.items : JSON.parse(fila.items);
    const sumaSubtotales = nuevosItems.reduce((acc, it) => acc + Number(it.subtotal), 0);
    expect(sumaSubtotales).toBeCloseTo(121, 2); // las líneas siguen sumando el total nuevo
    expect(Number(nuevosItems[0].subtotal) / Number(nuevosItems[1].subtotal)).toBeCloseTo(70 / 30, 1); // misma proporción
  });
});

describe('CRM#1432 · revisión de molinangel (15/12): cobro, abono, moneda y alcance', () => {
  it('con un cobro enlazado, el total se conserva aunque se elija "sumado aparte" (Diego, 10/12, punto 3)', async () => {
    const convId = await venta();
    const pago = await one(`INSERT INTO conversion_payments (conversion_id, importe, fecha) VALUES ($1, 100, CURRENT_DATE) RETURNING id`, [convId]);
    const factId = await factura(convId, { ivaPct: 0, baseImponible: 100, total: 100, paymentId: pago.id });

    const r = await request.post(`/api/invoices/by-conversion/${convId}/igualar-iva`).set(como(ADMIN))
      .send({ ivaPct: 21, ivaIncluido: false }); // "sumado aparte" normalmente haría crecer el total
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.data.actualizadas.map((f) => f.id)).toEqual([factId]);

    const fila = await one('SELECT * FROM invoices WHERE id = $1', [factId]);
    expect(Number(fila.total)).toBeCloseTo(100, 2); // el total NO se movió: ya está cobrado
    expect(Number(fila.base_imponible)).toBeCloseTo(82.64, 2); // 100 / 1.21
  });

  it('pagada a mano (sin payment_id, con fecha_pago) también conserva el total', async () => {
    const convId = await venta();
    const factId = await factura(convId, {
      ivaPct: 0, baseImponible: 50, total: 50, estado: 'pagada', fechaPago: new Date().toISOString().slice(0, 10),
    });

    const r = await request.post(`/api/invoices/by-conversion/${convId}/igualar-iva`).set(como(ADMIN))
      .send({ ivaPct: 21, ivaIncluido: false });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.data.actualizadas.map((f) => f.id)).toEqual([factId]);

    const fila = await one('SELECT * FROM invoices WHERE id = $1', [factId]);
    expect(Number(fila.total)).toBeCloseTo(50, 2);
  });

  it('con un abono ya enlazado, se excluye (cambiarle el total la descuadraría)', async () => {
    const convId = await venta();
    const factId = await factura(convId, { ivaPct: 0, baseImponible: 100, total: 100 });
    await factura(convId, { tipo: 'rectificativa', rectificaId: factId, baseImponible: -100, total: -100 });

    const r = await request.post(`/api/invoices/by-conversion/${convId}/igualar-iva`).set(como(ADMIN))
      .send({ ivaPct: 21, ivaIncluido: false });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.data.actualizadas).toHaveLength(0);
    expect(r.body.data.noActualizables.map((f) => f.id)).toEqual([factId]);

    const fila = await one('SELECT * FROM invoices WHERE id = $1', [factId]);
    expect(Number(fila.iva_pct)).toBe(0); // no se tocó
  });

  it('en otra moneda, se excluye (el total_divisa no se reescala aquí)', async () => {
    const convId = await venta();
    const factId = await factura(convId, { ivaPct: 0, baseImponible: 100, total: 100, moneda: 'USD' });

    const r = await request.post(`/api/invoices/by-conversion/${convId}/igualar-iva`).set(como(ADMIN))
      .send({ ivaPct: 21, ivaIncluido: false });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.data.actualizadas).toHaveLength(0);
    expect(r.body.data.noActualizables.map((f) => f.id)).toEqual([factId]);
  });

  it('un usuario sin facturas.gestionar/emitir y sin relación con la venta no puede igualarla (mismo alcance que «Corregir»)', async () => {
    const convId = await venta();
    await q('UPDATE conversions SET vendedora_id = $2 WHERE id = $1', [convId, GESTORA.id]);
    const factId = await factura(convId, { ivaPct: 0, baseImponible: 100, total: 100 });

    await q(`INSERT INTO user_permission_overrides (user_id, resource, action, allowed) VALUES ($1, 'facturas', 'gestionar', false)
             ON CONFLICT (user_id, resource, action) DO UPDATE SET allowed = false`, [OTRA.id]);
    await q(`INSERT INTO user_permission_overrides (user_id, resource, action, allowed) VALUES ($1, 'facturas', 'emitir', false)
             ON CONFLICT (user_id, resource, action) DO UPDATE SET allowed = false`, [OTRA.id]);
    olvidarPermisos();
    try {
      const resultado = await model.igualarIvaFacturas({
        conversionId: convId, ivaPct: 21, ivaIncluido: false, userId: OTRA.id, role: 'gestor',
      });
      expect(resultado.actualizadas).toHaveLength(0);
      expect(resultado.noActualizables.map((f) => f.id)).toEqual([factId]);

      const fila = await one('SELECT * FROM invoices WHERE id = $1', [factId]);
      expect(Number(fila.iva_pct)).toBe(0); // no se tocó
    } finally {
      await q(`DELETE FROM user_permission_overrides WHERE user_id = $1 AND resource = 'facturas' AND action IN ('gestionar', 'emitir')`, [OTRA.id]);
      olvidarPermisos();
    }
  });
});