import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

/**
 * Rediseño #1441 · La cola de hoy de una gestora, en la portada.
 *
 *   · Una fila por persona: nombre, tipo, paso y cuándo le tocaba.
 *   · Todo / Llamadas / Mensajes filtran sin volver a pedir.
 *   · El botón abre la ficha de esa persona; «Ver todas» lleva a la cola entera.
 *   · «Hechas» es lo atendido hoy (su fila de la actividad).
 */

vi.mock('@/contexts/ProjectContext', () => ({
  useProjectContext: () => ({ activeProject: { id: 1 }, activeIssuerId: null }),
}));

const permisos = vi.hoisted(() => new Set(['proceso.view', 'reports.mis_informes']));
vi.mock('@/shared/hooks/usePermission', () => ({
  default: () => ({ can: (p) => permisos.has(p) }),
}));

const fila = (id, nombre, canal, retraso = 0) => ({
  lead_id: id, lead_nombre: nombre, lead_estado: 'nuevo', responsable_id: 7, paso_id: id * 10,
  gestora: 'Laura', clave: 'p1', orden: 1, paso_nombre: 'Primer contacto', canales: [canal],
  paso_nota: null, fecha_prevista: '2026-12-10', dias_de_retraso: retraso, contactos: 0,
  producto: 'Máster en Psicología', producto_precio: null, avisa_plazas: false, project_id: 1, proyecto: 'Psiko',
});

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/shared/api/client', () => ({ default: api }));

const { default: ColaDeHoy } = await import('@/shared/components/dashboard/ColaDeHoy');

beforeEach(() => {
  api.get.mockReset();
  api.get.mockImplementation(async (url) => {
    if (url.startsWith('/proceso/cola')) {
      const data = [
        fila(1, 'Jorge Pérez', 'llamada', 3),
        fila(2, 'Marta Ruiz', 'whatsapp'),
        fila(3, 'Ana López', 'llamada'),
        ...Array.from({ length: 7 }, (_, i) => fila(10 + i, `Persona ${i}`, 'llamada')),
      ];
      return { success: true, data, pagination: { total: 12, totalPages: 1 } };
    }
    if (url.startsWith('/informes/actividad-comercial')) {
      return { success: true, data: { filas: [{ user_id: 7, comercial: 'Laura', personas: 11 }], equipo: {} } };
    }
    return { success: true, data: null };
  });
});

describe('la cola de hoy (#1441)', () => {
  it('una fila por persona, con su tipo, su paso y cuándo le tocaba', async () => {
    const onResumen = vi.fn();
    render(<MemoryRouter><ColaDeHoy onAbrir={() => {}} onResumen={onResumen} /></MemoryRouter>);
    expect(await screen.findByText('Jorge Pérez')).toBeInTheDocument();
    expect(screen.getAllByText('Primer contacto · Máster en Psicología').length).toBeGreaterThan(0);
    expect(screen.getByText('Hace 3 d')).toBeInTheDocument();
    // Se ven 8; el resto, en la cola entera.
    expect(screen.getByRole('link', { name: 'Ver todas' })).toHaveAttribute('href', '/prospectos/cola');
    expect(screen.getByText(/4 más/)).toBeInTheDocument();
    await waitFor(() => expect(onResumen).toHaveBeenLastCalledWith({ pendientes: 12, hechas: 11 }));
  });

  it('«Mensajes» deja solo los que empiezan por escrito', async () => {
    render(<MemoryRouter><ColaDeHoy onAbrir={() => {}} /></MemoryRouter>);
    await screen.findByText('Jorge Pérez');
    const [pestana] = screen.getAllByRole('tab', { name: /Mensajes/ });
    fireEvent.click(pestana);
    expect(screen.queryByText('Jorge Pérez')).toBeNull();
    expect(screen.getByText('Marta Ruiz')).toBeInTheDocument();
  });

  it('el botón de la fila abre la ficha de esa persona', async () => {
    const onAbrir = vi.fn();
    render(<MemoryRouter><ColaDeHoy onAbrir={onAbrir} /></MemoryRouter>);
    await screen.findByText('Jorge Pérez');
    fireEvent.click(screen.getAllByRole('button', { name: 'Escribir' })[0]);
    expect(onAbrir).toHaveBeenCalledWith(2);
  });

  it('sin permiso para la cola, no sale ni se pide', async () => {
    permisos.delete('proceso.view');
    const { container } = render(<MemoryRouter><ColaDeHoy onAbrir={() => {}} /></MemoryRouter>);
    expect(container.textContent).toBe('');
    expect(api.get).not.toHaveBeenCalledWith(expect.stringMatching(/^\/proceso\/cola/));
    permisos.add('proceso.view');
  });
});
