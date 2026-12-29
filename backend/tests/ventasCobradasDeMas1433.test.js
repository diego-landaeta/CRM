import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import supertest from 'supertest';
import app from '../src/app.js';
import pool from '../src/shared/config/db.js';

const request = supertest(app);
let adminToken, testLeadId, testProjectId = 1;
const createdConversionIds = [];

// Las ventas cobradas de más no se pueden crear por la API (el flujo manual
// bloquea el OVERPAY a propósito): se insertan los pagos de más directo en
// la base, simulando lo que de verdad pasa con un cobro automático de
// Stripe (que sí puede superar el total, CRM#1433/CRM-ISEIE#1024).
async function crearVenta({ total, pagado = 0 }) {
  const { rows: [conv] } = await pool.query(
    `INSERT INTO conversions (lead_id, project_id, fecha_inicio, producto_contratado, importe_total, importe_pagado, metodo_pago, fecha_conversion)
     VALUES ($1, $2, '2026-12-01', 'Curso QA 1433', $3, 0, 'fraccionado', CURRENT_DATE) RETURNING id`,
    [testLeadId, testProjectId, total]
  );
  createdConversionIds.push(conv.id);
  if (pagado > 0) {
    await pool.query(
      `INSERT INTO conversion_payments (conversion_id, importe, fecha, metodo)
       VALUES ($1, $2, CURRENT_DATE, 'transferencia')`,
      [conv.id, pagado]
    );
    await pool.query(
      `UPDATE conversions SET importe_pagado = (SELECT COALESCE(SUM(importe), 0) FROM conversion_payments WHERE conversion_id = $1) WHERE id = $1`,
      [conv.id]
    );
  }
  return conv.id;
}

beforeAll(async () => {
  const res = await request.post('/api/auth/login')
    .send({ email: 'diego@empresa.com', password: 'CrmTemp2026!' });
  adminToken = res.body.data.accessToken;

  const { rows } = await pool.query(
    `INSERT INTO leads (project_id, nombre, email, status, responsable_id)
     VALUES ($1, 'Cobrado De Mas Test Lead', 'cobrado-de-mas-1433@test-conv.com', 'en_seguimiento', 2) RETURNING id`,
    [testProjectId]
  );
  testLeadId = rows[0].id;
});

afterAll(async () => {
  for (const id of createdConversionIds) {
    await pool.query('DELETE FROM conversion_payments WHERE conversion_id = $1', [id]);
    await pool.query('DELETE FROM conversions WHERE id = $1', [id]);
  }
  await pool.query('DELETE FROM lead_status_history WHERE lead_id = $1', [testLeadId]);
  await pool.query('DELETE FROM leads WHERE id = $1', [testLeadId]);
  await pool.end();
});

describe('GET /api/conversions?cobradoDeMas=true', () => {
  it('solo devuelve ventas con más cobrado que su importe total', async () => {
    const deMasId = await crearVenta({ total: 500, pagado: 650 });
    const normalId = await crearVenta({ total: 500, pagado: 500 });

    const res = await request.get('/api/conversions')
      .query({ cobradoDeMas: 'true', leadId: testLeadId })
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const ids = res.body.data.map((c) => c.id);
    expect(ids).toContain(deMasId);
    expect(ids).not.toContain(normalId);
  });
});

describe('GET /api/conversions/filas?cobradoDeMas=true', () => {
  it('solo devuelve la fila de la venta cobrada de más, no sus facturas', async () => {
    const deMasId = await crearVenta({ total: 500, pagado: 650 });
    const normalId = await crearVenta({ total: 500, pagado: 500 });
    const hoy = new Date().toISOString().slice(0, 10);

    const res = await request.get('/api/conversions/filas')
      .query({ cobradoDeMas: 'true', from: '2026-01-01', to: hoy })
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const filas = res.body.data.filter((f) => f.venta_id === deMasId || f.venta_id === normalId);
    expect(filas.some((f) => f.venta_id === deMasId && f.tipo === 'venta')).toBe(true);
    expect(filas.some((f) => f.venta_id === normalId)).toBe(false);
  });
});

describe('PATCH /api/conversions/payments/:paymentId/mover/:destinoId', () => {
  it('mueve el cobro que sobra a otra venta con sitio', async () => {
    // El cobro normal (500) y, aparte, el que sobra (150): solo este último se mueve.
    const origenId = await crearVenta({ total: 500, pagado: 500 });
    await pool.query(
      `INSERT INTO conversion_payments (conversion_id, importe, fecha, metodo) VALUES ($1, 150, CURRENT_DATE, 'transferencia')`,
      [origenId]
    );
    await pool.query(
      `UPDATE conversions SET importe_pagado = (SELECT COALESCE(SUM(importe), 0) FROM conversion_payments WHERE conversion_id = $1) WHERE id = $1`,
      [origenId]
    );
    const destinoId = await crearVenta({ total: 300, pagado: 0 });

    const { rows: [pago] } = await pool.query(
      `SELECT id, importe FROM conversion_payments WHERE conversion_id = $1 AND importe = 150`,
      [origenId]
    );

    const res = await request.patch(`/api/conversions/payments/${pago.id}/mover/${destinoId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);

    const [origen, destino] = await Promise.all([
      request.get(`/api/conversions/${origenId}`).set('Authorization', `Bearer ${adminToken}`),
      request.get(`/api/conversions/${destinoId}`).set('Authorization', `Bearer ${adminToken}`),
    ]);
    expect(Number(origen.body.data.importe_pagado)).toBe(500);
    expect(Number(destino.body.data.importe_pagado)).toBe(150);
  });

  it('no mueve el cobro si la venta destino no tiene sitio (OVERPAY)', async () => {
    const origenId = await crearVenta({ total: 500, pagado: 650 });
    const destinoId = await crearVenta({ total: 100, pagado: 100 });

    const { rows: [pago] } = await pool.query(
      `SELECT id FROM conversion_payments WHERE conversion_id = $1 ORDER BY id DESC LIMIT 1`,
      [origenId]
    );

    const res = await request.patch(`/api/conversions/payments/${pago.id}/mover/${destinoId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(400);
    expect(res.body.error?.code || res.body.code).toBe('OVERPAY');
  });

  it('responde 404 si el cobro no existe', async () => {
    const destinoId = await crearVenta({ total: 300, pagado: 0 });
    const res = await request.patch(`/api/conversions/payments/999999999/mover/${destinoId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(404);
  });
});

// Revisión de molinangel (PR #1509): «Devolver» borraba el pago entero aunque
// solo una parte fuera de más. Ahora reduce el pago al importe que corresponde.
describe('PATCH /api/conversions/payments/:paymentId/devolver-exceso', () => {
  it('con un solo pago parcialmente de más, lo reduce en vez de borrarlo', async () => {
    const ventaId = await crearVenta({ total: 500, pagado: 650 });
    const { rows: [pago] } = await pool.query(
      `SELECT id FROM conversion_payments WHERE conversion_id = $1`,
      [ventaId]
    );

    const res = await request.patch(`/api/conversions/payments/${pago.id}/devolver-exceso`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.borrado).toBe(false);
    expect(Number(res.body.data.devuelto)).toBe(150);
    expect(Number(res.body.data.importeFinal)).toBe(500);

    const { rows: [tras] } = await pool.query(
      `SELECT importe FROM conversion_payments WHERE id = $1`,
      [pago.id]
    );
    expect(Number(tras.importe)).toBe(500);

    const ventaRes = await request.get(`/api/conversions/${ventaId}`).set('Authorization', `Bearer ${adminToken}`);
    expect(Number(ventaRes.body.data.importe_pagado)).toBe(500);
  });

  it('con un pago íntegramente de más (venta ya saldada con otro pago), lo borra entero', async () => {
    const ventaId = await crearVenta({ total: 500, pagado: 500 });
    await pool.query(
      `INSERT INTO conversion_payments (conversion_id, importe, fecha, metodo) VALUES ($1, 150, CURRENT_DATE, 'transferencia')`,
      [ventaId]
    );
    await pool.query(
      `UPDATE conversions SET importe_pagado = (SELECT COALESCE(SUM(importe), 0) FROM conversion_payments WHERE conversion_id = $1) WHERE id = $1`,
      [ventaId]
    );
    const { rows: [pago] } = await pool.query(
      `SELECT id FROM conversion_payments WHERE conversion_id = $1 AND importe = 150`,
      [ventaId]
    );

    const res = await request.patch(`/api/conversions/payments/${pago.id}/devolver-exceso`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.borrado).toBe(true);
    expect(Number(res.body.data.devuelto)).toBe(150);

    const { rows: quedan } = await pool.query(
      `SELECT id FROM conversion_payments WHERE id = $1`,
      [pago.id]
    );
    expect(quedan.length).toBe(0);
  });

  it('responde 400 si la venta no tiene cobrado de más', async () => {
    const ventaId = await crearVenta({ total: 500, pagado: 500 });
    const { rows: [pago] } = await pool.query(
      `SELECT id FROM conversion_payments WHERE conversion_id = $1`,
      [ventaId]
    );

    const res = await request.patch(`/api/conversions/payments/${pago.id}/devolver-exceso`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(400);
    expect(res.body.error?.code || res.body.code).toBe('NOT_OVERPAID');
  });

  it('responde 404 si el cobro no existe', async () => {
    const res = await request.patch(`/api/conversions/payments/999999999/devolver-exceso`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(404);
  });
});