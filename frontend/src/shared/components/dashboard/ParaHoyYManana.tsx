import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Warning, Sun, CalendarBlank, CalendarCheck } from '@phosphor-icons/react';
import { traerResumen, type ResumenCola } from '@/modules/proceso/api/agenda.api';
import { cn } from '@/shared/lib/utils';

/**
 * «Para hoy / para mañana» (#130, parte 2).
 *
 * Diego: «añadir el para hoy, el para mañana y así, según sus notificaciones y
 * todo lo que guarden». El ticket avisa de que no es una lista mas: es QUE HAY
 * QUE HACER, y es lo que convierte el dashboard en la primera pantalla que se
 * abre por la mañana.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * NO CUENTA NADA: se lo pregunta a la cola
 *
 * Los cuatro numeros salen de `GET /api/proceso/cola/resumen`, que dejo hecho
 * Diego el 08/09 y que YA recorta por rol —una gestora recibe lo suyo, quien
 * manda recibe todo o el de una con `?gestoraId=`—. Contar aqui por mi cuenta
 * seria una segunda contabilidad de la misma cola: el dia que discrepen, el
 * dashboard y la cola dirian numeros distintos de lo mismo.
 *
 * CADA NUMERO ES UN ENLACE, Y ESO ES LA MITAD DEL TRABAJO
 *
 * El #132 lo dejo escrito: «un aviso que dice "mañana tienes 12" y te deja
 * buscandolos no sirve de nada». Por eso el tramo de la cola vive ahora en la
 * direccion, y estos enlaces dejan la lista ya puesta en el tramo que se pulsa.
 */

type Tramo = {
  /** Lo que viaja en la direccion: `?tramo=hoy`. */
  clave: 'atrasados' | 'hoy' | 'manana' | 'semana';
  rotulo: string;
  icono: typeof Warning;
  /** De que campo del resumen sale el numero, cuando no se llama igual. */
  campo: keyof ResumenCola;
  /** Los atrasados van en rojo cuando los hay: es lo único que ya va tarde (pasada 2, J9). */
  urge?: boolean;
};

const TRAMOS: Tramo[] = [
  { clave: 'atrasados', rotulo: 'Atrasados', icono: Warning, campo: 'atrasados', urge: true },
  { clave: 'hoy', rotulo: 'Para hoy', icono: Sun, campo: 'hoy' },
  { clave: 'manana', rotulo: 'Para mañana', icono: CalendarBlank, campo: 'manana' },
  { clave: 'semana', rotulo: 'Esta semana', icono: CalendarCheck, campo: 'esta_semana' },
];

// `projectIds` es la lista de campus cuando hay una EMPRESA puesta: la cola
// del proceso ya sabia recibir varios, lo que faltaba era pasarselos.
export default function ParaHoyYManana(
  { projectId, projectIds = null, enPanel: _enPanel = false }: {
    projectId?: number | null; projectIds?: string | null;
    /** En la columna de la derecha. Desde la pasada 2 va en la columna ancha y la franja es la misma; se acepta por compatibilidad. */
    enPanel?: boolean;
  },
) {
  const navigate = useNavigate();
  const [resumen, setResumen] = useState<ResumenCola | null>(null);

  useEffect(() => {
    let vivo = true;
    traerResumen({ projectId, projectIds })
      .then((r) => { if (vivo) setResumen(r); })
      .catch(() => { if (vivo) setResumen(null); });
    return () => { vivo = false; };
  }, [projectId, projectIds]);

  if (!resumen) return null;

  // Si no hay nada pendiente en ningun tramo, el bloque sobra: un dashboard
  // lleno de ceros entrena a no mirarlo.
  const algo = TRAMOS.some((t) => Number(resumen[t.campo] ?? 0) > 0);
  if (!algo) return null;

  return (
    // `data-recorrido`: lo señala el recorrido de «Hoy» (#928).
    // Pasada 2 (J9, y la propuesta de Hoy): una fila compacta de enlaces con su
    // número, bajo «Necesita tu atención», y no cuatro cajas grandes. Un cero se
    // calla (gris tenue) y lo atrasado va en rojo. La ayuda va al pasar el ratón.
    <div data-recorrido="hoy-lo-que-toca" className="flex flex-wrap items-center gap-x-1 gap-y-1 border-b border-border/60 bg-card px-4 py-2.5 lg:px-6">
      <h2 className="mr-2 text-[13px] font-semibold">Lo que toca</h2>
      {TRAMOS.map(({ clave, rotulo, icono: Icono, urge, campo }) => {
        const n = Number(resumen[campo] ?? 0);
        const tarde = urge && n > 0;
        return (
          <button
            key={clave}
            type="button"
            onClick={() => navigate(`/prospectos/cola?tramo=${clave}`)}
            aria-label={`${rotulo}: ${n}. Abrir la cola en este tramo`}
            title="Del proceso comercial. Pulsa y la cola se abre con este tramo puesto."
            className={cn(
              'inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[13px] transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              tarde ? 'text-destructive' : n === 0 ? 'text-tenue' : 'text-secundario',
            )}
          >
            <Icono size={16} aria-hidden="true" />
            {rotulo}
            <b className={cn('font-semibold tabular-nums', tarde ? 'text-destructive' : n === 0 ? 'text-tenue' : 'text-foreground')}>{n}</b>
          </button>
        );
      })}
    </div>
  );
}
