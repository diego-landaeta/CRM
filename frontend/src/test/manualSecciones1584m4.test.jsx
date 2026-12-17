// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

/*
  #1584, tanda Manual-4: el Manual explica las pantallas de «Sistema» que no
  tenían sección: Roles y permisos, las cinco de Conexión (en una sola sección),
  Claves y variables, Registro, Status, Notificaciones y Novedades, y Mis
  preferencias. Van al final del grupo «Sistema», cada una dice quién la ve, y
  el buscador las encuentra por lo que buscaría quien no sabe cómo se llaman.
*/

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1, role: 'admin' }, permissions: { '*': true }, refreshUser: vi.fn() }),
}));
vi.mock('@/shared/hooks/usePermission', () => ({
  default: () => ({ can: () => true, tieneRol: () => true }),
}));

const { default: ManualPage } = await import('@/modules/manual/pages/ManualPage');

const NUEVAS = [
  { id: 'roles', titulo: 'Roles y permisos' },
  { id: 'conexiones', titulo: 'Conexiones' },
  { id: 'claves', titulo: 'Claves y variables' },
  { id: 'registro', titulo: 'Registro' },
  { id: 'status', titulo: 'Status' },
  { id: 'notificaciones', titulo: 'Notificaciones y Novedades' },
  { id: 'preferencias', titulo: 'Mis preferencias' },
];

const pintar = () => render(<MemoryRouter initialEntries={['/manual']}><ManualPage /></MemoryRouter>);
const buscador = () => screen.getByRole('searchbox', { name: 'Buscar en el manual' });
const resultados = () => screen.queryByRole('list', { name: 'Resultados del manual' });
const nombres = () => within(resultados()).getAllByRole('button').map((b) => b.textContent.replace(/^\d+/, ''));
/** El texto de UNA sección: de su cabecera a la siguiente. */
const seccion = (container, id) => {
  let t = '';
  for (let n = container.querySelector(`header#${id}`).nextElementSibling; n && n.tagName !== 'HEADER'; n = n.nextElementSibling) t += n.textContent;
  return t;
};

beforeAll(() => { Element.prototype.scrollIntoView = vi.fn(); });
afterEach(cleanup);

describe('las secciones del Manual-4 (#1584)', () => {
  it.each(NUEVAS)('$titulo sale con su título, como sección', ({ id, titulo }) => {
    const { container } = pintar();
    const cabecera = container.querySelector(`header#${id}`);
    expect(cabecera).not.toBeNull();
    expect(within(cabecera).getByRole('heading', { level: 2 })).toHaveTextContent(titulo);
  });

  it('el índice las pone al final de «Sistema», detrás de las que ya estaban', () => {
    const { container } = pintar();
    const indice = container.querySelector('[data-recorrido="manual-indice"]');
    const grupo = within(indice).getByText('Sistema').parentElement;
    const botones = within(grupo).getAllByRole('button').map((b) => b.textContent.replace(/^\d+/, ''));
    expect(botones.slice(0, 6)).toEqual(['Contabilidad', 'Facturación', 'Certificados', 'Configuración', 'Integraciones (Make)', 'Disponibilidad']);
    expect(botones.slice(6)).toEqual(NUEVAS.map((n) => n.titulo));
  });

  it('no repite Configuración, Integraciones (Make) ni Disponibilidad', () => {
    const { container } = pintar();
    for (const id of ['configuracion', 'integraciones', 'disponibilidad']) expect(container.querySelectorAll(`header#${id}`)).toHaveLength(1);
  });

  it.each(NUEVAS)('$titulo dice quién la ve', ({ id }) => {
    const { container } = pintar();
    expect(seccion(container, id)).toContain('Quién lo ve:');
  });

  it('Conexiones reúne las cinco pantallas de Conexión y remite a Make en vez de repetirlo', () => {
    const { container } = pintar();
    const t = seccion(container, 'conexiones');
    for (const p of ['MCP', 'Moodle', 'Conectores', 'Webhooks', 'Asignación de leads']) expect(t).toContain(p);
    expect(t).toContain('está en la sección «Integraciones (Make)»');
    expect(t).toContain('«Registro de decisiones»');
  });

  it('los permisos son los del catálogo, por su nombre', () => {
    const { container } = pintar();
    expect(seccion(container, 'roles')).toContain('«Ver roles»');
    expect(seccion(container, 'roles')).toContain('«Cambiar roles»');
    expect(seccion(container, 'conexiones')).toContain('«Usar el MCP»');
    expect(seccion(container, 'claves')).toContain('«Revelar una clave» son de soporte');
    expect(seccion(container, 'registro')).toContain('«Ver lo del sistema en el registro»');
    expect(seccion(container, 'status')).toContain('«Ver WooCommerce»');
    expect(seccion(container, 'notificaciones')).toContain('«Mandar novedades»');
  });

  it('Roles explica la pestaña «Vista», que es del 360', () => {
    const { container } = pintar();
    expect(seccion(container, 'roles')).toContain('qué bloques ve en el dashboard');
  });

  it('Claves dice que la lista nunca trae el valor y que mirarlo queda registrado', () => {
    const { container } = pintar();
    const t = seccion(container, 'claves');
    expect(t).toContain('La lista nunca trae el valor');
    expect(t).toContain('queda registrado quién la miró');
  });

  it.each([
    ['permisos', 'Roles y permisos'],
    ['mcp', 'Conexiones'],
    ['asignacion de leads', 'Conexiones'],
    ['woocommerce', 'Conexiones'],
    ['revelar', 'Claves y variables'],
    ['auditoria', 'Registro'],
    ['caido', 'Status'],
    ['no molestar', 'Notificaciones y Novedades'],
    ['novedades', 'Notificaciones y Novedades'],
    ['tema oscuro', 'Mis preferencias'],
  ])('el buscador lleva «%s» a %s', (consulta, seccionBuscada) => {
    pintar();
    fireEvent.change(buscador(), { target: { value: consulta } });
    expect(nombres()).toContain(seccionBuscada);
  });
});
