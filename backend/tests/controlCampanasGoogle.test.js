import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

/** Google Ads: lo que se le manda para pausar o activar, con Google SIMULADO. */
vi.mock('../src/modules/google-ads/google-ads.app.js', () => ({
  appDeGoogle: async () => ({ clientId: 'c', clientSecret: 's', developerToken: 'dev-de-mentira' }),
}));
const google = await import('../src/modules/campanas-control/plataforma.google.js');

const conexion = { cred: { customerId: '1234567890', loginCustomerId: '9998887776' }, token: 'token-de-mentira' };
const c = { campaign_id: '55555', customer_id: '1234567890', project_id: 1 };
let contesta;
beforeEach(() => {
  contesta = { ok: true, status: 200, body: { results: [{}] } };
  vi.stubGlobal('fetch', vi.fn(async () => {
    if (contesta.lanza) throw new Error('timeout');
    return { ok: contesta.ok, status: contesta.status, json: async () => contesta.body };
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe('control de campañas de Google Ads', () => {
  it('manda solo el estado, a esa campaña y por la cuenta de administrador', async () => {
    await google.poner(conexion, c, 'pausada');
    const [url, op] = fetch.mock.calls[0];
    expect(url).toMatch(/^https:\/\/googleads\.googleapis\.com\/v\d+\/customers\/1234567890\/campaigns:mutate$/);
    expect(JSON.parse(op.body)).toEqual({ operations: [{ updateMask: 'status', update: { resourceName: 'customers/1234567890/campaigns/55555', status: 'PAUSED' } }] });
    expect(op.headers).toMatchObject({ 'developer-token': 'dev-de-mentira', 'login-customer-id': '9998887776' });
  });
  it('lee el estado de la plataforma; borrada o sin fila, «otra»', async () => {
    contesta.body = { results: [{ campaign: { id: '55555', status: 'ENABLED' } }] };
    expect(await google.leer(conexion, c)).toBe('activa');
    contesta.body = { results: [{ campaign: { id: '55555', status: 'REMOVED' } }] };
    expect(await google.leer(conexion, c)).toBe('otra');
    contesta.body = {};
    expect(await google.leer(conexion, c)).toBe('otra');
  });
  it('sin permiso de escritura lo dice; sin respuesta, es una duda y no un «no»', async () => {
    contesta = { ok: false, status: 403, body: { error: { details: [{ errors: [{ errorCode: { authorizationError: 'USER_PERMISSION_DENIED' } }] }] } } };
    await expect(google.poner(conexion, c, 'activa')).rejects.toMatchObject({ code: 'GOOGLE_SIN_PERMISO' });
    contesta = { lanza: true };
    await expect(google.poner(conexion, c, 'activa')).rejects.toMatchObject({ statusCode: 504 });
  });
});
