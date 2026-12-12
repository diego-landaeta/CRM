import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

/**
 * CRM#1420 · «Mi vista» de verdad (Diego, 08/12).
 *
 * «Como gestora, escondes "Clientes" y desaparece del menú». Hasta ahora se
 * guardaba y el menú no lo leía. Aquí se fija:
 *   · el menú quita las entradas de `view.rutas_escondidas` (las calcula el
 *     servidor con el catálogo de `role-views.defaults.js`);
 *   · cada casilla del catálogo es una entrada que existe en el menú;
 *   · lo que esconde cada ROL fijo no le quita a nadie nada de lo que ve hoy;
 *   · «Mi vista» guarda lo tuyo (sin lo del rol, que va con candado) y vuelve
 *     a pedir /auth/me para que el menú cambie en el momento.
 */

const auth = vi.hoisted(() => ({ valor: { user: null, permissions: null } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth.valor }));
vi.mock('@/contexts/ProjectContext', () => ({ useProjectContext: () => ({}) }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({}), useOptionalTheme: () => 'dark' }));
vi.mock('@/shared/api/client', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }));
vi.mock('@/shared/hooks/useToast', () => ({ toast: vi.fn() }));

const { NAV_SECTIONS, entradasDeSeccion, canSeeItem, esSoloColaboraciones } = await import('@/shared/components/layout/Sidebar');
const { crearCan } = await import('@/shared/hooks/usePermission');
const { rolesDe } = await import('@/shared/lib/roles');
const { resolverPermisos } = await import('../../../backend/src/modules/permissions/resolver.js');
const {
  SIDEBAR_ITEMS_CATALOG, DASHBOARD_WIDGETS_CATALOG, SYSTEM_ROLE_VIEWS, rutasDe,
} = await import('../../../backend/src/modules/permissions/role-views.defaults.js');
const { default: MiVista } = await import('@/modules/preferences/components/MiVista');

const persona = (role, extra = {}) => ({ id: 1, role, roles_extra: [], excepciones: {}, factura_manager: false, gestor_colaboraciones: false, usa_mcp: false, ...extra });

/** El menú que ve esa persona, «Sección › Entrada», con estas rutas escondidas. */
function menuDe(p, escondidas, projectType = 'educacion') {
  const user = { id: p.id, role: p.role, roles_extra: p.roles_extra, factura_manager: p.factura_manager, gestor_colaboraciones: p.gestor_colaboraciones, usa_mcp: p.usa_mcp };
  const can = crearCan(user, resolverPermisos({ role: p.role, roles_extra: p.roles_extra, excepciones: p.excepciones }).mapa);
  const soloColab = esSoloColaboraciones(user);
  const out = [];
  for (const s of NAV_SECTIONS) {
    if (Array.isArray(s.salvoTipo) && s.salvoTipo.includes(projectType)) continue;
    for (const item of entradasDeSeccion(s, { user, can, projectType, soloColab, escondidas })) {
      if (!item.children) { out.push(`${s.label} › ${item.label}`); continue; }
      for (const c of item.children.filter((x) => canSeeItem(x, rolesDe(user), undefined, projectType, soloColab, user, can))) {
        out.push(`${s.label} › ${item.label} › ${c.label}`);
      }
    }
  }
  return out;
}

const RUTAS_DEL_MENU = new Set(NAV_SECTIONS.flatMap((s) => s.items.flatMap((it) => [it.to, ...(it.children || []).map((c) => c.to)])).filter(Boolean));

describe('el menú lee «Mi vista» (#1420)', () => {
  it('como gestora, escondes «Clientes» y desaparece del menú', () => {
    const gestora = persona('gestor');
    const antes = menuDe(gestora, rutasDe(SYSTEM_ROLE_VIEWS.gestor.hidden_sidebar_items));
    expect(antes.some((e) => e.endsWith('› Clientes'))).toBe(true);

    const despues = menuDe(gestora, rutasDe([...SYSTEM_ROLE_VIEWS.gestor.hidden_sidebar_items, 'clients']));
    expect(despues.some((e) => e.endsWith('› Clientes'))).toBe(false);
    // Solo eso: el resto del menú, igual.
    expect(despues).toEqual(antes.filter((e) => !e.endsWith('› Clientes')));
  });

  it('un grupo con todos sus hijos escondidos no se pinta (WhatsApp)', () => {
    const admin = persona('admin');
    expect(menuDe(admin, []).some((e) => e.includes('› WhatsApp ›'))).toBe(true);
    expect(menuDe(admin, rutasDe(['whatsapp'])).some((e) => e.includes('WhatsApp'))).toBe(false);
  });

  it('cada casilla del catálogo es una entrada que existe en el menú', () => {
    for (const it of SIDEBAR_ITEMS_CATALOG) {
      for (const ruta of it.rutas) expect(RUTAS_DEL_MENU.has(ruta), `${it.label}: ${ruta}`).toBe(true);
    }
  });

  it('lo que esconde cada rol fijo no le quita a nadie nada de lo que ve hoy', () => {
    for (const [rol, vista] of Object.entries(SYSTEM_ROLE_VIEWS)) {
      const p = persona(rol);
      for (const tipo of ['educacion', 'ia']) {
        expect(menuDe(p, rutasDe(vista.hidden_sidebar_items), tipo), `${rol} en ${tipo}`).toEqual(menuDe(p, [], tipo));
      }
    }
  });
});

describe('la pantalla «Mi vista» (#1420)', () => {
  const vista = {
    del_rol: { hidden_sidebar_items: ['reports'], dashboard_widgets: DASHBOARD_WIDGETS_CATALOG.map((w) => w.id) },
    catalogo: { sidebar_items: SIDEBAR_ITEMS_CATALOG.map(({ id, label }) => ({ id, label })), dashboard_widgets: DASHBOARD_WIDGETS_CATALOG },
  };
  let refreshUser;
  beforeEach(() => {
    refreshUser = vi.fn();
    auth.valor = { user: { id: 5, role: 'gestor' }, view: vista, refreshUser };
  });

  it('guarda lo tuyo sin lo del rol y vuelve a pedir la vista para que cambie el menú', async () => {
    const update = vi.fn(async () => true);
    render(<MiVista preferences={{ hidden_sidebar_items: [], dashboard_widgets: [] }} update={update} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clientes' }));
    expect(update).toHaveBeenCalledWith({ hidden_sidebar_items: ['clients'] });
    await waitFor(() => expect(refreshUser).toHaveBeenCalled());
  });

  it('lo que recorta el rol sale con candado y no se toca', () => {
    const update = vi.fn(async () => true);
    render(<MiVista preferences={{ hidden_sidebar_items: [], dashboard_widgets: [] }} update={update} />);
    const reportes = screen.getByRole('button', { name: /Reportes y Feedback/ });
    expect(reportes).toBeDisabled();
  });

  it('si el guardado falla, no se pide la vista otra vez', async () => {
    const update = vi.fn(async () => false);
    render(<MiVista preferences={{ hidden_sidebar_items: [], dashboard_widgets: [] }} update={update} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clientes' }));
    await waitFor(() => expect(update).toHaveBeenCalled());
    expect(refreshUser).not.toHaveBeenCalled();
  });

  it('ya no lista «Contabilidad»: las casillas son pantallas y bloques de verdad', () => {
    render(<MiVista preferences={{ hidden_sidebar_items: [], dashboard_widgets: [] }} update={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Contabilidad' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Embudo y orígenes' })).toBeInTheDocument();
  });
});
