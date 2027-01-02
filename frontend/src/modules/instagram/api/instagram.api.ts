import client from '@/shared/api/client';

export type Donde = 'comment' | 'dm' | 'both';
export type Paso = 'nuevo' | 'preguntado' | 'entregado';

export interface Regla {
  id?: number;
  keyword: string;
  applies_to: Donde;
  private_message: string;
  public_reply: string | null;
  active: boolean;
}
export interface CuentaInstagram {
  id: number;
  ig_user_id: string;
  username: string | null;
  active: boolean;
  token_expires_at: string | null;
  token_error: string | null;
  webhook_error: string | null;
  welcome_message: string | null;
  welcome_enabled: boolean | null;
  handoff_message: string | null;
  reglas: Regla[];
}
export interface EstadoInstagram {
  textos_de_serie: { welcome_message: string; handoff_message: string };
  cuentas: CuentaInstagram[];
}
export interface Prueba { respuesta: string | null; publica?: string | null; paso: Paso; entregar: boolean; avisar?: boolean; palabra?: string | null }
export interface Conversacion {
  id: number; username: string | null; nombre: string | null; step: Paso; lead_id: number | null;
  last_incoming_at: string | null; ultimo: string | null; ultimo_de: 'user' | 'assistant' | 'human' | null; ultimo_error: string | null;
  paused_until: string | null; lead_error: string | null;
}

const base = '/instagram/accounts';
export const instagramApi = {
  listar: (projectId: number) => client.get<EstadoInstagram>(base, { params: { projectId } }),
  conectar: (projectId: number, token: string) => client.post(base, { project_id: projectId, access_token: token }),
  encender: (id: number, active: boolean) => client.patch(`${base}/${id}/active`, { active }),
  guardarTextos: (id: number, t: { welcome_message: string; handoff_message: string; welcome_enabled: boolean }) => client.put(`${base}/${id}/texts`, t),
  guardarRegla: (id: number, r: Regla) => client.put<{ cuenta_apagada: boolean }>(`${base}/${id}/rules`, r),
  borrarRegla: (id: number, reglaId: number) => client.delete<{ cuenta_apagada: boolean }>(`${base}/${id}/rules/${reglaId}`),
  probar: (id: number, d: { texto: string; paso: Paso; donde: 'comment' | 'dm'; palabra?: string | null }) => client.post<Prueba>(`${base}/${id}/try`, d),
  conversaciones: (id: number) => client.get<Conversacion[]>(`${base}/${id}/conversations`),
};
