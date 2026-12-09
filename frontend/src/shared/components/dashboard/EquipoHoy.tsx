import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useProjectContext } from '@/contexts/ProjectContext';
import usePermission from '@/shared/hooks/usePermission';
import { ambitoComoObjeto } from '@/shared/lib/ambitoInforme';
import { getActividad, type FilaActividad } from '@/modules/reports/api/actividadComercial.api';
import { traerResumen } from '@/modules/proceso/api/agenda.api';

/**
 * «EL EQUIPO HOY» (rediseño #1441). Para quien lleva equipo: cada gestora, a
 * cuántas personas ha atendido hoy frente a lo que le queda en la cola.
 *
 *   · Hechas: `personas` de `/informes/actividad-comercial` de hoy (la misma
 *     cifra que «Actividad por comercial»).
 *   · Le quedan: atrasados + hoy de `/proceso/cola/resumen` de esa gestora (la
 *     misma cuenta que la cola del día).
 *
 * A una gestora el servidor le da solo su fila: con una fila no sale (su
 * puesto ya está en «Cómo voy»).
 */

interface Props {
  projectId?: number | null;
  projectIds?: string | null;
}

interface Fila { id: number; nombre: string; hechas: number; quedan: number | null }

const MAX_GESTORAS = 12;

function hoyISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function iniciales(nombre: string) {
  return nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('');
}

export default function EquipoHoy({ projectId = null, projectIds = null }: Props) {
  const navigate = useNavigate();
  const { activeProject, activeIssuerId } = useProjectContext();
  const { can } = usePermission();
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const puede = can('reports.mis_informes');
  const conCola = can('proceso.view');

  useEffect(() => {
    if (!puede) return;
    let vivo = true;
    const hoy = hoyISO();
    getActividad(ambitoComoObjeto({ activeIssuerId, activeProject }) as any, hoy, hoy)
      .then(async (act) => {
        const gente = (act?.filas || []).filter((f: FilaActividad) => f.user_id != null).slice(0, MAX_GESTORAS);
        if (!vivo) return;
        if (gente.length < 2) { setFilas([]); return; }
        const base: Fila[] = gente.map((f) => ({ id: f.user_id as number, nombre: f.comercial, hechas: Number(f.personas || 0), quedan: null }));
        setFilas(base);
        if (!conCola) return;
        const colas = await Promise.all(base.map((f) =>
          traerResumen({ projectId, projectIds, gestoraId: f.id }).catch(() => null)));
        if (!vivo) return;
        setFilas(base.map((f, i) => {
          const c: any = colas[i];
          return c ? { ...f, quedan: Number(c.atrasados || 0) + Number(c.hoy || 0) } : f;
        }));
      })
      .catch(() => { if (vivo) setFilas([]); });
    return () => { vivo = false; };
  }, [puede, conCola, activeProject?.id, activeIssuerId, projectId, projectIds]);

  if (!puede || !filas || filas.length === 0) return null;

  return (
    <section aria-labelledby="hoy-equipo-titulo" data-recorrido="hoy-equipo" className="rounded-lg border border-border bg-card">
      <div className="flex items-center justify-between px-4 pt-3.5 pb-2">
        <h2 id="hoy-equipo-titulo" className="text-sm font-semibold">El equipo hoy</h2>
        {conCola && (
          <button type="button" onClick={() => navigate('/prospectos/cola')} className="text-xs font-medium text-muted-foreground hover:text-foreground">
            Ver la cola
          </button>
        )}
      </div>
      <table className="w-full text-[13px]">
        <thead className="border-y border-border bg-muted/40">
          <tr>
            <th className="px-4 py-1.5 text-left text-xs font-medium text-muted-foreground">Gestora</th>
            {conCola && <th className="px-2 py-1.5 text-left text-xs font-medium text-muted-foreground">Cola</th>}
            <th className="px-4 py-1.5 text-right text-xs font-medium text-muted-foreground">Hechas</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {filas.map((f) => {
            const total = f.quedan == null ? null : f.hechas + f.quedan;
            const pct = total ? Math.round((f.hechas / total) * 100) : 0;
            return (
              <tr key={f.id}>
                <td className="px-4 py-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground">
                      {iniciales(f.nombre)}
                    </span>
                    <span className="truncate font-medium">{f.nombre}</span>
                  </span>
                </td>
                {conCola && (
                  <td className="w-24 px-2 py-2">
                    {total != null && (
                      <span
                        className="block h-1.5 w-full overflow-hidden rounded-full bg-muted"
                        role="img"
                        aria-label={`${f.hechas} de ${total}`}
                      >
                        <span className="block h-full rounded-full bg-foreground/70" style={{ width: `${pct}%` }} />
                      </span>
                    )}
                  </td>
                )}
                <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums">
                  {total != null ? `${f.hechas} de ${total}` : f.hechas}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
