import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useProjectContext } from '@/contexts/ProjectContext';
import usePermission from '@/shared/hooks/usePermission';
import { ambitoComoObjeto } from '@/shared/lib/ambitoInforme';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/components/ui/button';
import { Badge } from '@/shared/components/ui/badge';
import Pestanas from '@/shared/components/ui/Pestanas';
import { getActividad } from '@/modules/reports/api/actividadComercial.api';
import { traerCola, type PasoEnCola } from '@/modules/proceso/api/agenda.api';
import { iconoDeCanal } from '@/modules/proceso/lib/canales';

/**
 * LA COLA DE HOY (rediseño #1441). Lo primero que ve una gestora: las personas a
 * las que le toca hablar hoy (y las atrasadas), una por fila, con el botón de lo
 * que hay que hacer.
 *
 * No cuenta nada aquí: es la misma lista que la cola del día (`/proceso/cola`, sin
 * tramo = atrasado y hoy) y la recorta el servidor. «Hechas» es `personas` de la
 * actividad de hoy, la misma cifra que «El equipo hoy».
 *
 * El botón abre la ficha de la persona (donde se llama, se escribe y se apunta el
 * contacto). Marcar hecho o posponer desde aquí no existe: el paso se cierra solo
 * con el contacto apuntado, como en la cola del día.
 */

type Filtro = 'todo' | 'llamadas' | 'mensajes';

/** Lo que se ve; el resto, en la cola entera. */
const MAX_FILAS = 8;

function hoyISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function iniciales(nombre: string | null) {
  return (nombre || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('');
}

/** Por dónde se empieza: el primer canal del paso (el orden lo decide el proceso). */
function canalDe(f: PasoEnCola) {
  return f.canales?.[0] || null;
}

function esLlamada(f: PasoEnCola) {
  return canalDe(f) === 'llamada';
}

const NOMBRE_TIPO: Record<string, string> = { llamada: 'Llamada', whatsapp: 'Mensaje', wasapi: 'Mensaje', email: 'Correo' };
const BOTON: Record<string, string> = { llamada: 'Llamar', whatsapp: 'Escribir', wasapi: 'Escribir', email: 'Escribir' };

function cuando(f: PasoEnCola) {
  const d = Number(f.dias_de_retraso || 0);
  if (d <= 0) return 'Hoy';
  return d === 1 ? 'Ayer' : `Hace ${d} d`;
}

function detalle(f: PasoEnCola) {
  return [f.paso_nombre, f.producto].filter(Boolean).join(' · ') || 'Le toca hoy';
}

export interface ResumenDeLaCola { pendientes: number; hechas: number | null }

export default function ColaDeHoy({ projectId = null, projectIds = null, onAbrir, onResumen }: {
  projectId?: number | null;
  projectIds?: string | null;
  /** Abre la ficha de esa persona. */
  onAbrir: (leadId: number) => void;
  /** Para la cabecera: «9 de 20» en el móvil. */
  onResumen?: (r: ResumenDeLaCola) => void;
}) {
  const { activeProject, activeIssuerId } = useProjectContext();
  const { can } = usePermission();
  const puede = can('proceso.view');
  const conActividad = can('reports.mis_informes');
  const [filas, setFilas] = useState<PasoEnCola[] | null>(null);
  const [total, setTotal] = useState(0);
  const [hechas, setHechas] = useState<number | null>(null);
  const [filtro, setFiltro] = useState<Filtro>('todo');

  useEffect(() => {
    if (!puede) return undefined;
    let vivo = true;
    traerCola({ projectId, projectIds, limite: 100 })
      .then((c) => { if (vivo) { setFilas(c.filas); setTotal(c.total); } })
      .catch(() => { if (vivo) { setFilas([]); setTotal(0); } });
    return () => { vivo = false; };
  }, [puede, projectId, projectIds]);

  useEffect(() => {
    if (!conActividad) return undefined;
    let vivo = true;
    const hoy = hoyISO();
    getActividad(ambitoComoObjeto({ activeIssuerId, activeProject }) as any, hoy, hoy)
      .then((act) => {
        if (!vivo) return;
        // A una gestora el servidor le da solo su fila; con más de una (quien
        // lleva equipo) «Hechas» no es suyo y no se enseña aquí.
        const gente = (act?.filas || []).filter((f) => f.user_id != null);
        setHechas(gente.length === 1 ? Number(gente[0].personas || 0) : null);
      })
      .catch(() => { if (vivo) setHechas(null); });
    return () => { vivo = false; };
  }, [conActividad, activeProject?.id, activeIssuerId]);

  useEffect(() => {
    if (filas) onResumen?.({ pendientes: total, hechas });
    // `onResumen` lo pasa el padre en cada render; lo que importa son los números.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filas, total, hechas]);

  const cuentas = useMemo(() => {
    const l = filas || [];
    return { llamadas: l.filter(esLlamada).length, mensajes: l.filter((f) => !esLlamada(f)).length };
  }, [filas]);

  const vistas = useMemo(() => {
    const l = filas || [];
    if (filtro === 'llamadas') return l.filter(esLlamada);
    if (filtro === 'mensajes') return l.filter((f) => !esLlamada(f));
    return l;
  }, [filas, filtro]);

  if (!puede || !filas) return null;

  const pestanas = [
    { clave: 'todo' as const, texto: 'Todo', cuenta: total },
    { clave: 'llamadas' as const, texto: 'Llamadas', cuenta: cuentas.llamadas },
    { clave: 'mensajes' as const, texto: 'Mensajes', cuenta: cuentas.mensajes },
  ];
  const mostradas = vistas.slice(0, MAX_FILAS);
  const quedan = (filtro === 'todo' ? total : vistas.length) - mostradas.length;

  return (
    <section aria-label="La cola de hoy" className="bg-card">
      {/* Escritorio: pestañas subrayadas a 24 px del borde y, a la derecha, lo hecho hoy. */}
      <div className="flex items-stretch border-b border-border px-6 max-lg:hidden">
        <Pestanas etiqueta="Qué ver de la cola" pestanas={pestanas} activa={filtro} onCambiar={(k) => setFiltro(k as Filtro)} className="min-w-0 flex-1 border-b-0" />
        {hechas != null && (
          <span className="flex items-center gap-1.5 whitespace-nowrap px-2.5 text-sm font-medium text-muted-foreground" title="Personas atendidas hoy">
            Hechas <span className="font-medium tabular-nums text-tenue">{hechas}</span>
          </span>
        )}
      </div>
      {/* Móvil: los mismos filtros, en chips de 28 px. */}
      <div role="tablist" aria-label="Qué ver de la cola" className="flex gap-1.5 overflow-x-auto border-b border-border px-4 py-2.5 lg:hidden">
        {pestanas.map((p) => {
          const on = p.clave === filtro;
          return (
            <button
              key={p.clave}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setFiltro(p.clave)}
              className={cn(
                'inline-flex h-7 flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[7px] border px-2.5 text-[13px] transition-colors',
                on ? 'border-primary bg-info-soft text-primary' : 'border-border bg-card text-muted-foreground',
              )}
            >
              {p.texto} {p.cuenta}
            </button>
          );
        })}
      </div>

      {mostradas.length === 0 ? (
        <p className="border-b border-border/60 px-4 py-3.5 text-[13px] text-muted-foreground lg:px-6">
          Nada en la cola para hoy.
        </p>
      ) : (
        <ul>
          {mostradas.map((f, i) => {
            const canal = canalDe(f);
            const Icono = canal ? iconoDeCanal(canal) : null;
            const boton = (canal && BOTON[canal]) || 'Abrir';
            return (
              <li
                key={`${f.lead_id}-${f.paso_id ?? f.clave}`}
                className="grid grid-cols-[36px_1fr] gap-3 border-b border-border/60 px-4 py-3.5 lg:grid-cols-[28px_1fr_auto] lg:items-center lg:px-6 lg:py-3"
              >
                <span className="grid h-9 w-9 place-items-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground lg:h-7 lg:w-7">
                  {iniciales(f.lead_nombre)}
                </span>
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-semibold">{f.lead_nombre || 'Sin nombre'}</span>
                    {canal && (
                      <Badge variant="secondary" className="flex-shrink-0 max-lg:hidden">
                        {Icono && <Icono size={12} aria-hidden="true" />}
                        {NOMBRE_TIPO[canal] || canal}
                      </Badge>
                    )}
                  </div>
                  <p className="truncate text-[13px] text-muted-foreground">{detalle(f)}</p>
                  {/* En el móvil la acción baja debajo del texto, a 34 px de alto. */}
                  <div className="mt-2.5 flex gap-1.5 lg:hidden">
                    <Button type="button" variant={i === 0 ? 'default' : 'outline'} className="h-[34px]" onClick={() => onAbrir(f.lead_id)}>
                      {boton}
                    </Button>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 max-lg:hidden">
                  {/* Un solo botón azul por zona: el de la primera fila. */}
                  <Button type="button" size="sm" variant={i === 0 ? 'default' : 'outline'} onClick={() => onAbrir(f.lead_id)}>
                    {boton}
                  </Button>
                  <span className="w-[62px] text-right text-xs tabular-nums text-tenue">{cuando(f)}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {quedan > 0 && (
        <p className="px-4 py-3.5 text-[13px] text-tenue lg:px-6">
          {quedan} más · <Link to="/prospectos/cola" className="text-primary hover:underline">Ver todas</Link>
        </p>
      )}
    </section>
  );
}
