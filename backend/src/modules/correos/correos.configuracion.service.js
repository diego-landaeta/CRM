
import {
  obtenerConfiguracion,
  obtenerConfiguraciones,
  guardarConfiguracion,
} from './correos.configuracion.model.js';

/**
 * Lee una configuración:
 * primero desde la base de datos y después desde .env.
 */
export async function leerConfiguracion(clave, valorPorDefecto = '') {
  const guardada = await obtenerConfiguracion(clave);

  if (guardada) {
    return guardada.valor;
  }

  return process.env[clave] ?? valorPorDefecto;
}

/**
 * Devuelve las configuraciones administrables.
 */
export async function listarConfiguraciones() {
  return obtenerConfiguraciones();
}

/**
 * Guarda una configuración modificada desde el CRM.
 */
export async function actualizarConfiguracion({
  clave,
  valor,
  usuarioId,
}) {
  return guardarConfiguracion({
    clave,
    valor,
    usuarioId,
  });
}
