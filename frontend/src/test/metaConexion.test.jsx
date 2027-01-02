import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

/** Anuncios › Conexión con Meta: qué tiene cada campus y los avisos de Instagram. */
const p = vi.hoisted(() => ({ permisos: [], proyecto: { activeProject: null, activeIssuerId: 4 }, api: { campus: null, avisos: null, ponerAvisos: null } }));
vi.mock('@/shared/hooks/usePermission', () => {
  const usar = () => ({ can: (k) => p.permisos.includes(k) });
  return { default: usar, usePermission: usar };
});
vi.mock('@/contexts/ProjectContext', () => ({ useProjectContext: () => p.proyecto }));
vi.mock('@/shared/hooks/useToast', () => ({ toast: vi.fn() }));
vi.mock('@/modules/meta-ads/components/MetaAppCard', () => ({ default: () => <p>La app de Meta</p> }));
vi.mock('@/modules/meta-ads/api/conexiones.api', () => ({ conexionesApi: p.api }));
const { default: Pagina } = await import('@/modules/meta-ads/pages/MetaConexionPage');

const CAMPUS = [
  { id: 6, nombre: 'Campus Uno', anuncios: [{ nombre: 'Cuenta Uno', falla: false, ultima: null }], instagram: [{ nombre: '@uno', encendida: false, falla: false }], pixel: null },
  { id: 7, nombre: 'Campus Dos', anuncios: [], instagram: [], pixel: { id: '12345678', conectado: true, encendido: true } },
];
const pintar = () => render(<MemoryRouter><Pagina /></MemoryRouter>);
beforeEach(() => {
  p.permisos = ['meta_ads.edit', 'meta_ads.app', 'compras_meta.gestionar'];
  p.api.campus = vi.fn().mockResolvedValue({ data: CAMPUS });
  p.api.avisos = vi.fn().mockResolvedValue({ data: { estado: 'sin_poner', direccion: 'https://crm.test/aviso' } });
  p.api.ponerAvisos = vi.fn().mockResolvedValue({ data: { estado: 'bien', direccion: 'https://crm.test/aviso' } });
});

describe('Conexión con Meta', () => {
  it('dice qué tiene cada campus y lleva a ponerlo con el campus elegido', async () => {
    pintar();
    expect(await screen.findByRole('link', { name: 'Instagram de Campus Uno: @uno, Conectada, apagada' })).toHaveAttribute('href', '/instagram?campus=6');
    expect(screen.getByRole('link', { name: 'Cuenta de anuncios de Campus Dos: Conectar' })).toHaveAttribute('href', '/meta-ads?campus=7');
    expect(screen.getByRole('link', { name: 'Píxel de Campus Dos: 12345678, Encendido' })).toHaveAttribute('href', '/meta-ads/pixel?campus=7');
    expect(p.api.campus).toHaveBeenCalledWith({ projectId: undefined, issuerId: 4 });
  });
  it('activa los avisos con un botón', async () => {
    pintar();
    fireEvent.click(await screen.findByRole('button', { name: 'Activar' }));
    await waitFor(() => expect(p.api.ponerAvisos).toHaveBeenCalledWith(false));
    expect(await screen.findByText('Activados')).toBeInTheDocument();
  });
  it('si van a otro sitio, lo dice y pide confirmarlo', async () => {
    p.api.avisos.mockResolvedValue({ data: { estado: 'otra', direccion: 'https://crm.test/aviso', van_a: 'https://otro.test/aviso' } });
    pintar();
    fireEvent.click(await screen.findByRole('button', { name: 'Activar' }));
    expect(p.api.ponerAvisos).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Traerlos aquí' }));
    await waitFor(() => expect(p.api.ponerAvisos).toHaveBeenCalledWith(true));
  });
  it('sin los permisos de la app ni del píxel, no salen; sin el de conectar, nada', async () => {
    p.permisos = ['meta_ads.edit'];
    const { unmount } = pintar();
    await screen.findByText('Campus Uno');
    expect(screen.queryByText('La app de Meta')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Activar' })).toBeNull();
    expect(screen.queryByText('Píxel')).toBeNull();
    unmount();
    p.permisos = []; p.api.campus.mockClear();
    pintar();
    expect(screen.getByText('Conectar Meta es cosa de administración.')).toBeInTheDocument();
    expect(p.api.campus).not.toHaveBeenCalled();
  });
});
