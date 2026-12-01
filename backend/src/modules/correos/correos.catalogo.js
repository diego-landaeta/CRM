
/**
 * Catálogo de correos automáticos administrables desde el CRM.
 *
 * Las claves técnicas y los secretos nunca se exponen en este catálogo.
 */

export const CORREOS_CATALOGO = [
  {
    id: 'informe_mensual',
    nombre: 'Informe mensual',
    descripcion: 'Envía el informe mensual de actividad.',
    permiso: 'general',
    configuraciones: {
      activo: 'INFORME_MENSUAL_ACTIVO',
      destinatarios: 'INFORME_MENSUAL_PARA',
      destinatariosCedia: 'INFORME_MENSUAL_PARA_CEDIA',
      dia: 'INFORME_MENSUAL_DIA',
      hora: 'INFORME_MENSUAL_HORA',
      empresas: 'INFORME_MENSUAL_EMPRESAS',
    },
    campos: ['activo', 'destinatarios', 'destinatariosCedia', 'dia', 'hora', 'empresas'],
  },
  {
    id: 'facturas_colaborador',
    nombre: 'Facturas de colaboradores',
    descripcion: 'Controla los avisos automáticos de facturas.',
    permiso: 'general',
    configuraciones: {
      activo: 'FACTURAS_COLABORADOR_CORREOS_ACTIVOS',
      llegadasDesactivadas: 'FACTURAS_COLABORADOR_LLEGADAS_DISABLED',
      porPagarDesactivadas: 'FACTURAS_COLABORADOR_POR_PAGAR_DISABLED',
    },
    campos: ['activo', 'llegadasDesactivadas', 'porPagarDesactivadas'],
  },
  {
    id: 'copia_diaria',
    nombre: 'Copia de seguridad diaria',
    descripcion: 'Envía la copia de seguridad diaria a los destinatarios configurados.',
    permiso: 'superadmin',
    configuraciones: {
      activo: 'COPIA_DIARIA_ACTIVA',
      destinatarios: 'COPIA_DIARIA_PARA',
      hora: 'COPIA_DIARIA_HORA',
    },
    campos: ['activo', 'destinatarios', 'hora'],
  },
];

export function buscarCorreo(id) {
  return CORREOS_CATALOGO.find((correo) => correo.id === id) ?? null;
}
