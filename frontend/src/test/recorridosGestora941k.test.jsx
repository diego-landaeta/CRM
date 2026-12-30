// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'fs';
import path from 'path';

/*
  #941, tanda M (sigue en #1173): las últimas del menú sin «Ver recorrido»: el
  Manual, «Cómo se usa» de WhatsApp y las tres pantallas de IA del CRM
  (Pregunta a tus datos, Chat IA y Análisis IA).

  LAS DE IA ESTÁN APAGADAS (`VITE_PANTALLAS_IA`, Diego 10/11). Aquí se enciende
  la bandera antes de cargar nada, como haría el `.env` del frontal: así se
  comprueba que, el día que se enciendan, salen en el menú y su recorrido
  funciona sobre la pantalla de verdad.

  Se pinta cada pantalla, con datos en los que sale todo, y se recorre entera:
  cada paso encuentra su sitio y ninguno se salta. Lo que no está en ese
  momento (la respuesta antes de preguntar, el aviso del chat cuando se puede
  escribir, el campus con uno arriba, generar y el PDF sin permiso) se salta
  solo. Que cada anclaje sigue en el código y que los permisos existen lo
  comprueba `recorridosCobros.test.jsx` (estos se suman a `RECORRIDOS_COBROS`);
  que el cartel cabe a 375 px, paso a paso, `recorridoEnMovil.test.jsx`.
*/

const { permisos, api, yo, ambito } = vi.hoisted(() => {
  // La bandera, encendida antes de que nada lea `pantallasIA`.
  vi.stubEnv('VITE_PANTALLAS_IA', '1');
  return {
    permisos: new Set(),
    api: { get: vi.fn(), post: vi.fn() },
    yo: { current: { id: 41, role: 'admin' } },
    ambito: { current: null },
  };
});

vi.mock('@/shared/api/client', () => ({
  default: {
    get: (...a) => api.get(...a),
    post: (...a) => api.post(...a),
    put: vi.fn(async () => ({ success: true })),
    patch: vi.fn(async () => ({ success: true })),
    delete: vi.fn(async () => ({ success: true })),
  },
  API_BASE_URL: '/api',
  getAccessToken: () => null,
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: yo.current, permissions: { '*': true }, refreshUser: vi.fn(), ...ambito.current }),
}));
vi.mock('@/contexts/ProjectContext', () => ({ useProjectContext: () => ambito.current }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({}), useOptionalTheme: () => 'dark' }));
vi.mock('@/shared/hooks/usePermission', () => ({
  default: () => ({ can: (k) => permisos.has(k), tieneRol: (...r) => r.includes(yo.current.role) }),
}));
vi.mock('@/shared/hooks/useToast', () => ({ toast: vi.fn() }));

const { PANTALLAS_IA } = await import('@/shared/lib/pantallasIA');
const { RECORRIDOS_COBROS, claveRecorrido, pasosPara } = await import('@/shared/lib/recorridosCobros');
const { RECORRIDOS_GESTORA_K } = await import('@/shared/lib/recorridosGestoraK');
const { recorridosDeLaRuta } = await import('@/shared/lib/recorridosPorRuta');
const { default: ManualPage } = await import('@/modules/manual/pages/ManualPage');
const { default: AyudaPage } = await import('@/modules/whatsapp/pages/AyudaPage');
const { default: PreguntarPage } = await import('@/modules/ia-analisis/pages/PreguntarPage');
const { default: AIChatPage } = await import('@/modules/ai-chat/pages/AIChatPage');
const { default: ReportsIAPage } = await import('@/modules/reports-ia/pages/ReportsIAPage');

const SRC = path.resolve(__dirname, '..');
const BACKEND = path.resolve(__dirname, '../../../backend/src');
const CAMPUS = [
  { id: 1, nombre: 'Campus Uno', sociedad_emisora_id: 3 },
  { id: 2, nombre: 'Campus Dos', sociedad_emisora_id: 3 },
];
const UN_CAMPUS = { activeProject: CAMPUS[0], projects: CAMPUS, isAllProjects: false, activeIssuer: null, activeIssuerId: null };
// «Todos» arriba con un solo campus en el ámbito: el chat lo toma solo y deja cambiarlo.
const TODOS_UNO = { activeProject: { id: -1, nombre: 'Todos' }, projects: [CAMPUS[0]], isAllProjects: true, activeIssuer: null, activeIssuerId: null };

const GASTO = {
  instalado: true, tope: 20, gastado: 2, queda: 18, porcentaje: 10, cerca: false, agotado: false, llamadas: 3, fallosAlApuntar: 0, aviso: null,
};
const ESTADO_CHAT = { api_configured: true, rate_limit_per_hour: 20, used_last_hour: 0, gasto: GASTO, warning: null };
const INFORME = {
  id: 'a', projectId: 1, project_id: 1, periodo: '2026-11', createdAt: '2026-12-01T10:00:00Z',
  generadoPor: { nombre: 'Laura Admin' }, metadata: { leadsAnalizados: 40, conversionesAnalizadas: 6 },
};
const RESPUESTA_IA = {
  respuesta: 'En noviembre se cobraron 1200 €.',
  sinDatos: false,
  verificada: true,
  cifrasSinComprobar: [],
  desglose: [{ consulta: 'resumen_general', parametros: { desde: '2026-11-01' }, datos: [{ cobrado: 1200 }] }],
};

/** La respuesta por la ruta, sin la parte de los parámetros. */
async function responder(url) {
  const [ruta] = String(url).split('?');
  if (ruta === '/claude/status') return { success: true, data: ESTADO_CHAT };
  if (ruta === '/claude/conversations') return { success: true, data: [{ id: 'c1', title: 'Ventas de noviembre', updated_at: '2026-12-14T10:00:00Z' }] };
  if (ruta === '/reports-ia/1' || ruta === '/reports-ia/ambito') return { success: true, data: [INFORME] };
  if (ruta.startsWith('/reports-ia/detail/')) return { success: true, data: { ...INFORME, content: 'Informe de noviembre' } };
  return { success: true, data: [] };
}

const conRouter = (el, ruta = '/') => <MemoryRouter initialEntries={[ruta]}>{el}</MemoryRouter>;
const PANTALLAS = {
  manual: { pintar: () => conRouter(<ManualPage />, '/manual'), cargada: 'Manual del CRM' },
  'whatsapp-ayuda': { pintar: () => conRouter(<AyudaPage />, '/whatsapp/ayuda'), cargada: 'Cómo se usa el WhatsApp del CRM' },
  // Con una pregunta hecha: la respuesta y de dónde sale (se preparan en `antes`).
  preguntar: { pintar: () => conRouter(<PreguntarPage />, '/informes/preguntar'), cargada: 'De dónde sale', antes: preguntarAlgo },
  // «Todos» arriba (se elige el campus aquí) y sin clave de IA (sale el aviso).
  'chat-ia': { pintar: () => conRouter(<AIChatPage />, '/chat-ia'), cargada: 'Ventas de noviembre', ambito: TODOS_UNO, sinClave: true },
  'analisis-ia': { pintar: () => conRouter(<ReportsIAPage />, '/informes/ia'), cargada: 'Informe de noviembre' },
};
const IDS = Object.keys(PANTALLAS);
const boton = (id) => `Ver recorrido: ${RECORRIDOS_GESTORA_K[id].titulo}`;
const titulos = (id, fuera = []) => RECORRIDOS_GESTORA_K[id].pasos.map((p) => p.titulo).filter((t) => !fuera.includes(t));

async function preguntarAlgo() {
  const caja = await screen.findByLabelText('Tu pregunta');
  fireEvent.change(caja, { target: { value: '¿Cuánto se cobró en noviembre?' } });
  fireEvent.click(screen.getByRole('button', { name: /Preguntar/ }));
}

async function pintar(id) {
  const p = PANTALLAS[id];
  if (p.ambito) ambito.current = p.ambito;
  if (p.sinClave) {
    api.get.mockImplementation(async (url) => (String(url).startsWith('/claude/status')
      ? { success: true, data: { ...ESTADO_CHAT, api_configured: false } } : responder(url)));
  }
  render(p.pintar());
  if (p.antes) await p.antes();
  await screen.findAllByText(p.cargada, { exact: false }, { timeout: 5000 });
}

/** Recorre el recorrido abierto pulsando «Siguiente» y devuelve los títulos vistos. */
function recorrer(n) {
  const vistos = [];
  for (let i = 0; i < n + 2; i++) {
    const titulo = document.getElementById('recorrido-titulo');
    vistos.push(titulo.textContent);
    const sig = within(titulo.closest('[role="dialog"]')).queryByRole('button', { name: /Siguiente/ });
    if (!sig) break;
    fireEvent.click(sig);
  }
  return vistos;
}

async function abrirYRecorrer(id, n = 8) {
  fireEvent.click(await screen.findByRole('button', { name: boton(id) }, { timeout: 3000 }));
  await screen.findByRole('dialog', { name: titulos(id)[0] }, { timeout: 3000 });
  return recorrer(n);
}

beforeEach(() => {
  localStorage.clear();
  permisos.clear();
  ['reports_ia.view', 'reports_ia.generar', 'chat_ia.usar', 'whatsapp.usar'].forEach((k) => permisos.add(k));
  yo.current = { id: 41, role: 'admin', nombre: 'Laura Admin' };
  ambito.current = UN_CAMPUS;
  api.get.mockReset();
  api.get.mockImplementation(responder);
  api.post.mockReset();
  api.post.mockImplementation(async (url) => (url === '/ia-analisis/preguntar' ? { success: true, data: RESPUESTA_IA } : { success: true }));
});
afterEach(() => cleanup());

describe('el Manual, «Cómo se usa» de WhatsApp y las de IA, en el modelo (#941, tanda M)', () => {
  it('son cinco, en el orden del menú, y están registradas con las demás (VerRecorrido y la prueba a 375 los ven)', () => {
    expect(Object.keys(RECORRIDOS_GESTORA_K)).toEqual(['manual', 'whatsapp-ayuda', 'preguntar', 'chat-ia', 'analisis-ia']);
    for (const id of IDS) expect(RECORRIDOS_COBROS[id]).toBe(RECORRIDOS_GESTORA_K[id]);
  });

  it('cada uno con el permiso con el que el menú y el servidor dejan ver su pantalla', () => {
    expect(Object.fromEntries(Object.values(RECORRIDOS_GESTORA_K).map((r) => [r.id, r.permiso]))).toEqual({
      // Las dos guías son de todos, como en el menú.
      manual: undefined,
      'whatsapp-ayuda': undefined,
      preguntar: 'reports_ia.generar',
      'chat-ia': 'chat_ia.usar',
      'analisis-ia': 'reports_ia.view',
    });
  });

  it('el servidor pide justo esos permisos', () => {
    const leer = (f) => fs.readFileSync(path.join(BACKEND, f), 'utf8');
    expect(leer('modules/ia-analisis/ia-analisis.routes.js')).toContain("router.post('/preguntar', puede('reports_ia.generar')");
    expect(leer('modules/claude-chat/chat.routes.js')).toContain("router.post('/chat', puede('chat_ia.usar')");
    expect(leer('modules/reports-ia/report.routes.js')).toContain("router.get('/:projectId', puede('reports_ia.view')");
    expect(leer('modules/reports-ia/report.routes.js')).toContain("router.post('/:projectId/generate', puede('reports_ia.generar')");
    expect(leer('modules/reports-ia/report.routes.js')).toContain("router.post('/:id/export-pdf', puede('reports_ia.generar')");
  });

  it.each(IDS)('%s: de 5 a 8 pasos, y su pantalla lo ofrece con el margen de scroll', (id) => {
    const r = RECORRIDOS_GESTORA_K[id];
    expect(r.pasos.length).toBeGreaterThanOrEqual(5);
    expect(r.pasos.length).toBeLessThanOrEqual(8);
    const codigo = r.pantalla.map((f) => fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n');
    expect(codigo).toMatch(new RegExp(`<VerRecorrido id="${id}"`));
    // La pieza <Pantalla> del rediseño ya lleva ese margen dentro.
    expect(codigo).toMatch(/\[&_\[data-recorrido\]\]:scroll-mt-40|<Pantalla[\s>]/);
  });

  it('el botón «Recorrido» de la cabecera ofrece el de cada pantalla', () => {
    expect(recorridosDeLaRuta('/manual')).toEqual(['manual']);
    expect(recorridosDeLaRuta('/whatsapp/ayuda')).toEqual(['whatsapp-ayuda']);
    expect(recorridosDeLaRuta('/informes/preguntar')).toEqual(['preguntar']);
    expect(recorridosDeLaRuta('/chat-ia')).toEqual(['chat-ia']);
    expect(recorridosDeLaRuta('/informes/ia')).toEqual(['analisis-ia']);
  });

  it('Análisis IA de quien solo lo ve: ni «Generar ahora» ni «Exportar PDF»', () => {
    const soloVer = pasosPara(RECORRIDOS_GESTORA_K['analisis-ia'], (k) => k === 'reports_ia.view').map((p) => p.titulo);
    expect(soloVer).toEqual(['El informe del mes', 'Historial', 'El informe', 'Y listo']);
  });
});

describe('las de IA, con la bandera encendida (`VITE_PANTALLAS_IA=1`)', () => {
  it('la bandera está encendida en esta prueba', () => {
    expect(PANTALLAS_IA).toBe(true);
  });

  it('las tres vuelven al menú con el permiso de su recorrido (Pregunta a tus datos, además, solo en pruebas)', async () => {
    const { NAV_SECTIONS } = await import('@/shared/components/layout/Sidebar');
    const entradas = NAV_SECTIONS.flatMap((s) => s.items.flatMap((it) => (it.children ? [it, ...it.children] : [it])));
    const de = (to) => entradas.find((e) => e.to === to);
    expect(de('/informes/ia')?.permiso).toBe(RECORRIDOS_GESTORA_K['analisis-ia'].permiso);
    expect(de('/informes/preguntar')?.permiso).toBe(RECORRIDOS_GESTORA_K.preguntar.permiso);
    // El Chat IA, en el menú, va por rol (admin y super admin); el permiso es el del servidor.
    expect(de('/chat-ia')).toBeTruthy();
    // Y las dos guías, para todos.
    expect(de('/manual')?.permiso).toBeUndefined();
    expect(de('/whatsapp/ayuda')?.permiso).toBeUndefined();
  }, 60000);

  it('en App.jsx su dirección depende de la bandera: apagada, ni pantalla ni recorrido', () => {
    const app = fs.readFileSync(path.join(SRC, 'App.jsx'), 'utf8');
    expect(app).toMatch(/path="\/informes\/ia" element=\{PANTALLAS_IA \?/);
    expect(app).toMatch(/path="\/informes\/preguntar" element=\{PANTALLAS_IA && SOLO_EN_PRUEBAS \?/);
    expect(app).toMatch(/path="\/chat-ia" element=\{PANTALLAS_IA \?/);
  });
});

describe.each(IDS)('%s: la pantalla de verdad, recorrida entera', (id) => {
  it('nunca sale solo (CRM#1012), ni la primera vez; con su botón se recorre sin saltarse nada', async () => {
    await pintar(id);
    await new Promise((r) => setTimeout(r, 1200));
    expect(screen.queryByRole('dialog', { name: titulos(id)[0] })).toBeNull();
    expect(localStorage.getItem(claveRecorrido(id, 41))).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: boton(id) }));
    await screen.findByRole('dialog', { name: titulos(id)[0] }, { timeout: 3000 });
    await waitFor(() => expect(localStorage.getItem(claveRecorrido(id, 41))).toBe('1'));
    const esperados = titulos(id);
    expect(recorrer(esperados.length)).toEqual(esperados);
    fireEvent.click(screen.getByRole('button', { name: 'Entendido' }));
    expect(screen.queryByRole('dialog', { name: /./ })).toBeNull();
  });

  it('ya visto, tampoco sale; el botón lo repite', async () => {
    localStorage.setItem(claveRecorrido(id, 41), '1');
    await pintar(id);
    await new Promise((r) => setTimeout(r, 1200));
    expect(screen.queryByRole('dialog', { name: titulos(id)[0] })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: boton(id) }));
    expect(screen.getByRole('dialog', { name: titulos(id)[0] })).toBeInTheDocument();
  });
});

describe('lo que no está, se salta solo', () => {
  it('Pregunta a tus datos antes de preguntar: sin la respuesta ni de dónde sale', async () => {
    render(PANTALLAS.preguntar.pintar());
    await screen.findByLabelText('Tu pregunta');
    expect(await abrirYRecorrer('preguntar')).toEqual(titulos('preguntar', ['La respuesta', 'De dónde sale']));
  });

  it('Chat IA con un campus arriba y la clave puesta: sin elegir campus ni el aviso', async () => {
    render(PANTALLAS['chat-ia'].pintar());
    await screen.findByText('Ventas de noviembre', {}, { timeout: 5000 });
    expect(screen.queryByLabelText('Campus de la conversación')).toBeNull();
    expect(await abrirYRecorrer('chat-ia')).toEqual(titulos('chat-ia', ['De qué campus', 'Por qué no se puede escribir']));
  });

  it('Chat IA sin campus elegido: solo elegirlo', async () => {
    ambito.current = { ...TODOS_UNO, projects: CAMPUS };
    render(PANTALLAS['chat-ia'].pintar());
    await screen.findByText('Elige un campus', {}, { timeout: 5000 });
    expect(await abrirYRecorrer('chat-ia')).toEqual(['Un chat con tus datos', 'De qué campus', 'Y listo']);
  });

  it('Análisis IA de quien solo lo ve: sin generar ni exportar', async () => {
    permisos.delete('reports_ia.generar');
    render(PANTALLAS['analisis-ia'].pintar());
    await screen.findAllByText('Informe de noviembre', { exact: false }, { timeout: 5000 });
    expect(await abrirYRecorrer('analisis-ia')).toEqual(titulos('analisis-ia', ['Generar ahora', 'Exportar PDF']));
  });

  it('Análisis IA sin campus arriba: solo la entrada y el final', async () => {
    ambito.current = { ...UN_CAMPUS, activeProject: null };
    render(PANTALLAS['analisis-ia'].pintar());
    await screen.findByText('Elige un campus', {}, { timeout: 5000 });
    expect(await abrirYRecorrer('analisis-ia')).toEqual(['El informe del mes', 'Y listo']);
  });

  it('sin su permiso, las de IA no ofrecen recorrido', async () => {
    permisos.clear();
    render(PANTALLAS['analisis-ia'].pintar());
    await screen.findByText('Análisis IA', {}, { timeout: 5000 });
    expect(screen.queryByRole('button', { name: /Ver recorrido/ })).toBeNull();
    cleanup();
    render(PANTALLAS.preguntar.pintar());
    await screen.findByLabelText('Tu pregunta');
    expect(screen.queryByRole('button', { name: /Ver recorrido/ })).toBeNull();
  });
});
