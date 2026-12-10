import {
  Users, Folder, Key, Envelope, ShieldCheck, PlugsConnected, Globe, ListChecks,
  ChatCircleText, Lightning, Tree, Receipt, EnvelopeOpen, CalendarBlank, Clock,
  UserCircle, type Icon,
} from '@phosphor-icons/react';
export interface SettingsTab {
  id: string;
  label: string;
  icon: Icon;
  to?: string;
  /** El bloque del submenú en el que sale. */
  grupo: string;
}

// El submenú, por bloques: lo del día a día, el equipo, el sistema y lo propio.
// Las entradas con `to` llevan a su pantalla; las demás se abren aquí al lado.
export const TABS: SettingsTab[] = [
  { id: 'projects',     label: 'Proyectos',           icon: Folder,         grupo: 'Trabajo' },
  { id: 'fields',       label: 'Campos personalizados',icon: ListChecks,    to: '/configuracion/campos', grupo: 'Trabajo' },
  { id: 'cat-tree',     label: 'Árbol de categorías', icon: Tree,           to: '/productos/categorias', grupo: 'Trabajo' },
  { id: 'channels',     label: 'Canales',             icon: ChatCircleText, to: '/configuracion/canales', grupo: 'Trabajo' },
  { id: 'proceso',      label: 'Proceso comercial',   icon: ListChecks,     to: '/prospectos/proceso', grupo: 'Trabajo' },
  { id: 'forms',        label: 'Formularios',         icon: Globe,          grupo: 'Trabajo' },
  { id: 'shortcuts',    label: 'Atajos rápidos',      icon: Lightning,      to: '/configuracion/atajos', grupo: 'Trabajo' },
  { id: 'users',        label: 'Usuarios',            icon: Users,          grupo: 'Equipo' },
  { id: 'availability', label: 'Disponibilidad',      icon: CalendarBlank,  grupo: 'Equipo' },
  { id: 'roles',        label: 'Roles y Permisos',    icon: ShieldCheck,    to: '/configuracion/roles', grupo: 'Equipo' },
  { id: 'apis',         label: 'APIs globales',       icon: Key,            grupo: 'Sistema' },
  { id: 'claves',       label: 'Claves y variables',  icon: Key,            to: '/configuracion/claves', grupo: 'Sistema' },
  { id: 'webhooks',     label: 'Webhooks',            icon: PlugsConnected, to: '/conexion/webhooks', grupo: 'Sistema' },
  { id: 'sequences',    label: 'Email seguimiento',   icon: Envelope,       to: '/secuencias-email', grupo: 'Sistema' },
  { id: 'templates',    label: 'Plantillas email',    icon: EnvelopeOpen,   to: '/configuracion/plantillas-email', grupo: 'Sistema' },
  { id: 'documents',    label: 'Numeración docs',     icon: Receipt,        to: '/configuracion/documentos', grupo: 'Sistema' },
  { id: 'scheduled',    label: 'Tareas programadas',  icon: Clock,          to: '/configuracion/tareas-programadas', grupo: 'Sistema' },
  { id: 'security',     label: 'Seguridad',           icon: ShieldCheck,    grupo: 'Sistema' },
  { id: 'account',      label: 'Mi cuenta y preferencias', icon: UserCircle, to: '/perfil', grupo: 'Personal' },
];

export const ROLE_STYLES: Record<string, string> = {
  superadmin: 'bg-primary/10 text-primary',
  soporte: 'bg-success-soft text-success-soft-foreground',
  admin: 'bg-info-soft text-info-soft-foreground',
  gestor: 'bg-muted text-muted-foreground',
};

// Estas tres vivian aqui copiadas. Ahora hay una sola copia en shared/lib/ui;
// se re-exportan para no romper a quien ya las importaba desde aqui.
export { AVATAR_COLORS, avatarColorFor, getInitials, inputClass } from '@/shared/lib/ui';

export const SERVICES_CATALOG = [
  { service: 'brevo', name: 'Brevo (Email transaccional)', description: 'API Key para envio de emails desde cada proyecto (remitente configurable)', placeholder: 'xkeysib-...', global: false },
  // 'meta' ya no va aquí (CRM#1209): se configura en Meta Ads › Configuración.
  { service: 'google_ads', name: 'Google Ads API', description: 'Developer Token + OAuth2', placeholder: 'developer-token', global: false },
  { service: 'gsc', name: 'Google Search Console', description: 'OAuth2 + property URL', placeholder: 'refresh_token', global: false },
  { service: 'stripe', name: 'Stripe (Restricted Key)', description: 'Solo lectura - suscripciones', placeholder: 'rk_live_...', global: false },
  { service: 'claude', name: 'Claude AI (Anthropic)', description: 'Para reportes y chat IA', placeholder: 'sk-ant-...', global: true },
];
