import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Key, WarningCircle, Eye, EyeSlash, Plus,
  ClockCounterClockwise, MagnifyingGlass, EnvelopeSimple, CreditCard, PencilSimple, Trash,
  ChartBar, WhatsappLogo, Cloud, ShoppingBag, Robot, Lightning, Copy,
} from '@phosphor-icons/react';
import PageHeader from '@/shared/components/ui/PageHeader';
import EmptyState from '@/shared/components/ui/EmptyState';
import { toast } from '@/shared/hooks/useToast';
import usePermission from '@/shared/hooks/usePermission';
import { credencialesApi, type Credencial, type Hueco } from '../api/credenciales.api';
import DialogoClave from '../components/DialogoClave';
import RegistroClaves from '../components/RegistroClaves';
import { Pantalla } from '@/shared/components/ui/Seccion';
import { Button } from '@/shared/components/ui/button';
import Chip from '@/shared/components/ui/Chip';
import { Tabla, Th, Td, Fila } from '@/shared/components/ui/Tabla';
import { FranjaCifras, CifraFranja } from '@/shared/components/ui/FranjaCifras';

/**
 * Claves y variables, tarea #80.
 *
 * Antes, para saber qué clave de Brevo estaba puesta había que entrar por SSH a
 * tres máquinas y leer ficheros. Eso hizo que `/testeo` llevara sin clave desde
 * siempre sin que nadie lo supiera, y que dos claves de producción acabaran
 * escritas en un chat para poder consultarlas.
 *
 * Dos cosas que esta pantalla NO hace, y son a propósito:
 *
 *   · **No guarda ningún valor en memoria.** Lo que llega del listado son los
 *     cuatro últimos caracteres. Pulsar «Ver» pide el valor al servidor, se
 *     enseña, y al cerrarlo se olvida — no queda en el estado de React ni en
 *     ninguna caché.
 *   · **No enseña nada sin dejar rastro.** Cada «Ver» queda anotado en el
 *     servidor con quién y cuándo.
 */

const ICONO: Record<string, { Icon: typeof Key; color: string; que: string }> = {
  brevo:       { Icon: EnvelopeSimple, color: 'bg-primary/10 text-primary',                       que: 'Correo transaccional' },
  stripe:      { Icon: CreditCard,     color: 'bg-primary/10 text-primary', que: 'Cobros y suscripciones' },
  meta:        { Icon: ChartBar,       color: 'bg-info-soft text-info-soft-foreground',         que: 'Meta Ads' },
  google_ads:  { Icon: ChartBar,       color: 'bg-warning-soft text-warning-soft-foreground',     que: 'Google Ads' },
  gsc:         { Icon: MagnifyingGlass,color: 'bg-success-soft text-success-soft-foreground', que: 'Search Console' },
  google_analytics: { Icon: ChartBar,  color: 'bg-success-soft text-success-soft-foreground', que: 'Visitas de la web (GA4)' },
  woocommerce: { Icon: ShoppingBag,    color: 'bg-warning-soft text-warning-soft-foreground', que: 'Tienda y pedidos' },
  evolution:   { Icon: WhatsappLogo,   color: 'bg-success-soft text-success-soft-foreground',     que: 'Puente de WhatsApp' },
  r2:          { Icon: Cloud,          color: 'bg-info-soft text-info-soft-foreground',             que: 'Almacenamiento' },
  make:        { Icon: Lightning,      color: 'bg-info-soft text-info-soft-foreground',         que: 'Automatizaciones' },
  claude:      { Icon: Robot,          color: 'bg-primary/10 text-primary', que: 'Análisis con IA' },
  moodle:      { Icon: Key,            color: 'bg-info-soft text-info-soft-foreground',         que: 'Moodle del campus (MCP de Claude)' },
};
const deServicio = (s: string) => ICONO[s] || { Icon: Key, color: 'bg-muted text-muted-foreground', que: '' };

const NOMBRE: Record<string, string> = {
  brevo: 'Brevo', stripe: 'Stripe', meta: 'Meta Ads', google_ads: 'Google Ads',
  gsc: 'Search Console', google_analytics: 'Google Analytics', woocommerce: 'WooCommerce', evolution: 'Evolution',
  r2: 'Cloudflare R2', make: 'Make', claude: 'Claude', moodle: 'Moodle',
};

/** «hace 12 min», «hace 5 meses», «nunca». */
function hace(iso: string | null): string {
  if (!iso) return 'nunca';
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'ahora mismo';
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.floor(h / 24);
  if (d < 31) return `hace ${d} día${d > 1 ? 's' : ''}`;
  const m = Math.floor(d / 30);
  return `hace ${m} mes${m > 1 ? 'es' : ''}`;
}

/** Lleva sin usarse más de 90 días: candidata a estar de más. */
const olvidada = (iso: string | null) =>
  !!iso && (Date.now() - new Date(iso).getTime()) > 90 * 24 * 3600 * 1000;

export default function ClavesPage() {
  // Ver la lista lo trae también el admin (CRM#632); guardar, borrar y ver el
  // valor entero siguen siendo de soporte: no se ofrece lo que el servidor niega.
  const { can } = usePermission();
  const puedeGuardar = can('credentials.edit');
  const puedeRevelar = can('credentials.revelar');
  const [claves, setClaves] = useState<Credencial[]>([]);
  const [huecos, setHuecos] = useState<Hueco[]>([]);
  const [cargando, setCargando] = useState(true);
  const [entorno, setEntorno] = useState<'produccion' | 'pruebas' | 'todos'>('produccion');
  const [busca, setBusca] = useState('');
  // El valor revelado vive AQUI y solo aquí: una credencial a la vez, y se
  // borra al cerrarla. No entra en `claves` ni en ninguna caché.
  const [visible, setVisible] = useState<{ id: number; value: string } | null>(null);
  // `undefined` = cerrado; `null` = alta; una clave = cambio.
  const [editando, setEditando] = useState<Credencial | null | undefined>(undefined);
  const [verRegistro, setVerRegistro] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const [l, p] = await Promise.all([credencialesApi.listar(), credencialesApi.paridad()]);
      if (l.success) setClaves(l.data as Credencial[]);
      if (p.success) setHuecos(p.data as Hueco[]);
    } catch (e) {
      toast({ title: 'No se pudieron cargar las claves', description: (e as Error).message, variant: 'destructive' });
    } finally { setCargando(false); }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  async function ver(id: number) {
    if (visible?.id === id) { setVisible(null); return; }
    try {
      const r = await credencialesApi.revelar(id);
      if (!r.success) throw new Error((r as { error?: string }).error || 'no se pudo');
      setVisible({ id, value: (r.data as { value: string }).value });
    } catch (e) {
      toast({ title: 'No se pudo mostrar', description: (e as Error).message, variant: 'destructive' });
    }
  }

  async function borrar(c: Credencial) {
    // Sin vuelta atras y sobre una credencial que puede estar en uso: se
    // pregunta con el nombre delante, no con un «¿seguro?».
    const nombre = `${NOMBRE[c.service] || c.service}${c.project_nombre ? ` de ${c.project_nombre}` : ''} (${c.entorno})`;
    if (!window.confirm(`Se va a borrar la clave de ${nombre}.

Lo que la use dejara de funcionar en cuanto se despliegue. ¿Seguir?`)) return;
    try {
      const r = await credencialesApi.borrar(c.id);
      if (!r.success) throw new Error((r as { error?: string }).error || 'no se pudo');
      toast({ title: 'Clave borrada' });
      if (visible?.id === c.id) setVisible(null);
      cargar();
    } catch (e) {
      toast({ title: 'No se pudo borrar', description: (e as Error).message, variant: 'destructive' });
    }
  }

  const mostradas = useMemo(() => claves.filter((c) => {
    if (entorno !== 'todos' && c.entorno !== entorno) return false;
    if (!busca.trim()) return true;
    const t = busca.toLowerCase();
    return (NOMBRE[c.service] || c.service).toLowerCase().includes(t)
        || (c.project_nombre || '').toLowerCase().includes(t);
  }), [claves, entorno, busca]);

  const sinUsar = claves.filter((c) => olvidada(c.last_used_at)).length;

  // Rediseño #1441: de borde a borde, sin tarjetas; las cifras en una franja y la tabla con las medidas de todas.
  return (
    <Pantalla>
      <PageHeader
        title="Claves y variables"
        subtitle={puedeGuardar
          ? 'Qué hay puesto en cada proyecto y en cada entorno'
          : 'Qué hay puesto en tus campus y en cada entorno · guardar o ver una clave es de soporte'}
        actions={
          <>
            <Button variant="ghost" onClick={() => setVerRegistro(true)}>
              <ClockCounterClockwise size={14} weight="bold" aria-hidden="true" /> Registro
            </Button>
            {puedeGuardar && <Button onClick={() => setEditando(null)}>
              <Plus size={14} weight="bold" aria-hidden="true" /> Añadir clave
            </Button>}
          </>
        }
      />

      <FranjaCifras etiqueta="Las cifras de las claves">
        <CifraFranja titulo="Claves guardadas" cifra={claves.length} />
        <CifraFranja titulo="Huecos entre entornos"
          cifra={<span className={huecos.length > 0 ? 'text-destructive' : undefined}>{huecos.length}</span>} />
        <CifraFranja titulo="Sin usarse en 90 días" cifra={sinUsar} />
        <CifraFranja titulo="Proyectos cubiertos" cifra={new Set(claves.map((c) => c.project_id)).size} />
      </FranjaCifras>

      {/* El aviso que motivó el ticket: si esto hubiera existido, no se habría
          perdido la mañana buscando en el código por qué no salían los correos. */}
      {huecos.length > 0 && (
        <div className="flex gap-2.5 border-b border-border bg-warning-soft px-4 py-2.5 text-[13px] text-warning-soft-foreground lg:px-6">
          <WarningCircle size={16} weight="fill" className="mt-0.5 flex-shrink-0 text-warning" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-semibold">
              {huecos.length === 1 ? 'Falta una clave en un entorno' : `Faltan ${huecos.length} claves entre entornos`}
            </p>
            <p className="mt-0.5 leading-relaxed">
              {huecos.map((h, i) => (
                <span key={`${h.service}-${h.project_id}`}>
                  {i > 0 && ' · '}
                  <strong>{NOMBRE[h.service] || h.service}</strong>
                  {h.project_nombre ? ` en ${h.project_nombre}` : ''} falta en <strong>{h.falta_en}</strong>
                </span>
              ))}
              . Las tareas que las usan arrancan y no hacen nada, sin avisar.
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2.5 lg:px-6">
        {(['produccion', 'pruebas', 'todos'] as const).map((e) => (
          <Chip key={e} activo={entorno === e} aria-pressed={entorno === e} onClick={() => setEntorno(e)}>
            {e === 'produccion' ? 'Producción' : e === 'pruebas' ? 'Pruebas' : 'Los dos'}
          </Chip>
        ))}
        <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
          <MagnifyingGlass size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-tenue" aria-hidden="true" />
          <input
            type="search" value={busca} onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por servicio o proyecto…"
            className="h-8 w-full rounded-[7px] border border-border bg-card pl-8 pr-2.5 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          />
        </div>
      </div>

      <div className="border-b border-border bg-card">
        {cargando ? (
          <p className="p-8 text-center text-sm text-muted-foreground">Cargando…</p>
        ) : !mostradas.length ? (
          <EmptyState icon={Key} title="Ninguna clave guardada aquí"
            description="Las que están en el .env de cada servidor no salen todavía en este panel." />
        ) : (
          <Tabla>
            <thead>
              <tr>
                <Th>Servicio</Th>
                <Th>Proyecto</Th>
                <Th>Entorno</Th>
                <Th>Valor</Th>
                <Th>Quién y cuándo</Th>
                <Th>Último uso</Th>
                <Th><span className="sr-only">Acciones</span></Th>
              </tr>
            </thead>
            <tbody>
              {mostradas.map((c) => {
                const { Icon, color, que } = deServicio(c.service);
                const abierta = visible?.id === c.id;
                return (
                  <Fila key={c.id}>
                    <Td className="h-12">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-[7px] ${color}`}>
                          <Icon size={15} weight="regular" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-medium">{NOMBRE[c.service] || c.service}</p>
                          {que && <p className="truncate text-[12px] text-tenue">{que}</p>}
                        </div>
                      </div>
                    </Td>
                    <Td>{c.project_nombre || <span className="text-tenue">— global</span>}</Td>
                    <Td>
                      <span className={`inline-flex h-[22px] items-center gap-1.5 rounded-[6px] px-2 text-[12px] font-medium ${
                        c.entorno === 'produccion'
                          ? 'bg-primary/10 text-primary'
                          : 'bg-secondary text-secondary-foreground'}`}>
                        {c.entorno === 'produccion' ? 'Producción' : 'Pruebas'}
                      </span>
                    </Td>
                    <Td className="whitespace-normal">
                      <code className="break-all text-[13px] text-muted-foreground">
                        {abierta ? visible.value : `••••${c.cola || '····'}`}
                      </code>
                      {abierta && (
                        <button
                          onClick={() => { navigator.clipboard?.writeText(visible.value); toast({ title: 'Copiada al portapapeles' }); }}
                          aria-label="Copiar la clave"
                          className="ml-2 align-middle text-muted-foreground hover:text-foreground"
                        ><Copy size={14} weight="bold" /></button>
                      )}
                    </Td>
                    <Td>
                      <p className="text-[13px]">{c.puesta_por || '—'}</p>
                      <p className="text-[12px] text-tenue">{hace(c.updated_at)}</p>
                    </Td>
                    <Td className={`text-[12.5px] ${olvidada(c.last_used_at) ? 'font-medium text-warning' : 'text-muted-foreground'}`}>
                      {hace(c.last_used_at)}
                    </Td>
                    <Td>
                      <div className="flex justify-end gap-0.5">
                        {puedeRevelar && <Button
                          variant="ghost" size="sm"
                          onClick={() => ver(c.id)}
                          aria-label={abierta ? 'Ocultar la clave' : 'Ver la clave entera'}
                          className="text-primary hover:text-primary"
                        >
                          {abierta ? <EyeSlash size={14} weight="bold" /> : <Eye size={14} weight="bold" />}
                          {abierta ? 'Ocultar' : 'Ver'}
                        </Button>}
                        {puedeGuardar && <Button
                          variant="ghost" size="icon"
                          onClick={() => setEditando(c)}
                          aria-label={`Cambiar la clave de ${NOMBRE[c.service] || c.service}`}
                          className="h-7 w-7"
                        ><PencilSimple size={14} weight="bold" /></Button>}
                        {puedeGuardar && <Button
                          variant="ghost" size="icon"
                          onClick={() => borrar(c)}
                          aria-label={`Borrar la clave de ${NOMBRE[c.service] || c.service}`}
                          className="h-7 w-7 hover:bg-destructive-soft hover:text-destructive"
                        ><Trash size={14} weight="bold" /></Button>}
                      </div>
                    </Td>
                  </Fila>
                );
              })}
            </tbody>
          </Tabla>
        )}
      </div>

      <p className="px-4 py-2.5 text-[12.5px] leading-relaxed text-muted-foreground lg:px-6">
        El listado nunca trae el valor: solo los cuatro últimos caracteres. Pulsar <strong>Ver</strong> es
        otra llamada y <strong>queda registrada</strong> — quién lo miró y cuándo.
      </p>

      {editando !== undefined && (
        <DialogoClave
          clave={editando}
          onCerrar={() => setEditando(undefined)}
          onGuardada={cargar}
        />
      )}
      {verRegistro && <RegistroClaves onCerrar={() => setVerRegistro(false)} />}
    </Pantalla>
  );
}
