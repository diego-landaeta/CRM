import client from '@/shared/api/client';

/**
 * Configuración → «Correos automáticos» (#1203): informe mensual a la
 * gestoría y facturas de colaboradores — encendido, destinatarios, día y
 * hora desde la pantalla. Mismo patrón que «Avisos del sistema» (CRM#1275):
 * la pantalla manda, el `.env` queda de reserva.
 */

export type CorreoOrigen = 'pantalla' | 'servidor' | 'defecto';

export interface CorreoCampoEstado {
  valor: string;
  origen: CorreoOrigen;
  servidor: string | null;
  cambiadoEn?: string | null;
}

export interface CorreoUltimoEnvio { estado: string; en: string }

export interface CorreoAutomatico {
  id: string;
  nombre: string;
  descripcion: string;
  campos: Record<string, CorreoCampoEstado>;
  ultimoEnvio: CorreoUltimoEnvio | null;
  cambiados?: string[];
}

export const correosAutomaticosApi = {
  listar: () => client.get('/correos-automaticos'),
  uno: (correoId: string) => client.get(`/correos-automaticos/${correoId}`),
  guardar: (correoId: string, cambios: Record<string, string | boolean | number | null>) =>
    client.put(`/correos-automaticos/${correoId}`, { cambios }),
  probar: (correoId: string) => client.post(`/correos-automaticos/${correoId}/probar`),
};
