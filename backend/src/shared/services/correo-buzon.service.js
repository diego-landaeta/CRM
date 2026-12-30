import nodemailer from 'nodemailer';
import { logger } from '../utils/logger.js';
import { descifrarConexion } from './correo-entrante.service.js';
import { porDireccion } from '../../modules/correos/buzones.model.js';

/**
 * Salida por el buzon propio, hablando SMTP con Hostinger.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * POR QUE EXISTE, SI YA ESTA BREVO
 *
 * Angel: «que no llegue a promocion, cuidado».
 *
 * No era, como llegue a decir, que el dominio no estuviera autenticado: se
 * comprobo leyendo un correo nuestro en crudo y firma bien —`dkim=pass
 * header.d=cediaidsl.com`, `dmarc=pass`—. Lo que lo manda a Promociones son las
 * cabeceras que Brevo engancha a TODO lo que sale por ahi:
 *
 *     List-Unsubscribe: <https://...sendibt3.com/tr/un/li/...>
 *     List-Unsubscribe-Post: List-Unsubscribe=One-Click
 *     X-CSA-Complaints: csa-complaints@eco.de
 *     Feedback-ID: ...:Sendinblue
 *
 * Eso es la firma de una lista de correo, y Gmail la lee como tal. No se puede
 * quitar desde el mensaje: se intento pisar `List-Unsubscribe` por el parametro
 * `headers` de la API y Brevo la devolvio a poner igual. Es ajuste de cuenta.
 *
 * Y aunque se pudiera, seguiria siendo el tubo equivocado. Brevo esta para el
 * correo en masa. El aviso al tutor es un correo de una persona a otra, con su
 * factura, pidiendo respuesta — de los que van a la bandeja de siempre.
 *
 * Por aqui sale desde la direccion de verdad, con la firma del dominio, sin
 * enlaces reescritos y sin cabeceras de lista.
 *
 * NO SUSTITUYE A BREVO. Solo se usa para los correos que salen DESDE este
 * buzon; lo demas —avisos de lead, bienvenidas, lo que va en volumen— sigue por
 * donde iba. Y sin credenciales configuradas, esto no existe y todo se comporta
 * como antes.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * VARIOS BUZONES, CADA UNO CON SU PROPIO SMTP (CRM#1274)
 *
 * Hasta aqui habia UN buzon de salida, el del `.env`. Ahora cada fila de
 * `correo_buzones` puede tener su propia conexion SMTP (cifrada igual que la
 * de lectura, `cifrarConexion`/`descifrarConexion` de correo-entrante.service).
 * Al mandar un correo firmado por una direccion, se busca el buzon de esa
 * direccion en la base; si tiene SMTP propio, se usa ese; si no hay fila en la
 * base para esa direccion (el caso de siempre, de antes de la #1032), se sigue
 * con el `.env` como unico buzon posible — eso no cambia.
 *
 * Un buzon SIN SMTP propio (`smtp_cifrado` vacio) no manda nada por aqui,
 * aunque SI lea correos: igual que antes de esta tarea.
 */

/** El buzón del `.env`, o `null`. Se lee al llamar, no al importar (para las pruebas). */
function conexionDelEnv() {
  const usuario = process.env.SMTP_USER || process.env.IMAP_USER || '';
  const clave = process.env.SMTP_PASSWORD || process.env.IMAP_PASSWORD || '';
  if (!usuario || !clave) return null;
  return {
    buzonId: null,
    host: process.env.SMTP_HOST || 'smtp.hostinger.com',
    puerto: Number(process.env.SMTP_PORT || 465),
    usuario,
    clave,
  };
}

/**
 * La conexión de salida para ESTA dirección: la del buzón de la base si tiene
 * SMTP propio, o la del `.env` si esa dirección es la suya (compatibilidad,
 * igual que antes de la #1032/#1274). `null` si no hay por dónde mandar.
 */
async function conexionParaMandar(remitente, projectId = null) {
  const direccion = String(remitente || '').trim().toLowerCase();
  if (!direccion) return null;
  try {
    const fila = await porDireccion(direccion);
    if (fila?.smtp_cifrado) {
      // CRM#1575 (molinangel, 28/12): un buzón de un campus solo manda lo de ESE
      // campus; uno general (sin campus) manda cualquier cosa.
      const esDeOtroCampus = fila.project_id != null
        && (projectId == null || Number(fila.project_id) !== Number(projectId));
      if (!esDeOtroCampus) {
        const c = descifrarConexion({ cifrado: fila.smtp_cifrado, iv: fila.smtp_iv, auth_tag: fila.smtp_auth_tag });
        return { buzonId: fila.id, ...c };
      }
    }
  } catch (err) {
    // Un fallo mirando la base (o código desplegado antes que la migración) no
    // puede tumbar el correo: se sigue como si este buzón no mandara nada.
    logger.warn({ err: err.message, remitente: direccion }, 'Buzon: no se pudo mirar el SMTP propio, se sigue por Brevo');
  }
  const env = conexionDelEnv();
  if (env && env.usuario.toLowerCase() === direccion) return env;
  return null;
}

/** ¿Hay por dónde mandar ESTE correo? */
export async function haySalidaPropia(remitente, projectId = null) {
  return Boolean(await conexionParaMandar(remitente, projectId));
}

/** ¿Sale ESTE correo por el buzón? Lo mismo que `haySalidaPropia`, con el nombre que ya usa `brevo.service.js`. */
export async function saleDelBuzon(remitente, projectId = null) {
  return haySalidaPropia(remitente, projectId);
}

// Un transporte por buzón (o por el `.env`, con la clave `'env'`), reutilizado:
// abrir un TLS nuevo por correo funciona, pero con varios avisos seguidos son
// varios saludos completos al servidor para nada, y Hostinger cuenta conexiones.
const transportes = new Map();

function elTransporte(conexion) {
  const clave = conexion.buzonId ?? 'env';
  if (!transportes.has(clave)) {
    const secure = Number(conexion.puerto) === 465;
    transportes.set(clave, nodemailer.createTransport({
      host: conexion.host,
      port: conexion.puerto,
      secure,
      // CRM#1575 (molinangel, 28/12): en 587 (STARTTLS) exige que la mejora a
      // TLS funcione antes de mandar el AUTH; si no, la contraseña viajaría en
      // claro en vez de fallar la conexión.
      requireTLS: !secure,
      auth: { user: conexion.usuario, pass: conexion.clave },
      pool: true,
      maxConnections: 2,
    }));
  }
  return transportes.get(clave);
}

/**
 * Se olvida el transporte de un buzón (CRM#1274): la próxima vez que mande, se
 * abre uno con la conexión que haya ahora. Hay que llamarlo al cambiar o
 * quitar el SMTP de un buzón (`buzones.controller.js`) — si no, seguiría
 * mandando con la contraseña vieja hasta reiniciar el servidor.
 */
export function olvidarTransporte(buzonId) {
  transportes.delete(buzonId ?? 'env');
}

/** Los adjuntos vienen en el formato de Brevo; aqui se dicen de la otra forma. */
function comoAdjuntos(attachment) {
  if (!Array.isArray(attachment) || attachment.length === 0) return undefined;
  return attachment
    .filter((a) => a && a.content)
    .map((a) => ({ filename: a.name, content: a.content, encoding: 'base64' }));
}

/**
 * Manda el correo. Devuelve `{ sent, messageId }` o `{ sent:false, reason }`.
 *
 * NO lanza: quien llama tiene a Brevo detras y un fallo aqui debe poder caer
 * hacia alla, no tumbar el aviso.
 */
export async function mandarDesdeBuzon({
  remitente, to, subject, htmlContent, textContent, fromName, replyTo, attachment, projectId = null,
} = {}) {
  const conexion = await conexionParaMandar(remitente, projectId);
  if (!conexion) return { sent: false, reason: 'SIN_BUZON' };

  const destinos = Array.isArray(to)
    ? to.map((d) => (d?.name ? `"${d.name}" <${d.email}>` : (d?.email || d))).filter(Boolean).join(', ')
    : (to?.email || to || '');

  try {
    const r = await elTransporte(conexion).sendMail({
      // El remitente que ve quien recibe es SIEMPRE la dirección del buzón, no el
      // login SMTP (`conexion.usuario`): con algunos proveedores son distintos.
      from: fromName ? { name: fromName, address: remitente } : remitente,
      to: destinos,
      subject,
      html: htmlContent,
      // El texto plano no es decoracion: un correo que solo trae HTML puntua
      // peor en todos los filtros, y es lo que ve quien lee sin formato.
      text: textContent || undefined,
      replyTo: typeof replyTo === 'string' ? replyTo : replyTo?.email,
      attachments: comoAdjuntos(attachment),
    });
    return { sent: true, messageId: r.messageId };
  } catch (err) {
    logger.error({ err: err.message, host: conexion.host, to: destinos, subject }, 'Buzon: no se pudo mandar');
    return { sent: false, reason: 'SMTP_ERROR', details: err.message };
  }
}