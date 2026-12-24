
/**
 * Catálogo de correos automáticos administrables desde el CRM (#1203).
 *
 * Las claves técnicas y los secretos nunca se exponen en este catálogo.
 * `etiquetaEnvio` es la misma etiqueta que ese correo ya manda a Brevo
 * (`tags`): sirve para buscar su último envío en `email_envios`, sin tabla
 * nueva.
 *
 * `copia_diaria` NO está aquí: Diego decidió que la base no sale por correo
 * configurable desde esta pantalla (bloqueada, 03/12/2026). Si algún día se
 * revisa esa decisión, es CRM#745 / CRM-ISEIE#440, no esta tarea.
 */

export const CORREOS_CATALOGO = [
  {
    id: 'informe_mensual',
    nombre: 'Informe mensual',
    descripcion: 'El informe mensual de actividad a la gestoría.',
    configuraciones: {
      activo: 'INFORME_MENSUAL_ACTIVO',
      destinatarios: 'INFORME_MENSUAL_PARA',
      destinatariosCedia: 'INFORME_MENSUAL_PARA_CEDIA',
      empresas: 'INFORME_MENSUAL_EMPRESAS',
      dia: 'INFORME_MENSUAL_DIA',
      hora: 'INFORME_MENSUAL_HORA',
    },
    campos: ['activo', 'destinatarios', 'destinatariosCedia', 'empresas', 'dia', 'hora'],
    etiquetaEnvio: 'informe-mensual',
  },
  {
    id: 'facturas_colaborador',
    nombre: 'Facturas de colaboradores',
    descripcion: 'Avisos automáticos de facturas de colaboradores: enlace del mes, recordatorios y acuses de pago.',
    configuraciones: {
      activo: 'FACTURAS_COLABORADOR_CORREOS_ACTIVOS',
    },
    campos: ['activo'],
    etiquetaEnvio: 'facturas-colaborador',
  },
];

export function buscarCorreo(id) {
  return CORREOS_CATALOGO.find((correo) => correo.id === id) ?? null;
}

/**
 * Las claves de .env que de verdad se pueden leer/guardar desde aquí. Nunca
 * incluye secretos técnicos (como COPIA_DIARIA_CLAVE): si no está en el
 * catálogo, no se puede tocar por este camino.
 */
export function clavesPermitidas() {
  return new Set(CORREOS_CATALOGO.flatMap((correo) => Object.values(correo.configuraciones)));
}

