import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Warning, Sun, CalendarBlank, CalendarCheck } from '@phosphor-icons/react';
import { traerResumen, type ResumenCola } from '@/modules/proceso/api/agenda.api';
import { cn } from '@/shared/lib/utils';
import { FranjaCifras } from '@/shared/components/ui/FranjaCifras';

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
    // Rediseño #1441: un bloque sin tarjeta, como los de la columna (16 arriba, 24 a
    // los lados; 22 dentro de la columna de la derecha), con raya fina debajo.
    // Pasada 2 (J9): los cuatro tramos en una franja, como las cifras de Hoy, y no en
    // cuatro cajas iguales. Un cero se calla (gris tenue) y lo atrasado va en rojo.
    // La ayuda («pulsa un tramo…») va al pasar el ratón por cada uno.
    <div data-recorrido="hoy-lo-que-toca" className="border-b border-border/60 bg-card">
      <h2 className="px-4 pb-1.5 pt-4 text-sm font-semibold lg:px-6">Lo que toca</h2>

      <FranjaCifras etiqueta="Lo que toca, por tramos" className="border-b-0 border-t border-border/60">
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
              className="block min-w-0 px-4 py-3 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring lg:px-6"
            >
              <span className={cn('flex items-center gap-1.5 text-[12.5px]', tarde ? 'text-destructive' : 'text-muted-foreground')}>
                <Icono size={16} aria-hidden="true" />
                <span className="truncate">{rotulo}</span>
              </span>
              <span className={cn(
                'mt-0.5 block text-xl font-semibold tabular-nums leading-tight',
                tarde ? 'text-destructive' : n === 0 ? 'text-tenue' : 'text-foreground',
              )}>
                {n}
              </span>
            </button>
          );
        })}
      </FranjaCifras>
    </div>
  );
}
