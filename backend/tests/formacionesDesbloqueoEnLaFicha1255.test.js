import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import express from 'express';
import supertest from 'supertest';
import jwt from 'jsonwebtoken';

/**
 * CRM#1255 · Formaciones: el aviso de «se desbloquea» distinto en Moodle, también en la ficha y
 * en el listado, no solo en la vista previa. Con la base de verdad y Moodle simulado (plugin
 * local_crm 1.16.0: `local_crm_curso_desbloqueo`).
 *
 * Lo que se defiende:
 *   · la ficha lee lo último comprobado SIN llamar a Moodle («sin comprobar» al principio);
 *   · «Comprobar ahora» lee Moodle (solo lee), lo guarda con su hora y dice qué módulos no coinciden;
 *   · la vista previa y llevarlo a Moodle renuevan lo guardado (el aviso se va al llevarlo);
 *   · lo guardado se compara siempre con los módulos de ahora (si se cambian aquí, se nota);
 *   · «Traer lo de Moodle» copia los días al CRM y deja los dos iguales; los días contados desde
 *     la matrícula no se pueden copiar y se dicen aparte;
 *   · el listado cuenta los módulos distintos por formación sin llamar a Moodle;
 *   · sin plugin 1.16.0 no sale nada; sin curso unido o con varios, tampoco; y hace falta el permiso.
 *
 *   npx vitest run tests/formacionesDesbloqueoEnLaFicha1255.test.js --testTimeout=60000
 */

const { default: pool } = await import('../src/shared/config/db.js');
const { default: modulo } = await import('../src/modules/products/index.js');
const { errorHandler } = await import('../src/shared/middleware/errorHandler.js');
const { encrypt } = await import('../src/shared/utils/crypto.js');
const { vaciarCacheDelCampus, vaciarLecturasDeDesbloqueo } = await import('../src/modules/products/formacion.moodle.js');

const app = express();
app.use(express.json());
app.use(modulo.prefix, modulo.router);
app.use(errorHandler);
const request = supertest(app);

const MARCA = `FD1255${Date.now().toString(36)}`;
const PLUGIN = `https://${MARCA.toLowerCase()}.plugin.test`;
const TOKEN = `tok${MARCA}0123456789abcdef`;
const CURSO = 701;
const q = (sql, p) => pool.query(sql, p).then((r) => r.rows);
const ids = { users: [], projects: [] };
const como = (u) => ({ Authorization: `Bearer ${jwt.sign({ userId: u.id, role: u.role }, process.env.JWT_SECRET, { expiresIn: '10m' })}` });
const json = (c, status = 200) => new Response(JSON.stringify(c), { status, headers: { 'content-type': 'application/json' } });

let CAMPUS; let ADMIN; let FORMACION;
let llamadas = [];
/**
 * Lo que contesta el Moodle simulado a `local_crm_curso_desbloqueo`:
 *   · null → un plugin anterior a la 1.16.0 (la función no existe);
 *   · 'cae' → el campus contesta con un error HTTP;
 *   · un objeto → { delcrm, relativedate, avisos, secciones: [[dias, desde], …] } (de la 1 en adelante).
 */
let moodle = null;

const relativa = (secciones, extra = {}) => ({
  cursoid: CURSO, delcrm: true, relativedate: true, avisos: [],
  secciones: secciones.map(([dias, desde], i) => ({ numero: i + 1, id: 100 + i, dias, desde })),
  ...extra,
});
const vista = () => request.get(`/api/products/${FORMACION}/formacion/moodle?projectId=${CAMPUS}`).set(como(ADMIN));
const llevar = () => request.post(`/api/products/${FORMACION}/formacion/moodle`).set(como(ADMIN)).send({ projectId: CAMPUS });
const llamadasA = (f) => llamadas.filter((x) => x.get('wsfunction') === f);
const apuntado = () => q('SELECT dias_secciones FROM moodle_cursos_producto WHERE product_id = $1', [FORMACION]).then((r) => r.map((x) => x.dias_secciones));
const ponerModulos = async (dias) => {
  const mods = await q('SELECT id FROM product_modules WHERE product_id = $1 ORDER BY orden, id', [FORMACION]);
  for (let i = 0; i < mods.length; i += 1) await q('UPDATE product_modules SET dias_desbloqueo = $2 WHERE id = $1', [mods[i].id, dias[i]]);
};
const unir = async (cursos, diasSecciones) => {
  await q('DELETE FROM moodle_cursos_producto WHERE product_id = $1', [FORMACION]);
  for (const c of cursos) {
    await q(`INSERT INTO moodle_cursos_producto (product_id, project_id, curso_moodle_id, curso_nombre, dias_secciones)
             VALUES ($1, $2, $3, 'Máster en Voz', $4::jsonb)`, [FORMACION, CAMPUS, c, JSON.stringify(diasSecciones)]);
  }
};

beforeAll(async () => {
  const [p] = await q('INSERT INTO projects (nombre, slug, webhook_api_key) VALUES ($1, $2, $3) RETURNING id',
    [`${MARCA} campus`, `${MARCA.toLowerCase()}-campus`, `${MARCA}-key`]);
  ids.projects.push(p.id);
  CAMPUS = p.id;
  const enc = encrypt(TOKEN);
  await q(
    `INSERT INTO project_integrations (project_id, provider, active, encrypted_value, iv, auth_tag, config_public)
     VALUES ($1, 'moodle', true, $2, $3, $4, $5)`,
    [CAMPUS, enc.encrypted, enc.iv, enc.authTag, JSON.stringify({ url: `${PLUGIN}/` })]);
  const [u] = await q(`INSERT INTO users (nombre, email, password_hash, role) VALUES ($1, $2, 'x', 'admin') RETURNING id, role`,
    [`${MARCA} ADMIN`, `admin@${MARCA.toLowerCase()}.test`]);
  ids.users.push(u.id);
  ADMIN = u;
  await q('INSERT INTO user_projects (user_id, project_id) VALUES ($1, $2)', [u.id, CAMPUS]);
  const [f] = await q(`INSERT INTO products (project_id, nombre, tipo_formacion, fecha_inicio) VALUES ($1, $2, 'master', '2027-02-01') RETURNING id`,
    [CAMPUS, `${MARCA} Máster en Voz`]);
  FORMACION = f.id;
  await q(`INSERT INTO product_modules (product_id, titulo, orden, dias_desbloqueo)
           VALUES ($1, 'Fundamentos', 0, NULL), ($1, 'Práctica', 1, 7), ($1, 'Final', 2, 30)`, [FORMACION]);
}, 60000);

afterAll(async () => {
  await q('DELETE FROM user_activity_log WHERE user_id = ANY($1::int[])', [ids.users]);
  await q('DELETE FROM moodle_cursos_producto WHERE project_id = ANY($1::int[])', [ids.projects]);
  await q('DELETE FROM products WHERE project_id = ANY($1::int[])', [ids.projects]);
  await q('DELETE FROM project_integrations WHERE project_id = ANY($1::int[])', [ids.projects]);
  await q('DELETE FROM user_projects WHERE user_id = ANY($1::int[])', [ids.users]);
  await q('DELETE FROM users WHERE id = ANY($1::int[])', [ids.users]);
  await q('DELETE FROM projects WHERE id = ANY($1::int[])', [ids.projects]);
  await pool.end();
}, 60000);

beforeEach(async () => {
  llamadas = [];
  moodle = null;
  vaciarCacheDelCampus();
  vaciarLecturasDeDesbloqueo();
  await ponerModulos([null, 7, 30]);
  await unir([CURSO], [null, 7, 30]);
  const original = globalThis.fetch;
  vi.stubGlobal('fetch', vi.fn(async (url, init = {}) => {
    if (String(url) !== `${PLUGIN}/webservice/rest/server.php`) return original(url, init);
    const cuerpo = new URLSearchParams(String(init.body));
    llamadas.push(cuerpo);
    const funcion = cuerpo.get('wsfunction');
    if (funcion === 'core_course_get_courses_by_field') return json({ courses: [] });
    if (funcion === 'core_course_get_categories') return json([{ id: 9, name: 'Másteres', parent: 0, depth: 1, coursecount: 0 }]);
    if (funcion === 'local_crm_curso_desbloqueo') {
      if (moodle === 'cae') return json({}, 500);
      if (moodle) return json(moodle);
    }
    if (funcion !== 'local_crm_curso_guardar') return json({ exception: 'x', errorcode: 'invalidrecord', message: 'no' });
    return json({
      cursoid: Number(cuerpo.get('cursoid')) || CURSO, nombre: cuerpo.get('nombre'), nombrecorto: cuerpo.get('nombrecorto'),
      creado: !Number(cuerpo.get('cursoid')), visible: false, delcrm: true,
      secciones: [{ numero: 1, id: 1 }, { numero: 2, id: 2 }, { numero: 3, id: 3 }], sobran: 0, avisos: [],
    });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const ficha = () => request.get(`/api/products/${FORMACION}/formacion/moodle/desbloqueo?projectId=${CAMPUS}`).set(como(ADMIN));
const comprobar = () => request.post(`/api/products/${FORMACION}/formacion/moodle/desbloqueo`).set(como(ADMIN)).send({ projectId: CAMPUS });
const traer = () => request.post(`/api/products/${FORMACION}/formacion/moodle/desbloqueo/traer`).set(como(ADMIN)).send({ projectId: CAMPUS });
const listado = () => request.get(`/api/products/formaciones/desbloqueo?projectId=${CAMPUS}`).set(como(ADMIN));
const diasDelCRM = () => q('SELECT dias_desbloqueo FROM product_modules WHERE product_id = $1 ORDER BY orden, id', [FORMACION]).then((r) => r.map((x) => x.dias_desbloqueo));
const lecturasDeMoodle = () => llamadasA('local_crm_curso_desbloqueo');

describe('la ficha (CRM#1255)', () => {
  it('sin comprobar nunca: no llama a Moodle y lo dice', async () => {
    moodle = relativa([[0, 0], [15, 1], [0, 0]]);
    const r = await ficha();
    expect(r.status).toBe(200);
    expect(r.body.data).toMatchObject({ curso_id: CURSO, comprobado_en: null, lectura: null, distintas: [], motivo: 'sin_comprobar' });
    expect(llamadas).toHaveLength(0);
  });

  it('«Comprobar ahora»: lee Moodle, lo guarda con su hora y la ficha lo repite sin volver a preguntar', async () => {
    moodle = relativa([[0, 0], [15, 1], [0, 0]]);
    const r = await comprobar();
    expect(r.status).toBe(200);
    expect(r.body.data.lectura).toBe('ok');
    expect(Date.parse(r.body.data.comprobado_en)).toBeGreaterThan(Date.now() - 60000);
    expect(r.body.data.distintas).toEqual([
      { posicion: 1, modulo: 'Práctica', en_moodle: 15, desde_moodle: 1, aqui: 7 },
      { posicion: 2, modulo: 'Final', en_moodle: null, desde_moodle: null, aqui: 30 },
    ]);
    expect(lecturasDeMoodle()).toHaveLength(1);
    const otra = await ficha();
    expect(otra.body.data.distintas).toEqual(r.body.data.distintas);
    expect(otra.body.data.comprobado_en).toBe(r.body.data.comprobado_en);
    expect(lecturasDeMoodle()).toHaveLength(1);
    // Solo lee.
    expect(llamadasA('local_crm_curso_guardar')).toHaveLength(0);
    expect(await apuntado()).toEqual([[null, 7, 30]]);
  });

  it('los días coinciden: no hay nada que avisar', async () => {
    moodle = relativa([[0, 0], [7, 1], [30, 1]]);
    const r = await comprobar();
    expect(r.body.data).toMatchObject({ lectura: 'ok', distintas: [] });
  });

  it('lo guardado se compara con los módulos de ahora: si se igualan aquí, el aviso se va', async () => {
    moodle = relativa([[0, 0], [15, 1], [30, 1]]);
    await comprobar();
    expect((await ficha()).body.data.distintas).toHaveLength(1);
    await ponerModulos([null, 15, 30]);
    expect((await ficha()).body.data.distintas).toEqual([]);
  });

  it('abrir la vista previa también renueva lo guardado', async () => {
    moodle = relativa([[0, 0], [15, 1], [30, 1]]);
    await vista();
    expect((await ficha()).body.data.distintas).toHaveLength(1);
    expect(lecturasDeMoodle()).toHaveLength(1);
  });

  it('plugin anterior, sin «Fecha relativa» o campus caído: no avisa, no falla y lo dice', async () => {
    for (const caso of [null, relativa([], { relativedate: false, avisos: ['sin_relativedate'] }), 'cae']) {
      moodle = caso;
      const r = await comprobar();
      expect(r.status).toBe(200);
      expect(r.body.data).toMatchObject({ lectura: 'sin_lectura', distintas: [], motivo: 'sin_lectura' });
    }
  });

  it('sin curso unido o con varios: no hay nada que comprobar y no se pregunta a Moodle', async () => {
    moodle = relativa([[0, 0], [15, 1], [0, 0]]);
    await unir([], []);
    expect((await comprobar()).body.data).toMatchObject({ curso_id: null, distintas: [], motivo: 'sin_curso' });
    await unir([CURSO, 702], [null, 7, 30]);
    expect((await comprobar()).body.data).toMatchObject({ distintas: [], motivo: 'varios_cursos' });
    expect(lecturasDeMoodle()).toHaveLength(0);
  });

  it('llevarlo a Moodle deja los dos iguales: la ficha ya no avisa', async () => {
    moodle = relativa([[0, 0], [15, 1], [0, 0]]);
    await comprobar();
    expect((await ficha()).body.data.distintas).toHaveLength(2);
    expect((await llevar()).status).toBe(200);
    const r = await ficha();
    expect(r.body.data).toMatchObject({ lectura: 'ok', distintas: [] });
  });

  it('solo con el permiso de llevar a Moodle', async () => {
    const [g] = await q(`INSERT INTO users (nombre, email, password_hash, role) VALUES ($1, $2, 'x', 'gestor') RETURNING id, role`,
      [`${MARCA} GESTOR`, `gestor@${MARCA.toLowerCase()}.test`]);
    ids.users.push(g.id);
    await q('INSERT INTO user_projects (user_id, project_id) VALUES ($1, $2)', [g.id, CAMPUS]);
    for (const r of [
      await request.get(`/api/products/${FORMACION}/formacion/moodle/desbloqueo?projectId=${CAMPUS}`).set(como(g)),
      await request.post(`/api/products/${FORMACION}/formacion/moodle/desbloqueo`).set(como(g)).send({ projectId: CAMPUS }),
      await request.post(`/api/products/${FORMACION}/formacion/moodle/desbloqueo/traer`).set(como(g)).send({ projectId: CAMPUS }),
      await request.get(`/api/products/formaciones/desbloqueo?projectId=${CAMPUS}`).set(como(g)),
    ]) expect(r.status).toBe(403);
    expect(llamadas).toHaveLength(0);
  });
});

describe('«Traer lo de Moodle» (CRM#1255)', () => {
  it('copia los días de Moodle a los módulos, también quitarlos, y deja los dos iguales', async () => {
    moodle = relativa([[12, 1], [15, 1], [0, 0]]);
    const r = await traer();
    expect(r.status).toBe(200);
    expect(await diasDelCRM()).toEqual([12, 15, null]);
    expect(r.body.data.desbloqueo).toMatchObject({ lectura: 'ok', distintas: [], traidos: [0, 1, 2], omitidos: [] });
    // La ficha que vuelve ya trae los días nuevos, y lo apuntado es lo que hay en Moodle.
    expect(r.body.data.formacion.modulos.map((m) => m.dias_desbloqueo)).toEqual([12, 15, null]);
    expect(await apuntado()).toEqual([[12, 15, null]]);
    expect((await ficha()).body.data.distintas).toEqual([]);
    // Solo lee de Moodle.
    expect(llamadasA('local_crm_curso_guardar')).toHaveLength(0);
    // Y queda anotado quién lo hizo.
    const [{ n }] = await q(`SELECT count(*)::int AS n FROM user_activity_log WHERE user_id = $1 AND action = 'products.formacion_traer_desbloqueo'`, [ADMIN.id]);
    expect(n).toBe(1);
  });

  it('los días contados desde la matrícula no se copian: se dicen aparte y no se tocan', async () => {
    moodle = relativa([[0, 0], [10, 3], [45, 1]]);
    const r = await traer();
    expect(r.status).toBe(200);
    expect(await diasDelCRM()).toEqual([null, 7, 45]);
    expect(r.body.data.desbloqueo.traidos).toEqual([2]);
    expect(r.body.data.desbloqueo.omitidos).toEqual([1]);
    expect(r.body.data.desbloqueo.distintas.map((d) => d.posicion)).toEqual([1]);
  });

  it('de un solo módulo: copia ese y deja los demás como estaban', async () => {
    moodle = relativa([[12, 1], [15, 1], [0, 0]]);
    const r = await request.post(`/api/products/${FORMACION}/formacion/moodle/desbloqueo/traer`).set(como(ADMIN)).send({ projectId: CAMPUS, posiciones: [1] });
    expect(r.status).toBe(200);
    expect(await diasDelCRM()).toEqual([null, 15, 30]);
    expect(r.body.data.desbloqueo.traidos).toEqual([1]);
    expect(r.body.data.desbloqueo.distintas.map((d) => d.posicion)).toEqual([0, 2]);
    const mal = await request.post(`/api/products/${FORMACION}/formacion/moodle/desbloqueo/traer`).set(como(ADMIN)).send({ projectId: CAMPUS, posiciones: ['x'] });
    expect(mal.status).toBe(400);
  });

  it('sin poder leer Moodle: 409 y no cambia nada', async () => {
    moodle = null;
    const r = await traer();
    expect(r.status).toBe(409);
    expect(r.body.code).toBe('SIN_LECTURA');
    expect(await diasDelCRM()).toEqual([null, 7, 30]);
  });

  it('sin curso unido o con varios: 409', async () => {
    await unir([], []);
    expect((await traer()).status).toBe(409);
    await unir([CURSO, 702], [null, 7, 30]);
    expect((await traer()).status).toBe(409);
    expect(await diasDelCRM()).toEqual([null, 7, 30]);
  });
});

describe('el listado (CRM#1255)', () => {
  it('cuenta los módulos distintos por formación, sin llamar a Moodle', async () => {
    expect((await listado()).body.data.por_producto).toEqual({});
    moodle = relativa([[0, 0], [15, 1], [0, 0]]);
    await comprobar();
    llamadas = [];
    const r = await listado();
    expect(r.status).toBe(200);
    expect(r.body.data.por_producto).toEqual({ [FORMACION]: 2 });
    expect(llamadas).toHaveLength(0);
  });

  it('una formación con los días iguales, o que no se pudo leer, no sale', async () => {
    moodle = relativa([[0, 0], [7, 1], [30, 1]]);
    await comprobar();
    expect((await listado()).body.data.por_producto).toEqual({});
    moodle = null;
    await comprobar();
    expect((await listado()).body.data.por_producto).toEqual({});
  });
});
