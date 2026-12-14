import { useId, type ReactNode } from 'react';
import { cn } from '@/shared/lib/utils';

/**
 * PANTALLA y SECCIÓN (rediseño #1441): la forma de todas las pantallas, la misma
 * de «Hoy» y de «Cobros».
 *
 *   <Pantalla>
 *     <PageHeader title="Contabilidad" actions={…} />
 *     <FranjaCifras etiqueta="…">…</FranjaCifras>
 *     <Seccion titulo="Ventas por vendedora" sinRelleno><Tabla>…</Tabla></Seccion>
 *   </Pantalla>
 *
 * `Pantalla` deshace el relleno del contenido: todo va de borde a borde, sin
 * tarjetas, separado por líneas finas. `Seccion` es un bloque de la pantalla:
 * título de 14 en seminegrita (16 px arriba, 6 abajo, 24 a los lados, como «Necesita tu atención» de Hoy) con su acción a la
 * derecha, y el contenido debajo. `sinRelleno` cuando lo de dentro ya llega al
 * borde (una tabla, una lista de filas). `Pantalla` ya lleva el margen de scroll de
 * lo que señala el recorrido guiado: la barra fija de arriba no lo tapa.
 */
export function Pantalla({ className, children, recorrido }: {
  className?: string;
  children: ReactNode;
  recorrido?: string;
}) {
  return (
    <div
      data-recorrido={recorrido}
      className={cn(
        '-mx-4 -mt-4 pb-8 lg:-mx-6 lg:-mt-5 [&_[data-recorrido]]:scroll-mt-40',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Seccion({ titulo, detalle, accion, sinRelleno = false, 'data-recorrido': recorrido, 'aria-label': etiqueta, className, children }: {
  titulo: ReactNode;
  /** Una línea gris debajo del título: qué cuenta o de dónde sale. */
  detalle?: ReactNode;
  accion?: ReactNode;
  sinRelleno?: boolean;
  /** El ancla del recorrido guiado: se escribe tal cual en la pantalla, que la prueba de los recorridos la busca en el código. */
  'data-recorrido'?: string;
  /** Si se da, nombra la sección en vez del título (lo que ya buscan algunas pruebas). */
  'aria-label'?: string;
  className?: string;
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={etiqueta ? undefined : id} aria-label={etiqueta} data-recorrido={recorrido} className={cn('border-b border-border bg-card', className)}>
      <div className="flex items-start justify-between gap-3 px-4 pb-1.5 pt-4 lg:px-6">
        <div className="min-w-0">
          <h2 id={id} className="text-sm font-semibold">{titulo}</h2>
          {detalle && <p className="mt-0.5 text-[12.5px] text-muted-foreground">{detalle}</p>}
        </div>
        {accion && <div className="flex flex-shrink-0 items-center gap-2 text-[13px]">{accion}</div>}
      </div>
      <div className={sinRelleno ? undefined : 'px-4 pb-4 lg:px-6'}>{children}</div>
    </section>
  );
}

/** Dos secciones lado a lado en el PC (las gráficas), una debajo de otra en el móvil. */
export function SeccionesLadoALado({ children }: { children: ReactNode }) {
  return (
    <div className="grid border-b border-border lg:grid-cols-2 [&>section]:border-b-0 max-lg:[&>section+section]:border-t lg:[&>section+section]:border-l [&>section]:border-border">
      {children}
    </div>
  );
}
