import { list as listCredenciales } from './credentials.model.js';
import { logger } from '../../shared/utils/logger.js';

/** El servicio con el que se guarda (CRM#1211): la cuenta de Brevo del CRM. */
export const SERVICIO_CORREO_SISTEMA = 'brevo';

/**
 * LOS AJUSTES DEL CORREO DEL SISTEMA (CRM#1211): el remitente de los avisos
 * del CRM (`sendEmail`, brevo.service.js) y el buzón de facturación al que
 * contesta un tutor (`avisarTutor.js`). Antes los cuatro solo existían en el
 * `.env` del servidor; ahora manda lo guardado desde la pantalla y, si no hay
 * nada guardado, el `.env` de siempre.
 *
 * Viven en `metadata.ajustes` de la MISMA fila de la clave global de Brevo
 * (`service='brevo', project_id=null`) — igual que los ajustes de la IA
 * (`clave-ia.js`): no son un secreto, pero viajan junto al secreto al que
 * ajustan, así no hace falta ni tabla ni migración nueva. Se leen frescos en
 * cada llamada, sin caché.
 *
 * `aviso_tutor_from`/`aviso_tutor_from_nombre` pueden salir vacíos a
 * propósito: sin nada guardado ni en el `.env`, quien llama decide su propio
 * valor por defecto (el correo de la empresa que factura, o «Facturación»).
 */
export async function ajustesDeCorreoSistemaConDb({ listar, env = process.env } = {}) {
  let fila = null;
  try {
    // `listar || listCredenciales` adentro del try a propósito: bajo un mock
    // de pruebas que no incluye `list`, hasta LEER el valor por defecto puede
    // lanzar, y eso no puede tumbar el envío de un correo (CRM#1211).
    const leer = listar || listCredenciales;
    const filas = await leer({ projectId: null, service: SERVICIO_CORREO_SISTEMA });
    fila = filas[0] || null;
  } catch (err) {
    logger.warn({ err: err.message }, 'Ajustes del correo del sistema: no se pudo leer la fila guardada');
  }
  const a = fila?.metadata?.ajustes || {};

  return {
    from_email: a.from_email || env.BREVO_FROM_EMAIL || 'no-reply@crm-test.local',
    from_name: a.from_name || env.BREVO_FROM_NAME || 'CRM MultiProyecto',
    aviso_tutor_from: a.aviso_tutor_from || env.AVISO_TUTOR_FROM || '',
    aviso_tutor_from_nombre: a.aviso_tutor_from_nombre || env.AVISO_TUTOR_FROM_NAME || '',
  };
}