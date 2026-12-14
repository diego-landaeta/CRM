import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowClockwise, DownloadSimple, MagnifyingGlass, WarningCircle,
  ArrowSquareOut, Info, CheckCircle, XCircle,
} from '@phosphor-icons/react';
import PageHeader from '@/shared/components/ui/PageHeader';
import { Pantalla } from '@/shared/components/ui/Seccion';
import Pestanas from '@/shared/components/ui/Pestanas';
import { Tabla, Th, Td, Fila } from '@/shared/components/ui/Tabla';
import { Button } from '@/shared/components/ui/button';

// Rediseño #1441: los campos de la barra de filtros, de 32 px como los botones.
const CAMPO = 'h-8 rounded-[7px] border border-border bg-card px-2.5 text-[13px] text-foreground';
import { toast } from '@/shared/hooks/useToast';
import client from '@/shared/api/client';
import { lista } from '@/shared/lib/lista';
import { registroApi, type SucesoDelRegistro, type Fuente } from '../api/registro.api';
import { useProjectContext } from '@/contexts/ProjectContext';
import { ambitoComoObjeto, TODOS_LOS_PROYECTOS } from '@/shared/lib/ambitoInforme';

/**
 * El registro del sistema (#111).
 *
 * Dos vistas, y no es una preferencia de pintar: en «general» se busca a quien
 * hizo algo, y con los webhooks y las tareas mezclados —que son miles de filas
 * al dia— lo que hizo una persona no se encuentra. En «todos» se busca lo
 * contrario: por que fallo algo, y ahi los sucesos del sistema son el dato.
 */


type Vista = 'general' | 'todos';

interface Usuario { id: number; nombre: string }

/** La hora, corta; la fecha solo si no es hoy. */
function cuandoBonito(iso: string): string {
  const d = new Date(iso);
  const hoy = new Date();
  const mismoDia = d.toDateString() === hoy.toDateString();
  const hora = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  if (mismoDia) return hora;
  return `${d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })} ${hora}`;
}

/** El color de cada fuente, para reconocerla sin leer. */
const COLOR: Record<string, string> = {
  ficha: 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300',
  documento: 'bg-primary/10 text-primary',
  usuario: 'bg-success-soft text-success-soft-foreground',
  tarea: 'bg-warning-soft text-warning-soft-foreground',
  webhook: 'bg-sky-100 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300',
  error: 'bg-destructive-soft text-destructive-soft-foreground',
};

export default function RegistroPage() {
  // El ámbito de la cabecera (#218, Diego 04/11): con un campus, lo de ese
  // campus; con una empresa, lo de sus campus; con «Todos», lo de todos los de
  // quien mira. Antes no se mandaba nada y salía siempre todo lo suyo.
  const { activeProject, activeIssuerId, projects } = useProjectContext() as {
    activeProject: { id?: number | null } | null;
    activeIssuerId?: number | null;
    projects?: Array<{ id: number; nombre: string }>;
  };
  const proyectoId = activeProject?.id ?? null;
  const ambito = useMemo(
    () => ambitoComoObjeto({ activeIssuerId, activeProject: { id: proyectoId } }) as { projectId?: number; issuerId?: number },
    [activeIssuerId, proyectoId],
  );
  // Con varios campus a la vista, cada fila dice el suyo.
  const general = proyectoId === TODOS_LOS_PROYECTOS || !!activeIssuerId;
  const nombreDelCampus = useMemo(() => new Map((projects || []).map((p) => [p.id, p.nombre])), [projects]);
  const [vista, setVista] = useState<Vista>('general');
  const [filas, setFilas] = useState<SucesoDelRegistro[]>([]);
  const [fuentes, setFuentes] = useState<Fuente[]>([]);
  const [elegidas, setElegidas] = useState<string[]>([]);
  const [sinTabla, setSinTabla] = useState<string[]>([]);
  const [fallaron, setFallaron] = useState<string[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [usuarioId, setUsuarioId] = useState<number | ''>('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [busca, setBusca] = useState('');
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [bajando, setBajando] = useState(false);

  const filtros = useMemo(() => ({
    vista,
    desde: desde || undefined,
    hasta: hasta || undefined,
    usuarioId: usuarioId || undefined,
    fuentes: elegidas.length ? elegidas : undefined,
    busca: busca.trim() || undefined,
    ...ambito,
  }), [vista, desde, hasta, usuarioId, elegidas, busca, ambito]);

  // Se pide al servidor con un respiro, que si no cada tecla del buscador es
  // una consulta a seis tablas.
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const r = await registroApi.listar(filtros);
      if (r.success) {
        setFilas(lista(r.data?.filas));
        setSinTabla(lista(r.data?.sinTabla));
        setFallaron(lista(r.data?.fallaron));
      } else {
        setError(r.error || 'No se pudo leer el registro');
      }
    } catch (e: any) {
      setError(e?.message || 'No se pudo leer el registro');
    } finally {
      setCargando(false);
    }
  }, [filtros]);

  useEffect(() => {
    if (reloj.current) clearTimeout(reloj.current);
    reloj.current = setTimeout(cargar, 300);
    return () => { if (reloj.current) clearTimeout(reloj.current); };
  }, [cargar]);

  useEffect(() => {
    registroApi.fuentes(ambito).then((r) => { if (r.success) setFuentes(lista(r.data)); }).catch(() => {});
    // Para el filtro de usuario. Si no se puede —permisos, o la pantalla se
    // abre sin ellos— el filtro se queda sin lista y los demas siguen.
    // El servidor admite 100 como mucho: con 200 respondía 400 y el filtro salía vacío (#216).
    client.get('/users?limit=100')
      .then((r) => setUsuarios(lista(r?.data).map((u: any) => ({ id: u.id, nombre: u.nombre }))))
      .catch(() => {});
  }, [ambito]);

  // Las fuentes elegidas se limpian al cambiar de vista: quedarse con «tarea»
  // marcado al volver a «general» dejaba la lista vacia sin decir por que.
  const cambiarVista = (v: Vista) => { setVista(v); setElegidas([]); };

  const alternarFuente = (n: string) =>
    setElegidas((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n]));

  const descargar = async () => {
    setBajando(true);
    try {
      await registroApi.descargarCsv(filtros);
      toast({ title: 'Registro descargado', description: 'Con los filtros que tienes puestos.' });
    } catch (e: any) {
      toast({ title: 'No se pudo descargar', description: e?.message || 'Inténtalo de nuevo', variant: 'destructive' });
    } finally {
      setBajando(false);
    }
  };

  const hayFiltro = Boolean(desde || hasta || usuarioId || elegidas.length || busca.trim());
  const delaVista = fuentes.filter((f) => (vista === 'todos' ? true : !f.sistema));

  return (
    // Rediseño #1441: de borde a borde. Las dos vistas con Pestanas, los filtros en
    // una barra, los avisos como franjas y la lista con Tabla.
    <Pantalla>
      <PageHeader
        title="Registro"
        subtitle="Qué ha pasado en el sistema, y quién lo hizo."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" type="button" onClick={cargar} disabled={cargando}>
              <ArrowClockwise size={15} className={cargando ? 'animate-spin' : ''} /> Actualizar
            </Button>
            <Button type="button" onClick={descargar} disabled={bajando || !filas.length}>
              <DownloadSimple size={15} /> {bajando ? 'Preparando…' : 'Descargar CSV'}
            </Button>
          </div>
        }
      />

      {/* Las dos vistas */}
      <div className="flex flex-wrap items-center gap-x-4 border-b border-border bg-card px-4 lg:px-6">
        <Pestanas
          pestanas={(['general', 'todos'] as Vista[]).map((v) => ({ clave: v, texto: v === 'general' ? 'General' : 'Todos' }))}
          activa={vista} onCambiar={cambiarVista} etiqueta="Vistas del registro" className="border-b-0" />
        <p className="py-2 text-[12.5px] text-tenue">
          {vista === 'general'
            ? 'Lo que ha hecho una persona: cambios en fichas, documentos y accesos.'
            : 'Todo, incluidos los sucesos del sistema: tareas programadas, webhooks y errores.'}
        </p>
      </div>

      {/* Los filtros */}
      <div className="space-y-2.5 border-b border-border px-4 py-2.5 lg:px-6">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-[12.5px] text-muted-foreground">
            Desde
            <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)}
              className={CAMPO} />
          </label>
          <label className="flex flex-col gap-1 text-[12.5px] text-muted-foreground">
            Hasta
            <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)}
              className={CAMPO} />
          </label>
          <label className="flex flex-col gap-1 text-[12.5px] text-muted-foreground">
            Usuario
            <select value={usuarioId} onChange={(e) => setUsuarioId(e.target.value ? Number(e.target.value) : '')}
              className={`${CAMPO} min-w-[160px]`}>
              <option value="">Cualquiera</option>
              {usuarios.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}
            </select>
          </label>
          <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-[12.5px] text-muted-foreground sm:max-w-sm">
            Buscar
            <span className="relative">
              <MagnifyingGlass size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input value={busca} onChange={(e) => setBusca(e.target.value)}
                placeholder="Un nombre, un campo, un error…"
                className={`${CAMPO} w-full pl-8`} />
            </span>
          </label>
          {hayFiltro && (
            <button type="button"
              onClick={() => { setDesde(''); setHasta(''); setUsuarioId(''); setElegidas([]); setBusca(''); }}
              className="h-8 text-[13px] font-medium text-primary hover:underline">
              Quitar filtros
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {delaVista.map((f) => (
            <button key={f.nombre} type="button" disabled={!f.disponible}
              onClick={() => alternarFuente(f.nombre)}
              title={f.disponible ? undefined : 'Falta la migración de esta fuente'}
              className={`inline-flex h-7 items-center rounded-[7px] px-2.5 text-[13px] font-medium transition-colors ${
                elegidas.includes(f.nombre) ? COLOR[f.nombre] : 'bg-muted text-muted-foreground hover:bg-muted/70'
              } ${f.disponible ? '' : 'opacity-40 cursor-not-allowed line-through'}`}>
              {f.titulo}
            </button>
          ))}
        </div>
      </div>

      {/* Una fuente que no se puede leer se DICE. Sin esto, «no pasó nada» y
          «falta una migración» se leen igual. */}
      {sinTabla.length > 0 && (
         <div className="flex items-start gap-2 border-b border-border bg-warning-soft px-4 py-2 text-[13px] text-warning-soft-foreground lg:px-6">
          <WarningCircle size={16} weight="fill" className="text-warning mt-0.5 shrink-0" />    
          <span>
            No se está mirando{' '}
            <strong>{sinTabla.map((n) => fuentes.find((f) => f.nombre === n)?.titulo || n).join(', ')}</strong>:
            falta aplicar su migración. Lo demás sí está completo.
          </span>
        </div>
      )}

      {/* Una consulta que revienta NO es un dia tranquilo.
          Paso de verdad: se pedia `w.nombre` y la columna es `w.label`, asi que
          la fuente devolvia cero filas y la pantalla la enseñaba como una mas.
          Cero filas es justo lo que se espera ver a veces, por eso no lo vio
          nadie. Ahora se dice. */}
      {fallaron.length > 0 && (
        <div className="flex items-start gap-2 border-b border-border bg-destructive-soft px-4 py-2 text-[13px] text-destructive-soft-foreground lg:px-6">
          <XCircle size={16} weight="fill" className="text-destructive mt-0.5 shrink-0" />
          <span>
            No se ha podido leer{' '}
            <strong>{fallaron.map((n) => fuentes.find((f) => f.nombre === n)?.titulo || n).join(', ')}</strong>.
            Lo que ves está <strong>incompleto</strong>: falta lo de esa fuente, no es que no haya pasado nada.
          </span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 border-b border-border bg-destructive-soft px-4 py-2 text-[13px] text-destructive-soft-foreground lg:px-6">
         <XCircle size={16} weight="fill" className="text-destructive shrink-0" /> {error}
        </div>
      )}

      {/* La lista */}
      <div className="border-b border-border bg-card">
        {cargando && !filas.length ? (
          <p className="p-8 text-center text-[13px] text-muted-foreground">Leyendo el registro…</p>
        ) : !filas.length ? (
          <div className="p-8 text-center space-y-1">
            <p className="text-sm font-medium">No hay nada que enseñar</p>
            <p className="text-[12.5px] text-muted-foreground">
              {hayFiltro
                ? 'Con estos filtros no sale nada. Prueba a quitar alguno.'
                : 'Todavía no ha pasado nada que deje rastro.'}
            </p>
          </div>
        ) : (
            <Tabla>
              <thead>
                <tr>
                  <Th className="w-[110px]">Cuándo</Th>
                  <Th className="w-[110px]">Dónde</Th>
                  <Th className="w-[140px]">Quién</Th>
                  <Th>Qué pasó</Th>
                  <Th className="w-[40px]"><span className="sr-only">Acciones</span></Th>
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => (
                  <Fila key={f.id}
                    className={`align-top ${f.ok ? '' : 'bg-destructive-soft/50'}`}>
                      <Td className="py-2 text-[12.5px] text-muted-foreground"
                      title={new Date(f.cuando).toLocaleString('es-ES')}>
                      {cuandoBonito(f.cuando)}
                    </Td>
                    <Td className="py-2">
                      <span className={`inline-flex h-[20px] items-center rounded-[6px] px-1.5 text-[12px] font-medium ${COLOR[f.fuente] || 'bg-muted'}`}>
                        {fuentes.find((x) => x.nombre === f.fuente)?.titulo || f.fuente}
                      </span>
                      {general && f.project_id && nombreDelCampus.get(f.project_id) && (
                        <span className="block mt-1 text-[12px] text-muted-foreground truncate" aria-label={`Campus: ${nombreDelCampus.get(f.project_id)}`}>
                          {nombreDelCampus.get(f.project_id)}
                        </span>
                      )}
                    </Td>
                    <Td className="py-2 text-[12.5px]">
                      {f.usuario || <span className="text-muted-foreground italic">el sistema</span>}
                    </Td>
                    <Td className="whitespace-normal py-2">
                      <span className="flex items-start gap-1.5">
                        {!f.ok && <XCircle size={14} weight="fill" className="text-destructive mt-0.5 shrink-0" />}
                      <span>{f.resumen}</span>
                      </span>
                      {abierta === f.id && f.detalle && (
                        <pre className="mt-1.5 overflow-x-auto rounded-[7px] bg-muted p-2 text-[12px]">
                          {JSON.stringify(f.detalle, null, 2)}
                        </pre>
                      )}
                    </Td>
                    <Td className="py-2 text-right">
                      {f.detalle && (
                        <button type="button" title="Ver el detalle"
                          onClick={() => setAbierta((p) => (p === f.id ? null : f.id))}
                          className="text-muted-foreground hover:text-foreground">
                          <Info size={15} />
                        </button>
                      )}
                      {f.enlace && (
                        <Link to={f.enlace.replace(/^\/crm/, '')} title="Ir a la ficha"
                          className="ml-1 inline-block text-muted-foreground hover:text-foreground">
                          <ArrowSquareOut size={15} />
                        </Link>
                      )}
                    </Td>
                  </Fila>
                ))}
              </tbody>
            </Tabla>
        )}
      </div>

      {filas.length > 0 && (
        <p className="flex items-center gap-1.5 px-4 py-3 text-[12.5px] text-muted-foreground lg:px-6">
          <CheckCircle size={13} /> {filas.length} sucesos, los más recientes primero.
          {filas.length >= 100 && ' Hay más: afina con los filtros o descarga el CSV.'}
        </p>
      )}
    </Pantalla>
  );
}
