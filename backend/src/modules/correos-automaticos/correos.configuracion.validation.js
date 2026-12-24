import { z } from 'zod';

// Correos automáticos de administración, desde la pantalla (#1203): { campo: valor | null }.
// Cada valor lo comprueba correos.configuracion.service.js (validarCampo), que
// sabe de qué tipo es cada campo y a qué correo pertenece.
export const guardarCorreoSchema = z.object({
  cambios: z.record(
    z.enum(['activo', 'destinatarios', 'destinatariosCedia', 'empresas', 'dia', 'hora']),
    z.union([z.string().max(500), z.boolean(), z.number(), z.null()]),
  ),
});

