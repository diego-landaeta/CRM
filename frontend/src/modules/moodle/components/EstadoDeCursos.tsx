import { cn } from '@/shared/lib/utils';
import type { CampusMoodle, FiltroEstado } from '../api/moodle.api';

/**
 * Los cursos de un campus por su estado, como cinco tarjetas con la cifra grande:
 * «Activos 134 · Próximos 1 · Terminados 2 · Ocultos 3 · Todos 140». Se ve de un vistazo
 * cuántos hay de cada y, al pulsar una, la tabla de debajo se filtra.
 */
type Cursos = NonNullable<CampusMoodle['cursos']>;

const OPCIONES: { clave: FiltroEstado; etiqueta: string; punto: string; cuenta: (c: Cursos) => number }[] = [
  { clave: 'activos', etiqueta: 'Activos', punto: 'bg-success', cuenta: (c) => c.activos },
  { clave: 'proximos', etiqueta: 'Próximos', punto: 'bg-info', cuenta: (c) => c.proximos },
  { clave: 'terminados', etiqueta: 'Terminados', punto: 'bg-muted-foreground/50', cuenta: (c) => c.terminados },
  { clave: 'ocultos', etiqueta: 'Ocultos', punto: 'bg-warning', cuenta: (c) => c.ocultos },
  { clave: 'todos', etiqueta: 'Todos', punto: 'bg-foreground/70', cuenta: (c) => c.total },
];

export default function EstadoDeCursos({ valor, cursos, onChange }: {
  valor: FiltroEstado;
  cursos: CampusMoodle['cursos'];
  onChange: (estado: FiltroEstado) => void;
}) {
  return (
    // Rediseño #1441: una franja de borde a borde, como las cifras; la elegida en azul suave.
    <div role="tablist" aria-label="Estado de los cursos" className="grid grid-cols-3 border-b border-border bg-card md:grid-cols-5 [&>*]:border-border/60 max-md:[&>*]:border-b max-md:[&>*:nth-child(n+4)]:border-b-0 [&>*:not(:last-child)]:border-r" data-testid="estado-cursos">
      {OPCIONES.map((o) => {
        const activa = o.clave === valor;
        return (
          <button
            key={o.clave}
            type="button"
            role="tab"
            aria-selected={activa}
            onClick={() => onChange(o.clave)}
            className={cn(
              'min-w-0 px-3 py-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-4 lg:px-6',
              activa ? 'bg-info-soft' : 'hover:bg-muted/40',
            )}
          >
            <span className={cn('flex min-w-0 items-center gap-1 text-[12px] sm:gap-2 sm:text-[12.5px]', activa ? 'text-primary' : 'text-muted-foreground')}>
              <span aria-hidden="true" className={cn('h-2 w-2 shrink-0 rounded-full', o.punto)} />
              {o.etiqueta}
            </span>
            <span className="mt-1 block text-xl font-semibold tabular-nums leading-tight text-foreground">
              {cursos ? o.cuenta(cursos) : '—'}
            </span>
          </button>
        );
      })}
    </div>
  );
}
