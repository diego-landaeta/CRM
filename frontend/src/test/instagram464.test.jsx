import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

/** Instagram con palabras clave (épica #464): conectar, encender, la palabra y el chat de prueba. */
const { client, permiso } = vi.hoisted(() => ({
  client: { get: vi.fn(), put: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  permiso: { si: true },
}));
vi.mock('@/shared/api/client', () => ({ default: client }));
vi.mock('@/shared/hooks/useCampusDeLaPantalla', () => ({ useCampusDeLaPantalla: () => ({ id: 2, nombre: 'Campus', fijo: true, opciones: [], elegir: () => {} }) }));
vi.mock('@/shared/hooks/usePermission', () => ({ default: () => ({ can: () => permiso.si }) }));

vi.mock('@/shared/components/ui/VerRecorrido', () => ({ default: () => null }));

import InstagramPage from '@/modules/instagram/pages/InstagramPage';

const cuenta = { id: 7, ig_user_id: '1', username: 'campus', active: false, token_error: null, webhook_error: null, welcome_message: null, handoff_message: null, reglas: [{ id: 1, keyword: 'info', applies_to: 'both', private_message: '¿Qué buscas?', public_reply: null, active: true }] };
const ok = (data) => Promise.resolve({ success: true, data });
let cuentas;
beforeEach(() => {
  vi.clearAllMocks();
  permiso.si = true;
  cuentas = [cuenta];
  client.get.mockImplementation((u) => ok(u.endsWith('/conversations') ? [] : { textos_de_serie: { welcome_message: 'Hola', handoff_message: 'Gracias' }, cuentas }));
  for (const m of ['put', 'post', 'patch', 'delete']) client[m].mockImplementation(() => ok({}));
});
const pintar = () => render(<MemoryRouter><InstagramPage /></MemoryRouter>);

describe('Instagram', () => {
  it('sin permiso no pide nada', () => {
    permiso.si = false;
    pintar();
    expect(client.get).not.toHaveBeenCalled();
  });
  it('sin cuenta, conecta con el token pegado', async () => {
    cuentas = [];
    pintar();
    fireEvent.change(await screen.findByLabelText('Token de Instagram'), { target: { value: 'IGAA-un-token-de-prueba-largo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Conectar' }));
    await waitFor(() => expect(client.post).toHaveBeenCalledWith('/instagram/accounts', { project_id: 2, access_token: 'IGAA-un-token-de-prueba-largo' }));
  });
  it('enciende la cuenta', async () => {
    pintar();
    fireEvent.click(await screen.findByRole('button', { name: 'Encender' }));
    await waitFor(() => expect(client.patch).toHaveBeenCalledWith('/instagram/accounts/7/active', { active: true }));
  });
  it('guarda una palabra nueva', async () => {
    pintar();
    fireEvent.click(await screen.findByRole('button', { name: 'Añadir' }));
    fireEvent.change(screen.getByLabelText('Palabra'), { target: { value: 'beca' } });
    fireEvent.change(screen.getByLabelText(/Mensaje por privado/), { target: { value: '¿Para qué curso?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar palabra' }));
    await waitFor(() => expect(client.put).toHaveBeenCalledWith('/instagram/accounts/7/rules', expect.objectContaining({ keyword: 'beca', private_message: '¿Para qué curso?' })));
  });
  it('la bienvenida nace apagada y se enciende a propósito', async () => {
    pintar();
    const casilla = await screen.findByLabelText(/sin palabra clave/);
    expect(casilla.checked).toBe(false);
    expect(screen.queryByLabelText(/Bienvenida/)).toBeNull();
    fireEvent.click(casilla);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar mensajes' }));
    await waitFor(() => expect(client.put).toHaveBeenCalledWith('/instagram/accounts/7/texts', { welcome_message: 'Hola', handoff_message: 'Gracias', welcome_enabled: true }));
  });
  it('dice cuando no se pudo crear la ficha', async () => {
    const lista = client.get.getMockImplementation();
    client.get.mockImplementation((u) => (u.endsWith('/conversations')
      ? ok([{ id: 1, username: 'ana', nombre: 'Ana', step: 'preguntado', lead_id: null, lead_error: 'x', paused_until: null, ultimo: 'El máster', ultimo_error: null }]) : lista(u)));
    pintar();
    expect(await screen.findByText(/créala a mano/)).toBeTruthy();
  });
  it('el chat de prueba enseña la respuesta y el paso al equipo', async () => {
    client.post.mockImplementation(() => ok({ respuesta: 'Te paso con el equipo', paso: 'entregado', entregar: true }));
    pintar();
    fireEvent.change(await screen.findByLabelText('Texto de prueba'), { target: { value: 'El máster' } });
    fireEvent.click(screen.getByRole('button', { name: 'Probar' }));
    expect(await screen.findByText('Te paso con el equipo')).toBeTruthy();
    expect(screen.getByText(/entraría como prospecto/)).toBeTruthy();
  });
});
