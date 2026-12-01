// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

/**
 * CRM#1255 · Formaciones: el aviso de «se desbloquea» distinto en Moodle, también en la ficha
 * (CRM#1198 solo lo enseñaba en la vista previa de «Actualizar en Moodle»).
 *   · la ficha lo pide al abrirse (lo último leído, sin llamar a Moodle) y avisa en el módulo
 *     afectado con la misma línea de la vista previa: qué tiene Moodle y qué tiene el CRM;
 *   · si coinciden, o no se sabe, no avisa en ningún módulo;
 *   · «Comprobar con Moodle» lee ahora y el aviso aparece;
 *   · «Traer lo de Moodle» (un módulo o todos) y «Actualizar en Moodle» dejan los dos iguales;
 *   · con cambios sin guardar no se compara; sin curso unido o sin Moodle, no se pregunta nada;
 *   · el listado marca las formaciones con alguna diferencia.
 *
 *   npx vitest run src/test/formacionesDesbloqueoFicha1255.test.jsx
 */
const get = vi.hoisted(() => vi.fn());
const post = vi.hoisted(() => vi.fn());
const put = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => vi.fn());
vi.mock('@/shared/api/client', () => ({ default: { get, post, put }, API_BASE_URL: '/api', getAccessToken: () => null, setAccessToken: () => {} }));
vi.mock('@/shared/hooks/useToast', () => ({ toast }));
vi.mock('@/shared/hooks/usePermission', () => ({ default: () => ({ can: () => true }) }));
vi.mock('@/shared/hooks/useCampusDeLaPantalla', () => ({ useCampusDeLaPantalla: () => ({ id: 1 }) }));
vi.mock('@/modules/products/components/AlumnosDeFormacion', () => ({ default: () => null }));
vi.mock('@/shared/components/ui/ElegirCampus', () => ({ default: () => null }));

const { default: FormacionEditorPage } = await import('@/modules/products/pages/FormacionEditorPage');
const { default: FormacionesPage } = await import('@/modules/products/pages/FormacionesPage');

beforeEach(() => { get.mockReset(); post.mockReset(); put.mockReset(); toast.mockReset(); });
afterEach(cleanup);

const formacion = (extra = {}) => ({
  id: 55, project_id: 1, nombre: 'Máster en Voz', tipo_formacion: 'master', tipo_por_nombre: null,
  horas_totales: 1500, horas_texto: '1500 horas', precio: null, moneda: 'EUR', modalidad: 'Online',
  fecha_inicio: '2027-02-01', fecha_fin: null, fecha_inicio_texto: null, activa: true, de_la_web: false, url_info: null,
  horas_de_los_modulos: 0, tutoras: [],
  cursos_moodle: [{ curso_moodle_id: 9, curso_nombre: 'Máster en Voz', url: null, dias_secciones: [null, 30, 45] }],
  modulos: [
    { id: 1, orden: 0, titulo: 'Fundamentos', descripcion: null, horas: null, dias_desbloqueo: null },
    { id: 2, orden: 1, titulo: 'Práctica', descripcion: null, horas: null, dias_desbloqueo: 30 },
    { id: 3, orden: 2, titulo: 'Final', descripcion: null, horas: null, dias_desbloqueo: 45 },
  ],
  moodle: { disponible: true, conectado: true },
  ...extra,
});

const DISTINTA = { posicion: 1, modulo: 'Práctica', en_moodle: 15, desde_moodle: 1, aqui: 30 };
const estado = (distintas, extra = {}) => ({
  curso_id: 9, comprobado_en: '2026-12-01T10:30:00.000Z', lectura: 'ok', distintas, motivo: null, ...extra,
});
const SIN_COMPROBAR = { curso_id: 9, comprobado_en: null, lectura: null, distintas: [], motivo: 'sin_comprobar' };

/** Las respuestas del servidor simulado; `desbloqueo` es lo último que tiene guardado. */
const servidor = ({ ficha = formacion(), desbloqueo = estado([DISTINTA]) } = {}) => {
  get.mockImplementation((url) => {
    if (url.startsWith('/products/55/formacion/moodle/desbloqueo')) return Promise.resolve({ success: true, data: desbloqueo });
    if (url.startsWith('/products/55/formacion/moodle')) {
      return Promise.resolve({ success: true, data: { accion: 'actualizar', nombre: ficha.nombre, tipo: 'master', inicio: null, fin: null, secciones: ['Fundamentos', 'Práctica', 'Final'], desbloqueo: [null, 30, 45], cursos_unidos: [{ id: 9, nombre: 'Máster en Voz', url: null }] } });
    }
    if (url.startsWith('/products/55/formacion?')) return Promise.resolve({ success: true, data: ficha });
    return Promise.resolve({ success: true, data: [] });
  });
};
const abrirFicha = () => render(
  <MemoryRouter initialEntries={['/productos/formaciones/55?campus=1']}>
    <Routes><Route path="/productos/formaciones/:id" element={<FormacionEditorPage />} /></Routes>
  </MemoryRouter>,
);
const pidioDesbloqueo = () => get.mock.calls.filter(([u]) => String(u).startsWith('/products/55/formacion/moodle/desbloqueo'));

describe('la ficha avisa de los días distintos en Moodle', () => {
  it('en el módulo afectado: qué tiene Moodle, qué tiene el CRM y qué hacer', async () => {
    servidor();
    abrirFicha();
    const aviso = await screen.findByTestId('modulo-desbloqueo-distinto');
    expect(aviso).toHaveTextContent('En Moodle tiene 15 días; aquí, 30. Al llevarlo a Moodle se pondrán 30.');
    expect(within(aviso).getByRole('button', { name: /Traer lo de Moodle/ })).toBeInTheDocument();
    // Solo ese módulo: los otros dos coinciden.
    expect(screen.getAllByTestId('modulo-desbloqueo-distinto')).toHaveLength(1);
    // El panel de «Curso de Moodle» resume y ofrece las dos salidas.
    const panel = screen.getByTestId('desbloqueo-frente-a-moodle');
    expect(within(panel).getByTestId('desbloqueo-resumen')).toHaveTextContent(/un módulo tiene otros días/);
    expect(within(panel).getByTestId('desbloqueo-resumen')).toHaveTextContent(/Última comprobación/);
    expect(within(panel).getByTestId('desbloqueo-lista')).toHaveTextContent('2. Práctica:');
    expect(within(panel).getByRole('button', { name: /Actualizar en Moodle/ })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: /Traer lo de Moodle/ })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: /Comprobar con Moodle/ })).toBeInTheDocument();
    // Abrir la ficha no llama a Moodle: solo pide lo guardado (GET), nunca un POST.
    expect(post).not.toHaveBeenCalled();
  });

  it('si los días coinciden, no avisa en ningún módulo', async () => {
    servidor({ desbloqueo: estado([]) });
    abrirFicha();
    await screen.findByTestId('desbloqueo-frente-a-moodle');
    await waitFor(() => expect(screen.getByTestId('desbloqueo-resumen')).toHaveTextContent(/son los mismos que en Moodle/));
    expect(screen.queryByTestId('modulo-desbloqueo-distinto')).toBeNull();
    expect(screen.queryByTestId('desbloqueo-lista')).toBeNull();
    expect(screen.queryByRole('button', { name: /Traer lo de Moodle/ })).toBeNull();
  });

  it('días puestos desde la matrícula: se avisa pero no se puede traer', async () => {
    servidor({ desbloqueo: estado([{ ...DISTINTA, en_moodle: 30, desde_moodle: 3 }]) });
    abrirFicha();
    const aviso = await screen.findByTestId('modulo-desbloqueo-distinto');
    expect(aviso).toHaveTextContent('desde la matrícula');
    expect(within(aviso).queryByRole('button', { name: /Traer lo de Moodle/ })).toBeNull();
    expect(within(screen.getByTestId('desbloqueo-frente-a-moodle')).queryByRole('button', { name: /Traer lo de Moodle/ })).toBeNull();
  });

  it('sin comprobar o sin poder leer Moodle: lo dice y no avisa en los módulos', async () => {
    servidor({ desbloqueo: SIN_COMPROBAR });
    abrirFicha();
    await waitFor(() => expect(screen.getByTestId('desbloqueo-resumen')).toHaveTextContent(/pulsa «Comprobar con Moodle»/));
    expect(screen.queryByTestId('modulo-desbloqueo-distinto')).toBeNull();
    cleanup();
    servidor({ desbloqueo: estado([], { lectura: 'sin_lectura', motivo: 'sin_lectura' }) });
    abrirFicha();
    await waitFor(() => expect(screen.getByTestId('desbloqueo-resumen')).toHaveTextContent(/plugin del CRM 1\.16\.0/));
    expect(screen.queryByTestId('modulo-desbloqueo-distinto')).toBeNull();
  });

  it('«Comprobar con Moodle» lee ahora y, si hay diferencia, el aviso aparece en el módulo', async () => {
    servidor({ desbloqueo: SIN_COMPROBAR });
    post.mockResolvedValue({ success: true, data: estado([DISTINTA]) });
    abrirFicha();
    await waitFor(() => expect(screen.getByTestId('desbloqueo-resumen')).toHaveTextContent(/Aún no se han comparado/));
    fireEvent.click(screen.getByRole('button', { name: /Comprobar con Moodle/ }));
    expect(await screen.findByTestId('modulo-desbloqueo-distinto')).toHaveTextContent('En Moodle tiene 15 días');
    expect(post).toHaveBeenCalledWith('/products/55/formacion/moodle/desbloqueo', { projectId: 1 });
  });

  it('con cambios sin guardar no compara: las posiciones guardadas ya no son las de la pantalla', async () => {
    servidor();
    abrirFicha();
    await screen.findByTestId('modulo-desbloqueo-distinto');
    fireEvent.change(screen.getByLabelText('Título del módulo 1'), { target: { value: 'Otro título' } });
    await waitFor(() => expect(screen.queryByTestId('modulo-desbloqueo-distinto')).toBeNull());
    expect(screen.getByTestId('desbloqueo-resumen')).toHaveTextContent(/Guarda los cambios/);
  });

  it('sin curso unido, o sin el Moodle disponible: no se pregunta ni se enseña nada', async () => {
    servidor({ ficha: formacion({ cursos_moodle: [] }) });
    abrirFicha();
    await screen.findByLabelText('Título del módulo 1');
    expect(screen.queryByTestId('desbloqueo-frente-a-moodle')).toBeNull();
    cleanup();
    servidor({ ficha: formacion({ moodle: { disponible: false, conectado: true } }) });
    abrirFicha();
    await screen.findByText('Datos');
    expect(screen.queryByTestId('desbloqueo-frente-a-moodle')).toBeNull();
    expect(pidioDesbloqueo()).toHaveLength(0);
  });
});

describe('qué hacer con la diferencia', () => {
  it('«Traer lo de Moodle» de un módulo: copia solo ese y la ficha queda al día', async () => {
    servidor();
    const ficha = formacion();
    ficha.modulos[1].dias_desbloqueo = 15;
    // Tras traerlo, el servidor ya tiene los dos iguales: lo que se vuelve a pedir lo dice.
    post.mockImplementation(async () => {
      servidor({ ficha, desbloqueo: estado([]) });
      return { success: true, data: { desbloqueo: estado([], { traidos: [1], omitidos: [] }), formacion: ficha } };
    });
    abrirFicha();
    const aviso = await screen.findByTestId('modulo-desbloqueo-distinto');
    fireEvent.click(within(aviso).getByRole('button', { name: /Traer lo de Moodle/ }));
    await waitFor(() => expect(screen.queryByTestId('modulo-desbloqueo-distinto')).toBeNull());
    expect(post).toHaveBeenCalledWith('/products/55/formacion/moodle/desbloqueo/traer', { projectId: 1, posiciones: [1] });
    expect(screen.getByLabelText('Se desbloquea a los … días, módulo 2')).toHaveValue(15);
    expect(screen.getByTestId('desbloqueo-resumen')).toHaveTextContent(/son los mismos que en Moodle/);
  });

  it('«Traer lo de Moodle» del panel: pregunta antes y trae todos', async () => {
    servidor();
    post.mockResolvedValue({ success: true, data: { desbloqueo: estado([], { traidos: [1], omitidos: [] }), formacion: formacion() } });
    abrirFicha();
    const panel = await screen.findByTestId('desbloqueo-frente-a-moodle');
    await within(panel).findByRole('button', { name: /Traer lo de Moodle/ });
    fireEvent.click(within(panel).getByRole('button', { name: /Traer lo de Moodle/ }));
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Traer' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/products/55/formacion/moodle/desbloqueo/traer', { projectId: 1 }));
  });

  it('«Actualizar en Moodle» del panel: pregunta antes y lleva lo del CRM', async () => {
    servidor();
    post.mockResolvedValue({ success: true, data: { curso: { creado: false, nombre: 'Máster en Voz', secciones: [1, 2, 3], visible: false, avisos: [] }, formacion: formacion() } });
    abrirFicha();
    const panel = await screen.findByTestId('desbloqueo-frente-a-moodle');
    fireEvent.click(await within(panel).findByRole('button', { name: /Actualizar en Moodle/ }));
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Actualizar' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/products/55/formacion/moodle', { projectId: 1 }));
  });
});

describe('el listado', () => {
  const abrirLista = (porProducto) => {
    get.mockImplementation((url) => {
      if (url === '/products') return Promise.resolve({ data: [{ id: 55, nombre: 'Máster en Voz' }, { id: 56, nombre: 'Curso de Canto' }] });
      if (url.startsWith('/products/formaciones/desbloqueo')) return Promise.resolve({ success: true, data: { por_producto: porProducto } });
      return Promise.resolve({ success: true, data: { por_producto: {}, regla: {}, hoy: '2026-12-01' } });
    });
    return render(<MemoryRouter><FormacionesPage /></MemoryRouter>);
  };

  it('marca las formaciones con alguna diferencia y solo esas', async () => {
    abrirLista({ 55: 2 });
    await screen.findByText('Máster en Voz');
    const marcas = await screen.findAllByTestId('marca-desbloqueo-distinto');
    expect(marcas).toHaveLength(1);
    expect(marcas[0].closest('li')).toHaveTextContent('Máster en Voz');
    expect(screen.getByText('Curso de Canto').closest('li')).not.toHaveTextContent('Días distintos en Moodle');
  });

  it('sin diferencias, sin marca', async () => {
    abrirLista({});
    await screen.findByText('Máster en Voz');
    await waitFor(() => expect(get).toHaveBeenCalledWith('/products/formaciones/desbloqueo?projectId=1'));
    expect(screen.queryByTestId('marca-desbloqueo-distinto')).toBeNull();
  });
});
