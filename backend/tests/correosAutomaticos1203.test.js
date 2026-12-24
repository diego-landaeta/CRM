import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import express from 'express';
import supertest from 'supertest';
import jwt from 'jsonwebtoken';

/**
 * #1203 · Correos automáticos de administración: el informe mensual a la
 * gestoría y los avisos de facturas de colaboradores, desde Configuración →
 * «Correos automáticos».
 *
 * Mismo patrón que «Avisos del sistema» (CRM#1275): la pantalla manda, el
 * `.env` queda de reserva, y cada campo dice de dónde sale. «Último envío»
 * sale de `email_envios` (sin tabla nueva): cada correo ya etiqueta sus
 * envíos reales, y aquí se busca el más reciente por esa etiqueta.
 *
 * La copia diaria NO está aquí (bloqueada por Diego, 03/12/2026): es
 * CRM#745 / CRM-ISEIE#440, no esta tarea.
 *
 * Contra la base LOCAL (tests/setup.js), con la migración 394.
 *
 *   npx vitest run tests/correosAutomaticos1203.test.js
 */

const { default: pool } = await import('../src/shared/config/db.js');
const { errorHandler } = await import('../src/shared/middleware/errorHandler.js');
const { default: correosAutomaticos } = await import('../src/modules/correos-automaticos/index.js');
const { correosActivos } = await import('../src/modules/facturas-colaborador/facturas.emails.js');
const { envEfectivo, leerConfiguracion } = await import('../src/modules/correos-automaticos/correos.configuracion.service.js');
const { clavesPermitidas } = await import('../src/modules/correos-automaticos/correos.catalogo.js');

const app = express();
app.use(express.json());
app.use(correosAutomaticos.prefix, correosAutomaticos.router);
app.use(errorHandler);
const request = supertest(app);

const MARCA = `COR${Date.now().toString(36)}`;
const m = MARCA.toLowerCase();
const q = (sql, p) => pool.query(sql, p).then((r) => r.rows);
const ids = [];
let SUPER; let ADMIN; let GESTOR;

const como = (u) => ({ Authorization: `Bearer ${jwt.sign({ userId: u.id, role: u.role }, process.env.JWT_SECRET, { expiresIn: '10m' })}` });
const listar = (u) => request.get('/api/correos-automaticos').set(como(u));
const uno = (u, id) => request.get(`/api/correos-automaticos/${id}`).set(como(u));
const guardar = (u, id, cambios) => request.put(`/api/correos-automaticos/${id}`).set(como(u)).send({ cambios });
const probar = (u, id) => request.post(`/api/correos-automaticos/${id}/probar`).set(como(u));
const correoDe = (body, id) => body.data.find((c) => c.id === id);

const VARIABLES_ENV = [
  'INFORME_MENSUAL_ACTIVO', 'INFORME_MENSUAL_PARA', 'INFORME_MENSUAL_PARA_CEDIA',
  'INFORME_MENSUAL_EMPRESAS', 'INFORME_MENSUAL_DIA', 'INFORME_MENSUAL_HORA',
  'FACTURAS_COLABORADOR_CORREOS_ACTIVOS',
];
const envAntes = Object.fromEntries(VARIABLES_ENV.map((k) => [k, process.env[k]]));

async function limpiarConfig() {
  await q('DELETE FROM correos_configuracion');
  await q('DELETE FROM correos_configuracion_auditoria');
}

async function limpiarEnvios() {
  await q(`DELETE FROM email_envios WHERE destinatarios LIKE $1 OR clave LIKE $2`, [`%@${m}.test%`, `${MARCA}%`]);
}

beforeAll(async () => {
  const persona = async (n, role) => {
    const [u] = await q(`INSERT INTO users (nombre, email, password_hash, role) VALUES ($1, $2, 'x', $3) RETURNING id, role`,
      [`${MARCA} ${n}`, `${n}@${m}.test`, role]);
    ids.push(u.id);
    return u;
  };
  SUPER = await persona('super', 'superadmin');
  ADMIN = await persona('admin', 'admin');
  GESTOR = await persona('gestor', 'gestor');
  await limpiarConfig();
}, 60000);

afterEach(async () => {
  for (const k of VARIABLES_ENV) {
    if (envAntes[k] === undefined) delete process.env[k]; else process.env[k] = envAntes[k];
  }
  await limpiarConfig();
  await limpiarEnvios();
});

afterAll(async () => {
  await q(`DELETE FROM user_activity_log WHERE user_id = ANY($1::int[])`, [ids]);
  await q('DELETE FROM users WHERE id = ANY($1::int[])', [ids]);
  await pool.end();
}, 60000);

describe('el catálogo: los dos correos administrables', () => {
  it('informe_mensual y facturas_colaborador, sin copia_diaria', async () => {
    const r = await listar(SUPER);
    expect(r.status).toBe(200);
    expect(r.body.data.map((c) => c.id).sort()).toEqual(['facturas_colaborador', 'informe_mensual']);
    expect(correoDe(r.body, 'informe_mensual').campos).toMatchObject({
      activo: expect.anything(), destinatarios: expect.anything(), destinatariosCedia: expect.anything(),
      empresas: expect.anything(), dia: expect.anything(), hora: expect.anything(),
    });
    expect(Object.keys(correoDe(r.body, 'facturas_colaborador').campos)).toEqual(['activo']);
  });

  it('solo las variables reales: sin los dos interruptores que no existen (hallazgo A)', () => {
    const permitidas = clavesPermitidas();
    expect(permitidas.has('FACTURAS_COLABORADOR_CORREOS_ACTIVOS')).toBe(true);
    expect(permitidas.has('FACTURAS_COLABORADOR_LLEGADAS_DISABLED')).toBe(false);
    expect(permitidas.has('FACTURAS_COLABORADOR_POR_PAGAR_DISABLED')).toBe(false);
  });
});

describe('de dónde sale cada campo: pantalla, servidor o sin configurar', () => {
  it('sin nada en ningún sitio: "activo" sin configurar, vale "false"', async () => {
    delete process.env.INFORME_MENSUAL_ACTIVO;
    const r = await uno(SUPER, 'informe_mensual');
    expect(r.status).toBe(200);
    expect(r.body.data.campos.activo).toMatchObject({ valor: 'false', origen: 'defecto', servidor: null });
  });

  it('solo en el .env: el del servidor', async () => {
    process.env.INFORME_MENSUAL_ACTIVO = 'true';
    const r = await uno(SUPER, 'informe_mensual');
    expect(r.body.data.campos.activo).toMatchObject({ valor: 'true', origen: 'servidor', servidor: 'true' });
  });

  it('puesto en el CRM: manda sobre el servidor', async () => {
    process.env.INFORME_MENSUAL_ACTIVO = 'true';
    const r = await guardar(ADMIN, 'informe_mensual', { activo: false });
    expect(r.status).toBe(200);
    expect(r.body.data.campos.activo).toMatchObject({ valor: 'false', origen: 'pantalla', servidor: 'true' });
    expect(r.body.data.cambiados).toEqual(['activo']);
  });

  it('devolver al servidor: null quita la fila y vuelve a mandar el .env', async () => {
    process.env.INFORME_MENSUAL_ACTIVO = 'true';
    await guardar(ADMIN, 'informe_mensual', { activo: false });
    const r = await guardar(ADMIN, 'informe_mensual', { activo: null });
    expect(r.status).toBe(200);
    expect(r.body.data.campos.activo).toMatchObject({ valor: 'true', origen: 'servidor' });
  });
});

describe('se valida lo que se guarda', () => {
  it('rechaza un correo con formato inválido en destinatarios', async () => {
    const r = await guardar(ADMIN, 'informe_mensual', { destinatarios: 'no-es-un-correo' });
    expect(r.status).toBe(400);
  });

  it('acepta una lista de correos separados por coma', async () => {
    const r = await guardar(ADMIN, 'informe_mensual', { destinatarios: 'a@gestoria.test, b@gestoria.test' });
    expect(r.status).toBe(200);
    expect(r.body.data.campos.destinatarios.valor).toBe('a@gestoria.test, b@gestoria.test');
  });

  it('rechaza un día fuera de 1-28', async () => {
    expect((await guardar(ADMIN, 'informe_mensual', { dia: 0 })).status).toBe(400);
    expect((await guardar(ADMIN, 'informe_mensual', { dia: 29 })).status).toBe(400);
  });

  it('acepta un día válido', async () => {
    const r = await guardar(ADMIN, 'informe_mensual', { dia: 5 });
    expect(r.status).toBe(200);
    expect(r.body.data.campos.dia.valor).toBe('5');
  });

  it('rechaza una hora mal formada', async () => {
    expect((await guardar(ADMIN, 'informe_mensual', { hora: '25:00' })).status).toBe(400);
    expect((await guardar(ADMIN, 'informe_mensual', { hora: 'nueve' })).status).toBe(400);
  });

  it('acepta una hora HH:MM', async () => {
    const r = await guardar(ADMIN, 'informe_mensual', { hora: '09:00' });
    expect(r.status).toBe(200);
    expect(r.body.data.campos.hora.valor).toBe('09:00');
  });

  it('rechaza un campo que no es de ese correo', async () => {
    const r = await guardar(ADMIN, 'facturas_colaborador', { dia: 5 });
    expect(r.status).toBe(400);
  });

  it('un correo desconocido da 404', async () => {
    expect((await uno(ADMIN, 'copia_diaria')).status).toBe(404);
    expect((await guardar(ADMIN, 'copia_diaria', { activo: true })).status).toBe(404);
  });

  it('sin cambios que guardar da 400', async () => {
    const r = await guardar(ADMIN, 'informe_mensual', {});
    expect(r.status).toBe(400);
  });
});

describe('solo admin (y superadmin, siempre)', () => {
  it('un gestor no puede ver ni guardar ni probar', async () => {
    expect((await listar(GESTOR)).status).toBe(403);
    expect((await uno(GESTOR, 'informe_mensual')).status).toBe(403);
    expect((await guardar(GESTOR, 'informe_mensual', { activo: true })).status).toBe(403);
    expect((await probar(GESTOR, 'informe_mensual')).status).toBe(403);
  });

  it('admin y superadmin sí pueden', async () => {
    expect((await listar(ADMIN)).status).toBe(200);
    expect((await listar(SUPER)).status).toBe(200);
  });
});

describe('«mandar una prueba a mi correo»', () => {
  it('manda solo a quien la pide, aunque el correo esté apagado', async () => {
    delete process.env.INFORME_MENSUAL_ACTIVO;
    const r = await probar(ADMIN, 'informe_mensual');
    expect(r.status).toBe(200);
    expect(typeof r.body.data.enviado).toBe('boolean');
  });

  it('una prueba NO cuenta como el «último envío» del correo real', async () => {
    await probar(ADMIN, 'informe_mensual');
    const r = await uno(ADMIN, 'informe_mensual');
    expect(r.body.data.ultimoEnvio).toBeNull();
  });

  it('un correo desconocido da 404', async () => {
    expect((await probar(ADMIN, 'copia_diaria')).status).toBe(404);
  });
});

describe('«último envío»: el envío real más reciente, de email_envios', () => {
  it('sin envíos todavía, null', async () => {
    const r = await uno(ADMIN, 'informe_mensual');
    expect(r.body.data.ultimoEnvio).toBeNull();
  });

  it('con un envío real registrado, lo muestra con su resultado', async () => {
    await q(
      `INSERT INTO email_envios (destinatarios, asunto, etiquetas, estado, created_at)
       VALUES ($1, 'Informe mensual', ARRAY['informe-mensual'], 'enviado', NOW() - interval '1 day')`,
      [`gestoria@${m}.test`],
    );
    const r = await uno(ADMIN, 'informe_mensual');
    expect(r.body.data.ultimoEnvio).toMatchObject({ estado: 'enviado' });
  });

  it('con dos envíos, el más reciente manda', async () => {
    await q(
      `INSERT INTO email_envios (destinatarios, asunto, etiquetas, estado, created_at)
       VALUES ($1, 'Informe mensual', ARRAY['informe-mensual'], 'enviado', NOW() - interval '2 day')`,
      [`gestoria@${m}.test`],
    );
    await q(
      `INSERT INTO email_envios (destinatarios, asunto, etiquetas, estado, created_at)
       VALUES ($1, 'Informe mensual', ARRAY['informe-mensual'], 'fallido', NOW())`,
      [`gestoria@${m}.test`],
    );
    const r = await uno(ADMIN, 'informe_mensual');
    expect(r.body.data.ultimoEnvio).toMatchObject({ estado: 'fallido' });
  });
});

describe('queda en el Registro, sin los valores', () => {
  it('anota qué correo y qué campos se tocaron, nunca el valor', async () => {
    await guardar(ADMIN, 'informe_mensual', { destinatarios: `secreto-que-no-debe-salir@${m}.test` });
    const [fila] = await q(
      `SELECT * FROM user_activity_log WHERE user_id = $1 AND action = 'correos_automaticos.editar' ORDER BY id DESC LIMIT 1`,
      [ADMIN.id],
    );
    expect(fila).toBeTruthy();
    expect(fila.details.correoId).toBe('informe_mensual');
    expect(fila.details.campos).toContain('destinatarios');
    expect(JSON.stringify(fila.details)).not.toContain('secreto-que-no-debe-salir');
  });
});

describe('se usa de verdad: facturas de colaboradores lee la pantalla primero', () => {
  it('sin nada guardado, vale lo del .env', async () => {
    process.env.FACTURAS_COLABORADOR_CORREOS_ACTIVOS = 'true';
    expect(await correosActivos()).toBe(true);
    process.env.FACTURAS_COLABORADOR_CORREOS_ACTIVOS = 'false';
    expect(await correosActivos()).toBe(false);
  });

  it('lo guardado en la pantalla manda sobre el .env', async () => {
    process.env.FACTURAS_COLABORADOR_CORREOS_ACTIVOS = 'true';
    await guardar(ADMIN, 'facturas_colaborador', { activo: false });
    expect(await correosActivos()).toBe(false);
  });
});

describe('envEfectivo(): el entorno con lo guardado en pantalla por encima', () => {
  it('sin nada guardado, es igual a process.env', async () => {
    process.env.INFORME_MENSUAL_DIA = '1';
    const efectivo = await envEfectivo('INFORME_MENSUAL_');
    expect(efectivo.INFORME_MENSUAL_DIA).toBe('1');
  });

  it('lo guardado en la pantalla manda, y no toca otro prefijo', async () => {
    process.env.INFORME_MENSUAL_DIA = '1';
    process.env.FACTURAS_COLABORADOR_CORREOS_ACTIVOS = 'true';
    await guardar(ADMIN, 'informe_mensual', { dia: 10 });
    const efectivo = await envEfectivo('INFORME_MENSUAL_');
    expect(efectivo.INFORME_MENSUAL_DIA).toBe('10');
    expect(efectivo.FACTURAS_COLABORADOR_CORREOS_ACTIVOS).toBe('true');
  });
});

describe('leerConfiguracion(): rechaza cualquier clave fuera del catálogo', () => {
  it('una clave que no es de este catálogo, lanza', async () => {
    await expect(leerConfiguracion('BREVO_API_KEY', '')).rejects.toThrow();
  });
});

