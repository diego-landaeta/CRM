import { z } from 'zod';

/**
 * CRM#1213: mover una matrícula y su venta a otro campus.
 * `abonar_facturas`: explícito, nunca automático — si hay facturas emitidas
 * en origen (puede haber más de una: una venta a plazos tiene una por cuota
 * cobrada), el que mueve elige cuáles abonar ahora, todas, o ninguna.
 * `producto_destino_id`: opcional — un curso del catálogo de destino (ver
 * `GET .../mover-campus/cursos-destino`) para que la venta deje de apuntar
 * al curso del catálogo de origen. Sin él, se queda igual (solo avisado).
 */
export const moverCampusSchema = z.object({
  campus_destino_id: z.number().int().positive(),
  motivo: z.string().trim().min(1, 'El motivo es obligatorio').max(500),
  abonar_facturas: z.array(z.number().int().positive()).optional().default([]),
  producto_destino_id: z.number().int().positive().optional().nullable().default(null),
}).strict();