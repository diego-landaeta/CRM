import {
  obtenerConfiguracion,
  obtenerConfiguraciones,
  guardarConfiguracion,
} from './correos.configuracion.model.js';
import { clavesPermitidas } from './correos.catalogo.js';

/** Nunca se lee ni se guarda una clave que no esté en el catálogo. */
function exigirClavePermitida(clave) {
  if (!clavesPermitidas().has(clave)) {
    throw new Error(`«${clave}» no es una configuración de correos administrable`);
  }
}

/**
 * Lee una configuración:
 * primero desde la base de datos y después desde .env.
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
