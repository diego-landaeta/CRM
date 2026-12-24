import { AppError } from '../../shared/utils/AppError.js';
import { query } from '../../shared/config/db.js';
import { sendEmail } from '../../shared/services/brevo.service.js';
import * as P from '../../shared/services/email-plantilla.service.js';
import {
  obtenerConfiguracion,
  obtenerConfiguraciones,
  guardarConfiguracion,
  borrarConfiguracion,
} from './correos.configuracion.model.js';
import { CORREOS_CATALOGO, buscarCorreo, clavesPermitidas } from './correos.catalogo.js';

/**
 * Correos automáticos de administración, desde la pantalla (#1203): informe
 * mensual y facturas de colaboradores. Mismo patrón que «Avisos del sistema»
 * (CRM#1275): la pantalla manda, el `.env` queda de reserva, y se dice de
 * dónde sale cada valor.
 */

/** Nunca se lee ni se guarda una clave que no esté en el catálogo. */
function exigirClavePermitida(clave) {
  if (!clavesPermitidas().has(clave)) {
    throw new AppError(`«${clave}» no es una configuración de correos administrable`, 400, 'CLAVE_DESCONOCIDA');
  }
}

/**
 * Lee una configuración: primero desde la base de datos y después desde
 * `.env`.
 */
export async function leerConfiguracion(clave, valorPorDefecto = '') {
  exigirClavePermitida(clave);
  const guardada = await obtenerConfiguracion(clave);

  if (guardada) {
    return guardada.valor;
  }

  return process.env[clave] ?? valorPorDefecto;
}

/**
 * Devuelve las configuraciones administrables.
 *
 * Nunca una fila fuera del catálogo: si algo quedó guardado con una clave
 * que ya no está ahí (o nunca debió estarlo, como un secreto técnico), no
 * sale por aquí.
 */
export async function listarConfiguraciones() {
  const permitidas = clavesPermitidas();
  const filas = await obtenerConfiguraciones();
  return filas.filter((fila) => permitidas.has(fila.clave));
}

/**
 * El entorno «efectivo» de un correo: `process.env` con lo guardado en
 * pantalla por encima, solo para las claves de ese prefijo. Lo usan los
 * trabajos reales (informe mensual, facturas de colaborador) para que lo
 * guardado en la pantalla mande de verdad.
 */
export async function envEfectivo(prefijo) {
  const guardadas = await listarConfiguraciones();
  const propias = Object.fromEntries(
    guardadas.filter((f) => f.clave.startsWith(prefijo)).map((f) => [f.clave, f.valor]),
  );
  return { ...process.env, ...propias };
}

/**
 * Guarda una configuración modificada desde el CRM.
 */
export async function actualizarConfiguracion({
  clave,
  valor,
  usuarioId,
}) {
  exigirClavePermitida(clave);
  return guardarConfiguracion({
    clave,
    valor,
    usuarioId,
  });
}

/** Quita una configuración de la pantalla: vuelve a mandar el `.env`. */
export async function quitarConfiguracion(clave, usuarioId) {
  exigirClavePermitida(clave);
  return borrarConfiguracion(clave, usuarioId);
}

// ── Validación por tipo de campo ─────────────────────────────────────────

const CORREO_RE = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;

function validarListaDeCorreos(campo, texto) {
  const lista = String(texto ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const malo = lista.find((c) => !CORREO_RE.test(c));
  if (malo) throw new AppError(`«${malo}» no es un correo (${campo}).`, 400, 'VALIDATION_ERROR');
  if (lista.length > 20) throw new AppError(`${campo}: como mucho 20 direcciones.`, 400, 'VALIDATION_ERROR');
  return lista.join(', ');
}

/** Lo que manda la pantalla → el texto a guardar. Lanza un 400 en castellano si no vale. */
function validarCampo(campo, valor) {
  if (campo === 'activo') {
    if (valor !== true && valor !== false && valor !== 'true' && valor !== 'false') {
      throw new AppError('«Encendido» tiene que ser sí o no.', 400, 'VALIDATION_ERROR');
    }
    return valor === true || valor === 'true' ? 'true' : 'false';
  }
  if (campo === 'destinatarios' || campo === 'destinatariosCedia') {
    return validarListaDeCorreos(campo, valor);
  }
  if (campo === 'empresas') {
    const lista = String(valor ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    const malo = lista.find((e) => !/^[\w-]+$/.test(e));
    if (malo) throw new AppError(`«${malo}» no es una empresa válida (serie o id).`, 400, 'VALIDATION_ERROR');
    return lista.join(', ');
  }
  if (campo === 'dia') {
    const n = Number.parseInt(valor, 10);
    if (!Number.isInteger(n) || n < 1 || n > 28) {
      throw new AppError('El día tiene que ser un número entre 1 y 28.', 400, 'VALIDATION_ERROR');
    }
    return String(n);
  }
  if (campo === 'hora') {
    if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(String(valor ?? '').trim())) {
      throw new AppError('La hora tiene que ser HH:MM, por ejemplo 09:00.', 400, 'VALIDATION_ERROR');
    }
    return String(valor).trim();
  }
  throw new AppError(`«${campo}»: campo desconocido.`, 400, 'VALIDATION_ERROR');
}

// ── Lectura para la pantalla ─────────────────────────────────────────────

/** El último envío de un correo (de `email_envios`, por su etiqueta). Sin registro, null. */
async function ultimoEnvio(etiqueta) {
  try {
    const { rows } = await query(
      `SELECT estado, created_at FROM email_envios
        WHERE $1 = ANY(etiquetas)
        ORDER BY created_at DESC LIMIT 1`,
      [etiqueta],
    );
    return rows[0] ? { estado: rows[0].estado, en: rows[0].created_at } : null;
  } catch {
    return null;
  }
}

/** Un correo del catálogo, con cada campo y de dónde sale, más su último envío. */
async function estadoDeCorreo(correo) {
  const filas = await obtenerConfiguraciones();
  const porClave = new Map(filas.map((f) => [f.clave, f]));
  const campos = {};
  for (const campo of correo.campos) {
    const clave = correo.configuraciones[campo];
    const fila = porClave.get(clave);
    const enServidor = process.env[clave];
    if (fila) {
      campos[campo] = {
        valor: fila.valor, origen: 'pantalla', servidor: enServidor ?? null,
        cambiadoEn: fila.actualizado_en,
      };
    } else if (enServidor !== undefined && enServidor !== '') {
      campos[campo] = { valor: enServidor, origen: 'servidor', servidor: enServidor };
    } else {
      campos[campo] = { valor: campo === 'activo' ? 'false' : '', origen: 'defecto', servidor: null };
    }
  }
  return {
    id: correo.id, nombre: correo.nombre, descripcion: correo.descripcion,
    campos, ultimoEnvio: await ultimoEnvio(correo.etiquetaEnvio),
  };
}

/** Los correos administrables, cada uno con su estado. */
export async function leerTodo() {
  return Promise.all(CORREOS_CATALOGO.map(estadoDeCorreo));
}

/** Un correo del catálogo, con su estado. 404 si no existe. */
export async function leerUno(correoId) {
  const correo = buscarCorreo(correoId);
  if (!correo) throw new AppError(`«${correoId}» no es un correo administrable.`, 404, 'CORREO_DESCONOCIDO');
  return estadoDeCorreo(correo);
}

/**
 * Guarda los cambios de un correo: `{ campo: valor | null }`. `null` lo
 * quita de la pantalla (vuelve a mandar el `.env`). Solo campos de ESE
 * correo — pedir uno de otro correo es un 400, no un 404 silencioso.
 */
export async function guardarCorreo(correoId, cambios, usuarioId) {
  const correo = buscarCorreo(correoId);
  if (!correo) throw new AppError(`«${correoId}» no es un correo administrable.`, 404, 'CORREO_DESCONOCIDO');
  const entradas = Object.entries(cambios || {});
  if (!entradas.length) throw new AppError('No hay nada que guardar.', 400, 'VALIDATION_ERROR');
  const cambiados = [];
  for (const [campo, valor] of entradas) {
    if (!correo.campos.includes(campo)) {
      throw new AppError(`«${campo}» no es un campo de «${correo.nombre}».`, 400, 'VALIDATION_ERROR');
    }
    const clave = correo.configuraciones[campo];
    if (valor === null) {
      await quitarConfiguracion(clave, usuarioId);
    } else {
      const texto = validarCampo(campo, valor);
      await actualizarConfiguracion({ clave, valor: texto, usuarioId });
    }
    cambiados.push(campo);
  }
  return { ...(await estadoDeCorreo(correo)), cambiados };
}

/**
 * «Mandar una prueba a mi correo»: un correo corto, real (pasa por Brevo),
 * solo a quien lo pide — nunca a los destinatarios configurados. No depende
 * del interruptor de encendido: es justo para comprobarlo sin esperar a la
 * hora programada.
 */
export async function enviarPrueba(correoId, destinatario, nombreDeQuienPide) {
  const correo = buscarCorreo(correoId);
  if (!correo) throw new AppError(`«${correoId}» no es un correo administrable.`, 404, 'CORREO_DESCONOCIDO');
  const cuerpo = P.correo({
    titulo: `Prueba — ${correo.nombre}`,
    resumen: `Esto es una prueba de «${correo.nombre}», pedida por ${nombreDeQuienPide} desde Configuración › Correos automáticos.`,
    bloques: [
      P.parrafo(P.esc(correo.descripcion)),
      P.nota('Esta prueba no cuenta como el envío real ni cambia nada de lo configurado.'),
    ],
  });
  const r = await sendEmail({
    to: destinatario,
    subject: `Prueba — ${correo.nombre}`,
    ...cuerpo,
    // Etiqueta distinta a `correo.etiquetaEnvio`: una prueba manual no debe
    // aparecer como el «último envío» del correo automático real.
    tags: [`${correo.etiquetaEnvio}-prueba`, 'prueba'],
  });
  return { enviado: Boolean(r?.sent ?? true) };
}

