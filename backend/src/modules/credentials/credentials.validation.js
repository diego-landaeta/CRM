import { z } from 'zod';

/**
 * Los servicios que se pueden guardar.
 *
 * Esta lista tiene que ir a la par con el enum `api_service` de la base
 * (migracion 137). Son dos sitios y no hay forma de compartirlos: si aqui falta
 * uno, el endpoint contesta 400 aunque la base lo admita — que es lo que pasaba
 * con los cuatro de abajo.
 *
 * Los cuatro ultimos son los que la #80 pide traer del .env.
 */
const SERVICES = [
  'meta', 'google_ads', 'gsc', 'stripe', 'claude', 'brevo',
  'woocommerce', 'evolution', 'r2', 'make',
  // Migracion 220 (#335): el Moodle de cada campus, para el MCP. El valor es un
  // JSON {"url":"https://…","token":"…"}.
  'moodle',
  // Migracion 299 (CRM#737): el tablero ↔ GitHub. JSON {"webhook_secret":"…","token":"…"};
  // se pone desde Configurar tablero › GitHub.
  'github',
  // Migracion 323 (CRM#55): Google Analytics 4 de cada campus. El JSON de la
  // cuenta de servicio de Google con `property_id` añadido.
  'google_analytics',
];

/** Produccion o pruebas. Por defecto produccion, que es lo que habia hasta la #80. */
const ENTORNOS = ['produccion', 'pruebas'];

export const upsertCredentialSchema = z.object({
  project_id: z.number().int().positive().nullable().optional(),
  service: z.enum(SERVICES),
  value: z.string().min(4, 'Valor muy corto').max(10000),
  entorno: z.enum(ENTORNOS).optional().default('produccion'),
  metadata: z.record(z.string(), z.any()).optional().nullable(),
});

export const listCredentialsSchema = z.object({
  projectId: z.coerce.number().int().positive().optional(),
  service: z.enum(SERVICES).optional(),
  entorno: z.enum(ENTORNOS).optional(),
});

export const SERVICIOS = SERVICES;

/**
 * Los modelos de Claude que se pueden elegir desde la pantalla (CRM#1211).
 *
 * Lista cerrada a propósito: tiene que ir a la par con `PRECIOS` de
 * `gastoIA.service.js` (ahí está lo que cuesta cada uno). Guardar un modelo
 * que no se sabe cobrar dejaría el tope de gasto ciego para ese modelo.
 */
export const MODELOS_IA = [
  'claude-opus-5', 'claude-opus-4-8', 'claude-opus-4-7', 'claude-opus-4-6',
  'claude-sonnet-5', 'claude-sonnet-4-6', 'claude-sonnet-4-5',
  'claude-haiku-4-5', 'claude-fable-5',
];

/**
 * Los ajustes de la IA, guardados en `metadata.ajustes` de la clave global de
 * Claude (CRM#1211). No son un secreto: por eso no pasan por `value`, sino por
 * `PATCH /api/credentials/:service/ajustes`.
 */
export const ajustarIaSchema = z.object({
  tope_mensual_usd: z.number().min(0).max(10000),
  preguntas_por_minuto: z.number().int().min(1).max(60),
  analisis_semanal: z.boolean(),
  modelo: z.enum(MODELOS_IA),
  chat_max_mensajes_hora: z.number().int().min(1).max(200),
});
