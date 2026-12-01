import { useCallback, useEffect, useState } from 'react';
import { ArrowsClockwise, DownloadSimple, GraduationCap, Warning } from '@phosphor-icons/react';
import ConfirmDialog from '@/shared/components/ui/ConfirmDialog';
import { toast } from '@/shared/hooks/useToast';
import { formacionesApi, type DesbloqueoFrenteAMoodle, type Formacion } from '../api/formaciones.api';
import { horaDeLaComprobacion, resumenDelDesbloqueo, textoDelDesbloqueoDistinto } from '../lib/moodleFormacion';

/**
 * CRM#1255 · El aviso de «se desbloquea» distinto en Moodle, también en la ficha de la formación
 * (CRM#1198 solo lo enseñaba en la vista previa de «Actualizar en Moodle»).
 *
 * La ficha pide al abrirse lo ÚLTIMO que se leyó (con su hora): no llama a Moodle. «Comprobar con
 * Moodle» lo lee ahora. Con cada módulo que no coincide sale la misma línea de la vista previa y,
 * debajo de «Curso de Moodle», un panel con qué hacer: «Actualizar en Moodle» (lo del CRM manda) o
 * «Traer lo de Moodle» (lo de Moodle manda).
 */

/** Solo con un curso unido y el Moodle conectado y disponible para quien mira. */
export const puedeComprobarDesbloqueo = (f: Formacion | null) =>
  Boolean(f?.moodle?.disponible && f.moodle.conectado && f.cursos_moodle.length === 1);

/** Una respuesta que no trae la lista de módulos (servidor de otra versión) no vale: se trata como «no se sabe». */
const estadoValido = (d: DesbloqueoFrenteAMoodle | undefined): DesbloqueoFrenteAMoodle | null => (d && Array.isArray(d.distintas) ? d : null);

export function useDesbloqueoFrenteAMoodle(formacion: Formacion | null, campusId: number | null) {
  const activo = puedeComprobarDesbloqueo(formacion);
  const [estado, setEstado] = useState<DesbloqueoFrenteAMoodle | null>(null);
  const [comprobando, setComprobando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Lo guardado se vuelve a pedir cuando la formación cambia de objeto (al guardar, llevarla o traer):
  // el servidor lo compara siempre con los módulos de ese momento.
  useEffect(() => {
    if (!activo || !formacion || !campusId) { setEstado(null); return undefined; }
    let vivo = true;
    formacionesApi.desbloqueoMoodle(formacion.id, campusId)
      .then((r) => { if (vivo) setEstado(estadoValido(r.data)); })
      .catch(() => { if (vivo) setEstado(null); });
    return () => { vivo = false; };
  }, [activo, formacion, campusId]);

  const comprobar = useCallback(async () => {
    if (!formacion || !campusId) return;
    setComprobando(true);
    setError(null);
    try {
      const r = await formacionesApi.comprobarDesbloqueoMoodle(formacion.id, campusId);
      setEstado(estadoValido(r.data));
    } catch (e) {
      setError((e as Error).message);
    } finally { setComprobando(false); }
  }, [formacion, campusId]);

  return { activo, estado, setEstado, comprobando, error, comprobar };
}

export type ControlDeDesbloqueo = ReturnType<typeof useDesbloqueoFrenteAMoodle>;

/** «Traer lo de Moodle»: copia los días a los módulos (todos o los pedidos) y devuelve la ficha puesta al día. */
async function traer(formacion: Formacion, campusId: number, posiciones: number[] | undefined, control: ControlDeDesbloqueo, alGuardar: (f: Formacion) => void) {
  try {
    const r = await formacionesApi.traerDesbloqueoMoodle(formacion.id, campusId, posiciones);
    const d = r.data?.desbloqueo;
    const n = d?.traidos?.length ?? 0;
    toast({
      title: n ? 'Traído de Moodle' : 'Nada que traer',
      description: [
        n ? `${n} ${n === 1 ? 'módulo' : 'módulos'} con los días de Moodle` : null,
        d?.omitidos?.length ? `${d.omitidos.length} cuentan los días desde la matrícula: no se pueden traer; actualiza Moodle para igualarlos` : null,
      ].filter(Boolean).join(' · ') || undefined,
      variant: d?.omitidos?.length ? 'warning' : undefined,
    });
    if (d) control.setEstado(d);
    if (r.data?.formacion) alGuardar(r.data.formacion);
  } catch (e) {
    toast({ title: 'No se ha podido traer de Moodle', description: (e as Error).message, variant: 'destructive' });
  }
}

/**
 * El aviso de un módulo (dentro de su tarjeta): la misma línea de la vista previa, con
 * «Traer lo de Moodle» solo para ese módulo. Con cambios sin guardar no se enseña: las
 * posiciones de lo guardado ya no son las de la pantalla.
 */
export function AvisoDeDesbloqueo({ control, posicion, formacion, campusId, pendiente, puedeEditar, alGuardar }: {
  control: ControlDeDesbloqueo; posicion: number; formacion: Formacion; campusId: number; pendiente: boolean; puedeEditar: boolean;
  alGuardar: (f: Formacion) => void;
}) {
  const [enviando, setEnviando] = useState(false);
  const distinto = control.estado?.distintas?.find((d) => d.posicion === posicion);
  if (!control.activo || pendiente || !distinto) return null;
  const desdeMatricula = distinto.en_moodle !== null && distinto.desde_moodle !== 1;
  return (
    <span className="flex basis-full flex-wrap items-center gap-x-2 gap-y-1 font-medium text-warning" role="status" data-testid="modulo-desbloqueo-distinto">
      <Warning size={14} className="shrink-0" aria-hidden="true" />
      <span className="min-w-0">{textoDelDesbloqueoDistinto(distinto)}</span>
      {puedeEditar && !desdeMatricula && (
        <button type="button" disabled={enviando}
          onClick={async () => { setEnviando(true); await traer(formacion, campusId, [posicion], control, alGuardar); setEnviando(false); }}
          className="inline-flex h-6 items-center gap-1 rounded-md border border-border bg-card px-2 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50">
          <DownloadSimple size={12} aria-hidden="true" /> Traer lo de Moodle
        </button>
      )}
    </span>
  );
}

/**
 * El panel de «Curso de Moodle»: cuándo se comprobó, cuántos módulos no coinciden y qué hacer.
 * «Comprobar con Moodle» es lo único que llama a Moodle (y solo lee).
 */
export function PanelDeDesbloqueo({ control, formacion, campusId, pendiente, puedeEditar, alGuardar }: {
  control: ControlDeDesbloqueo; formacion: Formacion; campusId: number; pendiente: boolean; puedeEditar: boolean; alGuardar: (f: Formacion) => void;
}) {
  const [preguntando, setPreguntando] = useState<'llevar' | 'traer' | null>(null);
  const [enviando, setEnviando] = useState(false);
  const { estado } = control;
  if (!control.activo) return null;
  const distintas = estado?.distintas ?? [];
  const hora = horaDeLaComprobacion(estado?.comprobado_en);
  const traibles = distintas.filter((d) => d.en_moodle === null || d.desde_moodle === 1).length;

  async function llevar() {
    setEnviando(true);
    try {
      const r = await formacionesApi.llevarAMoodle(formacion.id, campusId, {});
      toast({ title: 'Curso actualizado en Moodle', description: 'Los días de «se desbloquea» son los del CRM.' });
      for (const aviso of r.data?.curso?.avisos ?? []) toast({ title: 'Aviso de Moodle', description: aviso, variant: 'warning', duration: 10000 });
      setPreguntando(null);
      if (r.data?.formacion) alGuardar(r.data.formacion);
    } catch (e) {
      toast({ title: 'No se ha podido llevar a Moodle', description: (e as Error).message, variant: 'destructive' });
    } finally { setEnviando(false); }
  }

  return (
    <div className="space-y-2 rounded-md border border-border bg-muted/30 p-3 text-sm" data-testid="desbloqueo-frente-a-moodle">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-xs font-semibold text-muted-foreground">Días de «se desbloquea» frente a Moodle</p>
        <button type="button" onClick={control.comprobar} disabled={control.comprobando}
          className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-xs font-semibold hover:bg-muted disabled:opacity-50">
          <ArrowsClockwise size={13} aria-hidden="true" className={control.comprobando ? 'animate-spin' : undefined} />
          {control.comprobando ? 'Comprobando…' : 'Comprobar con Moodle'}
        </button>
      </div>
      {control.error && <p className="text-xs text-destructive" role="alert">{control.error}</p>}
      <p className="text-xs text-muted-foreground" data-testid="desbloqueo-resumen">{resumenDelDesbloqueo(estado, pendiente)}{hora ? ` Última comprobación: ${hora}.` : ''}</p>
      {distintas.length > 0 && !pendiente && (
        <ul className="space-y-1 text-xs" data-testid="desbloqueo-lista">
          {distintas.map((d) => (
            <li key={d.posicion} className="font-medium text-warning">
              <span className="text-foreground">{d.posicion + 1}. {d.modulo}:</span> {textoDelDesbloqueoDistinto(d)}
            </li>
          ))}
        </ul>
      )}
      {distintas.length > 0 && !pendiente && puedeEditar && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setPreguntando('llevar')} disabled={enviando}
            className="inline-flex h-8 items-center gap-1 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50">
            <GraduationCap size={14} aria-hidden="true" /> Actualizar en Moodle
          </button>
          {traibles > 0 && (
            <button type="button" onClick={() => setPreguntando('traer')} disabled={enviando}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-card px-3 text-xs font-semibold hover:bg-muted disabled:opacity-50">
              <DownloadSimple size={14} aria-hidden="true" /> Traer lo de Moodle
            </button>
          )}
        </div>
      )}
      <ConfirmDialog
        open={preguntando === 'llevar'} title="Actualizar el curso en Moodle"
        message={`Se ponen en Moodle los días de «se desbloquea» del CRM (y el resto de la ficha: nombre, fechas y secciones). Lo que alguien cambió a mano en Moodle se pierde.`}
        confirmLabel="Actualizar" onConfirm={llevar} onCancel={() => setPreguntando(null)} loading={enviando}
      />
      <ConfirmDialog
        open={preguntando === 'traer'} title="Traer lo de Moodle"
        message={`Se copian a los módulos del CRM los días de «se desbloquea» que tiene Moodle (${traibles} ${traibles === 1 ? 'módulo' : 'módulos'}). Lo que había en el CRM se pierde.`}
        confirmLabel="Traer" onCancel={() => setPreguntando(null)} loading={enviando}
        onConfirm={async () => { setEnviando(true); await traer(formacion, campusId, undefined, control, alGuardar); setEnviando(false); setPreguntando(null); }}
      />
    </div>
  );
}
