// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// El móvil del rediseño (#1441): la barra de abajo y el «Más». Lo que defiende:
// que salen del mismo menú filtrado por permisos que el del PC (nadie ve en el
// móvil una entrada que no podría abrir, ni pierde una que sí tiene).

const estado = vi.hoisted(() => ({ can: () => true }));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 3, nombre: 'Laura Méndez', email: 'laura@ejemplo.test', role: 'gestor' },
    permissions: { '*': true },
    logout: vi.fn(),
  }),
}));
vi.mock('@/shared/hooks/usePermission', () => ({ default: () => ({ can: (k) => estado.can(k) }) }));
vi.mock('@/contexts/ProjectContext', () => ({
  useProjectContext: () => ({
    activeProject: { id: 1, nombre: 'Psiko Aprende', tipo: 'educacion' },
    projects: [{ id: 1, nombre: 'Psiko Aprende' }],
    setActiveProject: vi.fn(),
  }),
}));
vi.mock('@/contexts/ThemeContext', () => ({
  useTheme: () => ({ theme: 'light', toggleTheme: vi.fn() }),
  useOptionalTheme: () => 'light',
}));
vi.mock('@/shared/api/client', () => ({
  default: { get: vi.fn().mockResolvedValue({ success: true, data: [] }), post: vi.fn() },
}));
vi.mock('@/shared/hooks/useToast', () => ({ toast: vi.fn() }));
// El selector pide la lista de proyectos y la sesión: aquí solo importa que esté.
vi.mock('@/shared/components/layout/SelectorProyecto', () => ({
  default: ({ chip }) => <button type="button" data-chip={chip ? 'si' : 'no'}>Psiko Aprende</button>,
}));

import Sidebar, { entradasVisiblesDelMenu, entradasDelMenu, destinoDeLaEntrada, entradaDeLaRuta } from '@/shared/components/layout/Sidebar';
import BarraInferior from '@/shared/components/layout/BarraInferior';
import { publicarCuenta } from '@/shared/lib/cuentasDelMenu';

beforeEach(() => { estado.can = () => true; localStorage.clear(); });
afterEach(cleanup);

const barra = (ruta = '/', props = {}) => render(
  <MemoryRouter initialEntries={[ruta]}><BarraInferior {...props} /></MemoryRouter>,
);

describe('la barra de abajo del móvil', () => {
  it('con todo: Hoy, WhatsApp, Buscar, Prospectos y Más, y marca dónde se está', () => {
    barra('/prospectos');
    const nav = screen.getByRole('navigation', { name: 'Navegación inferior' });
    const nombres = [...nav.children].map((e) => e.textContent);
    expect(nombres).toEqual(['Hoy', 'WhatsApp', 'Buscar', 'Prospectos', 'Más']);
    expect(within(nav).getByRole('link', { name: 'Prospectos' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: 'Hoy' })).not.toHaveAttribute('aria-current');
    // Escritorio igual que antes: la barra no existe a partir de 1024 px.
    expect(nav.className).toMatch(/lg:hidden/);
  });

  it('sin permiso de prospectos ni de WhatsApp, esos huecos no salen; Buscar y Más, sí', () => {
    estado.can = (k) => !k.startsWith('leads.') && !k.startsWith('whatsapp.');
    barra('/');
    const nav = screen.getByRole('navigation', { name: 'Navegación inferior' });
    expect(within(nav).queryByRole('link', { name: 'Prospectos' })).toBeNull();
    expect(within(nav).queryByRole('link', { name: 'WhatsApp' })).toBeNull();
    expect(within(nav).getByRole('button', { name: 'Buscar' })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Más' })).toBeInTheDocument();
  });

  it('cada atajo es una pantalla que el menú ya le enseña', () => {
    const visibles = entradasVisiblesDelMenu({ user: { id: 3, role: 'gestor' }, can: estado.can, activeProject: { id: 1, tipo: 'educacion' } });
    barra('/');
    for (const a of screen.getAllByRole('link')) {
      expect(visibles.map((e) => e.to)).toContain(a.getAttribute('href'));
    }
  });

  it('Más abre y cierra el menú, y con él abierto se marca Más y no la pantalla de debajo', () => {
    const onMas = vi.fn();
    barra('/', { masAbierto: true, onMas });
    const mas = screen.getByRole('button', { name: 'Más' });
    expect(mas).toHaveAttribute('aria-expanded', 'true');
    expect(mas).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Hoy' })).not.toHaveAttribute('aria-current');
    fireEvent.click(mas);
    expect(onMas).toHaveBeenCalled();
  });

  it('Buscar abre el buscador (Ctrl K)', () => {
    const abierto = vi.fn();
    window.addEventListener('crm:open-palette', abierto);
    barra('/');
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    window.removeEventListener('crm:open-palette', abierto);
    expect(abierto).toHaveBeenCalledTimes(1);
  });

  it('Hoy y WhatsApp llevan su cuenta en un círculo; el nombre del enlace no cambia', () => {
    try {
      barra('/');
      const nav = screen.getByRole('navigation', { name: 'Navegación inferior' });
      // Sin nada publicado, no hay círculo.
      expect(nav.querySelectorAll('.bg-primary')).toHaveLength(0);
      // Lo que publica la cola de Hoy y lo que cuenta el menú, sin pedir nada más.
      act(() => { publicarCuenta('hoy', 9); publicarCuenta('whatsapp', 120); });
      const hoy = within(nav).getByRole('link', { name: 'Hoy' });
      const wa = within(nav).getByRole('link', { name: 'WhatsApp' });
      const circuloHoy = hoy.querySelector('.bg-primary');
      expect(circuloHoy).toHaveTextContent('9');
      expect(circuloHoy).toHaveAttribute('aria-hidden', 'true');
      expect(circuloHoy.className).toMatch(/h-\[18px\]/);
      expect(wa.querySelector('.bg-primary')).toHaveTextContent('99+');
      // Prospectos no lleva círculo; y a cero, desaparece.
      expect(within(nav).getByRole('link', { name: 'Prospectos' }).querySelector('.bg-primary')).toBeNull();
      act(() => publicarCuenta('hoy', 0));
      expect(hoy.querySelector('.bg-primary')).toBeNull();
    } finally {
      publicarCuenta('hoy', null);
      publicarCuenta('whatsapp', null);
    }
  });
});

describe('el «Más» del móvil', () => {
  const montarMas = () => render(<MemoryRouter><Sidebar movil onNavigate={() => {}} /></MemoryRouter>);

  it('enseña las mismas entradas que el menú del PC, y por ellas llega a todas sus pantallas', () => {
    montarMas();
    const menu = screen.getByRole('navigation', { name: 'Menu principal' });
    const enMas = new Set(within(menu).getAllByRole('link').map((a) => a.getAttribute('href')));
    // Menú corto (#1441): una fila por entrada, que lleva a su primera pantalla; lo
    // demás son pestañas dentro de su página.
    const user = { id: 3, nombre: 'Laura Méndez', role: 'gestor' };
    const entradas = entradasDelMenu({ user, can: estado.can, modules: undefined, projectType: undefined, soloColab: false });
    expect([...enMas].sort()).toEqual([...new Set(entradas.map((e) => destinoDeLaEntrada(e.paginas)))].sort());
    // Y ninguna se pierde: cada pantalla que tiene en el menú es de alguna entrada.
    const visibles = entradasVisiblesDelMenu({ user, can: estado.can, activeProject: { id: 1, nombre: 'Psiko Aprende', tipo: 'educacion' } });
    expect(visibles.length).toBeGreaterThan(entradas.length);
    for (const p of visibles) expect(entradaDeLaRuta(p.to, entradas), p.to).toBeTruthy();
  });

  it('cada bloque lleva su ancla del recorrido y las filas miden 44 px', () => {
    const { container } = montarMas();
    expect(container.querySelector('[data-recorrido="menu-hoy"]')).toBeTruthy();
    for (const a of screen.getAllByRole('link')) expect(a.className).toMatch(/\bh-11\b/);
  });

  it('lleva el selector de proyecto y, en «Cuenta», lo del menú del avatar', () => {
    montarMas();
    expect(screen.getByRole('heading', { name: 'Más' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Psiko Aprende' })).toHaveAttribute('data-chip', 'si');
    const cuenta = screen.getByRole('group', { name: 'Cuenta' });
    // El manual, soporte, pedir acceso y los recorridos, dentro de «Ayuda y manual».
    const ayuda = within(cuenta).getByRole('button', { name: 'Ayuda y manual' });
    expect(ayuda).toHaveAttribute('aria-expanded', 'false');
    expect(within(cuenta).queryByRole('button', { name: 'Manual del CRM' })).toBeNull();
    fireEvent.click(ayuda);
    expect(ayuda).toHaveAttribute('aria-expanded', 'true');
    // La brújula que estaba arriba (CRM#1012), aquí: el general siempre, con su ancla.
    const recorridos = within(cuenta).getByRole('group', { name: 'Recorridos' });
    expect(recorridos).toHaveAttribute('data-recorrido', 'cabecera-recorrido');
    expect(within(recorridos).getByRole('button', { name: 'Recorrido general' })).toBeInTheDocument();
    for (const nombre of ['Mi cuenta', 'Manual del CRM', 'Soporte', 'Pedir acceso o permiso', 'Modo oscuro', 'Cerrar sesión']) {
      expect(within(cuenta).getByRole('button', { name: nombre })).toBeInTheDocument();
    }
    expect(within(cuenta).getByText('Laura Méndez · Gestor')).toBeInTheDocument();
  });
});
