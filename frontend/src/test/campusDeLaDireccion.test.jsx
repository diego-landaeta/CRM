import { StrictMode } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

/** `?campus=12`: la pantalla se abre con ese campus, si es de los de quien mira. */
const p = vi.hoisted(() => ({ ctx: null }));
vi.mock('@/contexts/ProjectContext', () => ({ useProjectContext: () => p.ctx }));
const { useCampusDeLaPantalla } = await import('@/shared/hooks/useCampusDeLaPantalla');
const projects = [{ id: 1, nombre: 'Uno', sociedad_emisora_id: 5 }, { id: 2, nombre: 'Dos', sociedad_emisora_id: 5 }, { id: 3, nombre: 'Tres', sociedad_emisora_id: 5 }];
const abrir = (busqueda, ctx = {}) => {
  window.history.replaceState(null, '', `/instagram${busqueda}`);
  p.ctx = { activeProject: null, activeIssuerId: null, projects, ...ctx };
  return renderHook(() => useCampusDeLaPantalla(), { wrapper: StrictMode });
};
afterEach(() => window.history.replaceState(null, '', '/'));

describe('el campus de la dirección', () => {
  it('viene elegido, y se puede cambiar', () => {
    const { result } = abrir('?campus=2');
    expect([result.current.id, result.current.nombre]).toEqual([2, 'Dos']);
    act(() => result.current.elegir(3));
    expect(result.current.id).toBe(3);
  });
  it('uno que no es suyo no vale, y el de la cabecera manda', () => {
    expect(abrir('?campus=99').result.current.id).toBeNull();
    expect(abrir('?campus=2', { activeProject: { id: 1, nombre: 'Uno' } }).result.current.id).toBe(1);
  });
  it('al cambiar de empresa arriba se olvida', () => {
    const { result, rerender } = abrir('?campus=2');
    p.ctx = { ...p.ctx, activeIssuerId: 5 };
    rerender();
    expect(result.current.id).toBeNull();
  });
});
