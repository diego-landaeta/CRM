import * as meta from './plataforma.meta.js';
import * as google from './plataforma.google.js';

/**
 * Las plataformas que se pueden tocar desde el CRM. Cada una:
 *   nombre
 *   campana(projectId, campaignId)  la campaña guardada de ese campus, o null
 *   abrir(campana)                  la conexión de su cuenta (token)
 *   leer(conexion, campana)         'activa' | 'pausada' | 'otra', de la plataforma
 *   poner(conexion, campana, estado) la pone 'activa' o 'pausada'
 *   apuntar(campana, estado)        lo refleja en la tabla del CRM
 */
export const PLATAFORMAS = { meta, google };
