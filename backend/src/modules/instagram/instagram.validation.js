import { z } from 'zod';

const id = z.coerce.number().int().positive();
const texto = z.string().trim().min(1, 'Falta el texto').max(900, 'Como mucho, 900 caracteres');
const opcional = z.string().trim().max(900, 'Como mucho, 900 caracteres').nullish().transform((v) => v || null);

export const conectarSchema = z.object({ project_id: id, access_token: z.string().trim().min(20, 'Ese token no parece completo').max(1000) });
export const activarSchema = z.object({ active: z.boolean() });
export const textosSchema = z.object({ welcome_message: opcional, handoff_message: opcional, welcome_enabled: z.boolean().default(false) });
export const reglaSchema = z.object({
  id: id.optional(),
  keyword: z.string().trim().min(1, 'Falta la palabra clave').max(60),
  applies_to: z.enum(['comment', 'dm', 'both']).default('both'),
  private_message: texto,
  public_reply: opcional,
  active: z.boolean().default(true),
});
export const probarSchema = z.object({
  texto: z.string().trim().min(1).max(1000),
  paso: z.enum(['nuevo', 'preguntado', 'entregado']).default('nuevo'),
  donde: z.enum(['comment', 'dm']).default('dm'),
  palabra: z.string().max(60).nullish(),
});

export const avisosSchema = z.object({ cambiar: z.boolean().optional() });
