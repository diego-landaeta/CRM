import { query } from '../../shared/config/db.js';
import { AppError } from '../../shared/utils/AppError.js';
import { appDeGoogle } from '../google-ads/google-ads.app.js';
import { buscar, codigoDeError, tokenDeAcceso } from '../google-ads/google-ads.client.js';
import { credencialDe } from '../google-ads/google-ads.service.js';

/** El estado de una campaña de Google Ads: lo único del CRM que escribe en Google Ads. */
export const nombre = 'Google Ads';
const API = 'https://googleads.googleapis.com';
const PLAZO_MS = 15_000;
const A_GOOGLE = { activa: 'ENABLED', pausada: 'PAUSED' };
const DE_GOOGLE = { ENABLED: 'activa', PAUSED: 'pausada' };

/** La del campus que la ve (`project_id_asignado` si se apuntó a otro); la clave, la de su cuenta. */
export async function campana(projectId, campaignId) {
  const { rows } = await query(
    `SELECT campaign_id, nombre, project_id, customer_id FROM google_ads_campanas
      WHERE COALESCE(project_id_asignado, project_id) = $1 AND campaign_id = $2`,
    [projectId, campaignId]
  );
  return rows[0] || null;
}

export async function abrir(c) {
  const cred = await credencialDe(c.project_id);
  if (cred.customerId !== c.customer_id) {
    throw new AppError('Esa campaña ya no es de la cuenta de este campus. Sincroniza y vuelve a mirar.', 409, 'CAMPANA_DE_OTRA_CUENTA');
  }
  return { cred, token: await tokenDeAcceso(cred) };
}

export async function leer({ cred, token }, c) {
  // `campaign_id` son solo dígitos (lo comprueba Zod y la tabla): no hay nada que escapar.
  const [fila] = await buscar(cred, `SELECT campaign.id, campaign.status FROM campaign WHERE campaign.id = ${Number.parseInt(c.campaign_id, 10)}`, { token });
  return DE_GOOGLE[fila?.campaign?.status] || 'otra';
}

const SIN_PERMISO = new Set(['USER_PERMISSION_DENIED', 'ACTION_NOT_PERMITTED', 'PERMISSION_DENIED']);

export async function poner({ cred, token }, c, estado) {
  const { developerToken } = await appDeGoogle();
  const headers = { Authorization: `Bearer ${token}`, 'developer-token': developerToken, 'Content-Type': 'application/json' };
  if (cred.loginCustomerId) headers['login-customer-id'] = cred.loginCustomerId;
  const resourceName = `customers/${cred.customerId}/campaigns/${c.campaign_id}`;
  let res;
  let body = {};
  try {
    res = await fetch(`${API}/${process.env.GOOGLE_ADS_API_VERSION || 'v22'}/customers/${cred.customerId}/campaigns:mutate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ operations: [{ updateMask: 'status', update: { resourceName, status: A_GOOGLE[estado] } }] }),
      signal: AbortSignal.timeout(PLAZO_MS),
    });
    body = await res.json().catch(() => ({}));
  } catch {
    throw new AppError('Google no ha contestado a tiempo.', 504, 'GOOGLE_SIN_RESPUESTA');
  }
  if (res.ok) return;
  if (SIN_PERMISO.has(codigoDeError(body))) {
    throw new AppError('La cuenta de Google conectada solo deja leer. En Google Ads, dale acceso «Estándar» y vuelve a conectarla.', 409, 'GOOGLE_SIN_PERMISO');
  }
  const detalle = body?.error?.details?.[0]?.errors?.[0]?.message || body?.error?.message || `HTTP ${res.status}`;
  throw new AppError(`Google no lo ha aceptado: ${detalle}`, 502, 'GOOGLE_ADS_API');
}

export async function apuntar(c, estado) {
  await query('UPDATE google_ads_campanas SET estado = $2 WHERE campaign_id = $1', [c.campaign_id, A_GOOGLE[estado]]);
}
