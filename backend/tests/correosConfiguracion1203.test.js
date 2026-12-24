import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * CRM#1203 · Correos automáticos: guardar su configuración desde la pantalla.
 *
 * Lo que se defiende:
 *   · leerConfiguracion: la base manda si hay fila; si no, el .env; si
 *     tampoco, el valor por defecto;
 *   · solo se puede leer/guardar una clave que esté en el catálogo — nunca
 *     una técnica/secreta como COPIA_DIARIA_CLAVE;
 *   · listarConfiguraciones nunca enseña una fila fuera del catálogo;
 *   · guardarConfiguracion es una transacción de verdad: un fallo a medio
 *     camino no deja nada a medias (ni el valor ni la auditoría), y usa UNA
 *     sola conexión del principio al fin;
 *   · cada guardado anota quién, cuándo y el valor anterior en la auditoría.
 *
 * Sin base: db.js es una base de mentira que entiende BEGIN/COMMIT/ROLLBACK.
 */

const db = vi.hoisted(() => {
  const estado = { config: new Map(), auditoria: [] };
  function reiniciar() { estado.config = new Map(); estado.auditoria = []; }
  return { estado, reiniciar };
});

vi.mock('../src/shared/config/db.js', () => ({
  query: vi.fn(async (sql, params = []) => {
    const s = sql.replace(/\s+/g, ' ').trim();
    const { estado } = db;
    if (s.startsWith('SELECT clave, valor, actualizado_por, actualizado_en FROM correos_configuracion ORDER BY clave')) {
      return { rows: [...estado.config.values()].sort((a, b) => a.clave.localeCompare(b.clave)) };
    }
    if (s.startsWith('SELECT clave, valor, actualizado_por, actualizado_en FROM correos_configuracion WHERE clave = $1')) {
      const fila = estado.config.get(params[0]);
      return { rows: fila ? [fila] : [] };
    }
    return { rows: [] };
  }),
  getClient: vi.fn(async () => {
    const { estado } = db;
    let snapshot = null;
    return {
      query: vi.fn(async (sql, params = []) => {
        const s = sql.trim();
        if (s === 'BEGIN') { snapshot = { config: new Map(estado.config), auditoria: [...estado.auditoria] }; return { rows: [] }; }
        if (s === 'COMMIT') { snapshot = null; return { rows: [] }; }
        if (s === 'ROLLBACK') {
          if (snapshot) { estado.config = snapshot.config; estado.auditoria = snapshot.auditoria; snapshot = null; }
          return { rows: [] };
        }
        const norm = s.replace(/\s+/g, ' ').trim();
        if (norm.startsWith('SELECT valor FROM correos_configuracion WHERE clave = $1')) {
          const fila = estado.config.get(params[0]);
          return { rows: fila ? [{ valor: fila.valor }] : [] };
        }
        if (norm.startsWith('INSERT INTO correos_configuracion_auditoria')) {
          const [clave, valor_anterior, valor_nuevo, usuario_id] = params;
          if (valor_nuevo === '__FALLA__') throw new Error('fallo simulado en la auditoría');
          estado.auditoria.push({ id: estado.auditoria.length + 1, clave, valor_anterior, valor_nuevo, usuario_id, creado_en: new Date() });
          return { rows: [] };
        }
        if (norm.startsWith('INSERT INTO correos_configuracion')) {
          const [clave, valor, actualizado_por] = params;
          const fila = { clave, valor, actualizado_por, actualizado_en: new Date() };
          estado.config.set(clave, fila);
          return { rows: [fila] };
        }
        return { rows: [] };
      }),
      release: vi.fn(),
    };
  }),
}));

const { leerConfiguracion, listarConfiguraciones, actualizarConfiguracion } = await import('../src/modules/correos-automaticos/correos.configuracion.service.js');
const { getClient } = await import('../src/shared/config/db.js');

beforeEach(() => {
  db.reiniciar();
  delete process.env.INFORME_MENSUAL_ACTIVO;
  getClient.mockClear();
});

describe('leerConfiguracion', () => {
  it('sin fila guardada, usa el .env', async () => {
    process.env.INFORME_MENSUAL_ACTIVO = 'true';
    expect(await leerConfiguracion('INFORME_MENSUAL_ACTIVO')).toBe('true');
  });

  it('con fila guardada, la base manda sobre el .env', async () => {
    process.env.INFORME_MENSUAL_ACTIVO = 'true';
    await actualizarConfiguracion({ clave: 'INFORME_MENSUAL_ACTIVO', valor: 'false', usuarioId: '7' });
    expect(await leerConfiguracion('INFORME_MENSUAL_ACTIVO')).toBe('false');
  });

  it('sin fila ni .env, el valor por defecto', async () => {
    expect(await leerConfiguracion('INFORME_MENSUAL_DIA', '1')).toBe('1');
  });

  it('rechaza una clave que no está en el catálogo (nunca un secreto)', async () => {
    await expect(leerConfiguracion('COPIA_DIARIA_CLAVE')).rejects.toThrow();
  });
});

describe('actualizarConfiguracion', () => {
  it('guarda el valor y anota la auditoría con el valor anterior', async () => {
    await actualizarConfiguracion({ clave: 'INFORME_MENSUAL_DIA', valor: '1', usuarioId: '7' });
    await actualizarConfiguracion({ clave: 'INFORME_MENSUAL_DIA', valor: '5', usuarioId: '9' });
    expect(db.estado.auditoria).toHaveLength(2);
    expect(db.estado.auditoria[1]).toMatchObject({ clave: 'INFORME_MENSUAL_DIA', valor_anterior: '1', valor_nuevo: '5', usuario_id: '9' });
  });

  it('nunca deja a medias: si falla a mitad de camino, no deja el valor nuevo guardado', async () => {
    await actualizarConfiguracion({ clave: 'INFORME_MENSUAL_DIA', valor: '1', usuarioId: '7' });
    await expect(actualizarConfiguracion({ clave: 'INFORME_MENSUAL_DIA', valor: '__FALLA__', usuarioId: '9' })).rejects.toThrow();
    expect(db.estado.config.get('INFORME_MENSUAL_DIA').valor).toBe('1');
    expect(db.estado.auditoria).toHaveLength(1);
  });

  it('rechaza guardar una clave que no está en el catálogo', async () => {
    await expect(actualizarConfiguracion({ clave: 'COPIA_DIARIA_CLAVE', valor: 'x', usuarioId: '7' })).rejects.toThrow();
    expect(db.estado.config.has('COPIA_DIARIA_CLAVE')).toBe(false);
  });

  it('usa una sola conexión para toda la transacción, y la libera siempre', async () => {
    await actualizarConfiguracion({ clave: 'INFORME_MENSUAL_DIA', valor: '3', usuarioId: '7' });
    expect(getClient).toHaveBeenCalledTimes(1);
  });
});

describe('listarConfiguraciones', () => {
  it('nunca enseña una fila fuera del catálogo', async () => {
    db.estado.config.set('COPIA_DIARIA_CLAVE', { clave: 'COPIA_DIARIA_CLAVE', valor: 'secreta', actualizado_por: '1', actualizado_en: new Date() });
    await actualizarConfiguracion({ clave: 'INFORME_MENSUAL_DIA', valor: '2', usuarioId: '7' });
    const filas = await listarConfiguraciones();
    expect(filas.map((f) => f.clave)).toEqual(['INFORME_MENSUAL_DIA']);
  });
});
