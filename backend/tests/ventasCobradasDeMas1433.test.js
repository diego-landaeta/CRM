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
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ comentario: 'QA: mover el sobrante a otra venta con sitio' });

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
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ comentario: 'QA: intento sin sitio en destino' });

    expect(res.status).toBe(400);
    expect(res.body.error?.code || res.body.code).toBe('OVERPAY');
  });

  it('responde 404 si el cobro no existe', async () => {
    const destinoId = await crearVenta({ total: 300, pagado: 0 });
    const res = await request.patch(`/api/conversions/payments/999999999/mover/${destinoId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ comentario: 'QA: cobro inexistente' });
    expect(res.status).toBe(404);
  });
});

// Revisión de Diego (14/12) y molinangel (28/12): mismo campus, mover también
// el cargo de Stripe, comisión de tutor, comentario obligatorio y rastro del
// movimiento (puerto de CRM-ISEIE#1130, sin el buscador de #1143).
describe('PATCH .../mover — reglas de dinero (revisión de Diego 14/12 y molinangel 28/12)', () => {
  it('exige el comentario', async () => {
    const origenId = await crearVenta({ total: 500, pagado: 650 });
    const destinoId = await crearVenta({ total: 300, pagado: 0 });
    const { rows: [pago] } = await pool.query(
      `SELECT id FROM conversion_payments WHERE conversion_id = $1 ORDER BY id DESC LIMIT 1`, [origenId]);

    const res = await request.patch(`/api/conversions/payments/${pago.id}/mover/${destinoId}`)
      .set('Authorization', `Bearer ${adminToken}`).send({});

    expect(res.status).toBe(400);
    expect(res.body.error?.code || res.body.code).toBe('VALIDATION_ERROR');
  });

  it('no mueve un cobro con una proforma numerada (serie fiscal, revisión de Diego 28/11)', async () => {
    const origenId = await crearVenta({ total: 500, pagado: 650 });
    const destinoId = await crearVenta({ total: 300, pagado: 0 });
    const { rows: [pago] } = await pool.query(
      `SELECT id FROM conversion_payments WHERE conversion_id = $1 ORDER BY id DESC LIMIT 1`, [origenId]);
    await pool.query(
      `INSERT INTO invoices (project_id, conversion_id, payment_id, ano, serie, numero, codigo, tipo, estado, fecha_emision,
                             cliente_nombre, cliente_nif, cliente_direccion, cliente_ciudad, cliente_cp, cliente_pais,
                             items, base_imponible, iva_pct, iva_importe, total)
       VALUES ($1, $2, $3, 2026, 'P1433QA', 1, 'P1433QA-2026/0001', 'proforma', 'emitida', CURRENT_DATE, 'x', 'X1234567L',
               'Calle 1', 'Madrid', '28001', 'España', '[]'::jsonb, 150, 0, 0, 150)`,
      [testProjectId, origenId, pago.id]
    );

    const res = await request.patch(`/api/conversions/payments/${pago.id}/mover/${destinoId}`)
      .set('Authorization', `Bearer ${adminToken}`).send({ comentario: 'QA: intento con proforma numerada' });

    expect(res.status).toBe(409);
    expect(res.body.error?.code || res.body.code).toBe('PAYMENT_HAS_INVOICE');
    await pool.query('DELETE FROM invoices WHERE payment_id = $1', [pago.id]);
  });

  it('no mueve un cobro con una comisión de tutor ya pagada', async () => {
    const origenId = await crearVenta({ total: 500, pagado: 650 });
    const destinoId = await crearVenta({ total: 300, pagado: 0 });
    const { rows: [pago] } = await pool.query(
      `SELECT id FROM conversion_payments WHERE conversion_id = $1 ORDER BY id DESC LIMIT 1`, [origenId]);
    await pool.query(
      `INSERT INTO tutor_commissions (payment_id, tutor_id, base_calculo, pct, importe, estado, periodo)
       VALUES ($1, 2, 150, 10, 15, 'pagada', '2026-12')`,
      [pago.id]
    );

    const res = await request.patch(`/api/conversions/payments/${pago.id}/mover/${destinoId}`)
      .set('Authorization', `Bearer ${adminToken}`).send({ comentario: 'QA: intento con comisión de tutor pagada' });

    expect(res.status).toBe(409);
    expect(res.body.error?.code || res.body.code).toBe('PAYMENT_HAS_PAID_COMMISSION');
    await pool.query('DELETE FROM tutor_commissions WHERE payment_id = $1', [pago.id]);
  });

  it('no mueve un cobro a la venta de otro campus', async () => {
    // El admin de prueba (diego@empresa.com) solo ve sus propios campus
    // (veTodoElCrm = solo superadmin/soporte): sin su user_projects en el
    // campus nuevo, el guardia de la ruta ya respondería 404 antes de llegar
    // al DISTINTO_CAMPUS del controlador. Se le da acceso a los dos a propósito,
    // para probar la regla de negocio y no la de alcance.
    const { rows: [admin] } = await pool.query(`SELECT id FROM users WHERE email = 'diego@empresa.com'`);
    const { rows: [otroProyecto] } = await pool.query(
      `INSERT INTO projects (nombre, slug, webhook_api_key) VALUES ('Campus QA 1433', $1, $1) RETURNING id`,
      [`campus-qa-1433-${Date.now()}`]
    );
    await pool.query(
      `INSERT INTO user_projects (user_id, project_id, active) VALUES ($1, $2, true)`,
      [admin.id, otroProyecto.id]
    );
    const origenId = await crearVenta({ total: 500, pagado: 650 });
    const { rows: [destinoOtro] } = await pool.query(
      `INSERT INTO conversions (lead_id, project_id, fecha_inicio, producto_contratado, importe_total, importe_pagado, metodo_pago, fecha_conversion)
       VALUES ($1, $2, '2026-12-01', 'Curso QA otro campus', 300, 0, 'fraccionado', CURRENT_DATE) RETURNING id`,
      [testLeadId, otroProyecto.id]
    );
    const { rows: [pago] } = await pool.query(
      `SELECT id FROM conversion_payments WHERE conversion_id = $1 ORDER BY id DESC LIMIT 1`, [origenId]);

    const res = await request.patch(`/api/conversions/payments/${pago.id}/mover/${destinoOtro.id}`)
      .set('Authorization', `Bearer ${adminToken}`).send({ comentario: 'QA: intento a otro campus' });

    expect(res.status).toBe(400);
    expect(res.body.error?.code || res.body.code).toBe('DISTINTO_CAMPUS');
    await pool.query('DELETE FROM conversions WHERE id = $1', [destinoOtro.id]);
    await pool.query('DELETE FROM user_projects WHERE user_id = $1 AND project_id = $2', [admin.id, otroProyecto.id]);
    await pool.query('DELETE FROM projects WHERE id = $1', [otroProyecto.id]);
  });

  it('mueve el conversion_id del cargo de Stripe junto con el cobro', async () => {
    const origenId = await crearVenta({ total: 500, pagado: 650 });
    const destinoId = await crearVenta({ total: 700, pagado: 0 });
    const { rows: [pago] } = await pool.query(
      `SELECT id FROM conversion_payments WHERE conversion_id = $1 ORDER BY id DESC LIMIT 1`, [origenId]);
    const { rows: [stripePayment] } = await pool.query(
      `INSERT INTO stripe_payments (project_id, stripe_id, type, status, amount, stripe_created_at, conversion_id, conversion_payment_id)
       VALUES ($1, $2, 'payment_intent', 'succeeded', 150, NOW(), $3, $4) RETURNING id`,
      [testProjectId, `pi_qa_1433_${Date.now()}`, origenId, pago.id]
    );

    const res = await request.patch(`/api/conversions/payments/${pago.id}/mover/${destinoId}`)
      .set('Authorization', `Bearer ${adminToken}`).send({ comentario: 'QA: mover con cargo de Stripe' });

    expect(res.status).toBe(200);
    const { rows: [sp] } = await pool.query('SELECT conversion_id FROM stripe_payments WHERE id = $1', [stripePayment.id]);
    expect(sp.conversion_id).toBe(destinoId);
    await pool.query('DELETE FROM stripe_payments WHERE id = $1', [stripePayment.id]);
  });

  it('borra la comisión de tutor PENDIENTE del cobro movido', async () => {
    const origenId = await crearVenta({ total: 500, pagado: 650 });
    const destinoId = await crearVenta({ total: 700, pagado: 0 });
    const { rows: [pago] } = await pool.query(
      `SELECT id FROM conversion_payments WHERE conversion_id = $1 ORDER BY id DESC LIMIT 1`, [origenId]);
    const { rows: [comision] } = await pool.query(
      `INSERT INTO tutor_commissions (payment_id, tutor_id, base_calculo, pct, importe, estado, periodo)
       VALUES ($1, 2, 150, 10, 15, 'pendiente', '2026-12') RETURNING id`,
      [pago.id]
    );

    const res = await request.patch(`/api/conversions/payments/${pago.id}/mover/${destinoId}`)
      .set('Authorization', `Bearer ${adminToken}`).send({ comentario: 'QA: mover con comisión de tutor pendiente' });

    expect(res.status).toBe(200);
    const { rows: c } = await pool.query('SELECT id FROM tutor_commissions WHERE id = $1', [comision.id]);
    expect(c.length).toBe(0);
  });

  it('deja rastro del movimiento en el registro y en las dos fichas', async () => {
    const { rows: [otroLead] } = await pool.query(
      `INSERT INTO leads (project_id, nombre, email, status, responsable_id)
       VALUES ($1, 'Cobrado De Mas Test Lead B', $2, 'en_seguimiento', 2) RETURNING id`,
      [testProjectId, `cobrado-de-mas-1433-b-${Date.now()}@test-conv.com`]
    );
    const origenId = await crearVenta({ total: 500, pagado: 650 });
    const { rows: [destinoOtroAlumno] } = await pool.query(
      `INSERT INTO conversions (lead_id, project_id, fecha_inicio, producto_contratado, importe_total, importe_pagado, metodo_pago, fecha_conversion)
       VALUES ($1, $2, '2026-12-01', 'Curso QA otro alumno', 700, 0, 'fraccionado', CURRENT_DATE) RETURNING id`,
      [otroLead.id, testProjectId]
    );
    createdConversionIds.push(destinoOtroAlumno.id);
    const { rows: [pago] } = await pool.query(
      `SELECT id FROM conversion_payments WHERE conversion_id = $1 ORDER BY id DESC LIMIT 1`, [origenId]);

    const res = await request.patch(`/api/conversions/payments/${pago.id}/mover/${destinoOtroAlumno.id}`)
      .set('Authorization', `Bearer ${adminToken}`).send({ comentario: 'QA: rastro del movimiento' });

    expect(res.status).toBe(200);
    const { rows: [log] } = await pool.query(
      `SELECT details FROM user_activity_log WHERE action = 'cobro_movido' ORDER BY id DESC LIMIT 1`);
    expect(log).toBeTruthy();
    expect(log.details.comentario).toBe('QA: rastro del movimiento');
    const { rows: notas } = await pool.query(
      `SELECT lead_id, nota FROM lead_interactions WHERE lead_id = ANY($1) AND nota LIKE '%rastro del movimiento%'`,
      [[testLeadId, otroLead.id]]
    );
    expect(notas.length).toBe(2);
    await pool.query('DELETE FROM lead_interactions WHERE lead_id = ANY($1)', [[testLeadId, otroLead.id]]);
    await pool.query('DELETE FROM leads WHERE id = $1', [otroLead.id]);
  });

  it('no mueve el cobro propio de un adicional (CRM#1298)', async () => {
    const origenId = await crearVenta({ total: 500, pagado: 0 });
    const destinoId = await crearVenta({ total: 700, pagado: 0 });
    const { rows: [pago] } = await pool.query(
      `INSERT INTO conversion_payments (conversion_id, importe, fecha, metodo, origen) VALUES ($1, 150, CURRENT_DATE, 'transferencia', 'adicional') RETURNING id`,
      [origenId]
    );

    const res = await request.patch(`/api/conversions/payments/${pago.id}/mover/${destinoId}`)
      .set('Authorization', `Bearer ${adminToken}`).send({ comentario: 'QA: intento mover el cobro de un adicional' });

    expect(res.status).toBe(400);
    expect(res.body.error?.code || res.body.code).toBe('PAYMENT_IS_ADICIONAL');
  });

  it('no mueve un cobro que ya tiene una devolución apuntada', async () => {
    const origenId = await crearVenta({ total: 500, pagado: 150 });
    const destinoId = await crearVenta({ total: 700, pagado: 0 });
    const { rows: [pago] } = await pool.query(
      `SELECT id FROM conversion_payments WHERE conversion_id = $1 ORDER BY id DESC LIMIT 1`, [origenId]);
    await pool.query(
      `INSERT INTO conversion_refunds (conversion_id, payment_id, importe, motivo) VALUES ($1, $2, 50, 'QA: devolucion previa')`,
      [origenId, pago.id]
    );

    const res = await request.patch(`/api/conversions/payments/${pago.id}/mover/${destinoId}`)
      .set('Authorization', `Bearer ${adminToken}`).send({ comentario: 'QA: intento mover un cobro con devolucion' });

    expect(res.status).toBe(400);
    expect(res.body.error?.code || res.body.code).toBe('PAYMENT_HAS_REFUND');
    await pool.query('DELETE FROM conversion_refunds WHERE conversion_id = $1', [origenId]);
  });

  it('no da un OVERPAY falso por decimales (1,74 + 150,15 en una venta de 151,89€)', async () => {
    const origenId = await crearVenta({ total: 500, pagado: 150.15 });
    const destinoId = await crearVenta({ total: 151.89, pagado: 1.74 });
    const { rows: [pago] } = await pool.query(
      `SELECT id FROM conversion_payments WHERE conversion_id = $1 ORDER BY id DESC LIMIT 1`, [origenId]);

    const res = await request.patch(`/api/conversions/payments/${pago.id}/mover/${destinoId}`)
      .set('Authorization', `Bearer ${adminToken}`).send({ comentario: 'QA: margen decimal del tope del destino' });

    expect(res.status).toBe(200);
  });

  it('concilia con la cuota pendiente de la venta destino, no solo con la del origen', async () => {
    const origenId = await crearVenta({ total: 500, pagado: 150 });
    const destinoId = await crearVenta({ total: 150, pagado: 0 });
    await pool.query(
      `INSERT INTO conversion_installments (conversion_id, numero, importe_previsto, fecha_vencimiento) VALUES ($1, 1, 150, CURRENT_DATE)`,
      [destinoId]
    );
    const { rows: [pago] } = await pool.query(
      `SELECT id FROM conversion_payments WHERE conversion_id = $1 ORDER BY id DESC LIMIT 1`, [origenId]);

    const res = await request.patch(`/api/conversions/payments/${pago.id}/mover/${destinoId}`)
      .set('Authorization', `Bearer ${adminToken}`).send({ comentario: 'QA: saldar cuotas en destino' });

    expect(res.status).toBe(200);
    const { rows: [cuota] } = await pool.query(
      `SELECT fecha_cobro, payment_id FROM conversion_installments WHERE conversion_id = $1 AND numero = 1`, [destinoId]);
    expect(cuota.fecha_cobro).not.toBeNull();
    expect(cuota.payment_id).toBe(pago.id);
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