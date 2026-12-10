import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DotsThreeVertical } from '@phosphor-icons/react';
import { cn } from '@/shared/lib/utils';

/**
 * «⋮»: las acciones de una pantalla que no caben como botón a la vista.
 *
 * El panel se queda montado aunque esté cerrado (solo se esconde). Así, una
 * opción que abre su propio diálogo —«Compartir la venta», el recorrido— no lo
 * pierde al cerrarse el menú. Esos diálogos van en un portal, fuera del panel.
 *
 * Se cierra al elegir una opción, al pulsar fuera y con Escape.
 */
export default function MenuAcciones({ etiqueta = 'Más acciones', children, className }: {
  etiqueta?: string;
  children: ReactNode;
  className?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return undefined;
    const fuera = (e: MouseEvent) => { if (caja.current && !caja.current.contains(e.target as Node)) setAbierto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false); };
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', tecla); };
  }, [abierto]);
  return (
    <div ref={caja} className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        aria-label={etiqueta}
        title={etiqueta}
        aria-haspopup="menu"
        aria-expanded={abierto}
        className="grid h-8 w-8 place-items-center rounded-[7px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <DotsThreeVertical size={16} weight="bold" aria-hidden="true" />
      </button>
      <div
        role="menu"
        aria-label={etiqueta}
        // Elegir una opción cierra el menú; lo que abra esa opción sigue su curso.
        onClick={(e) => { if ((e.target as HTMLElement).closest('[role="menuitem"]')) setAbierto(false); }}
        className={cn(
          'absolute right-0 top-full z-50 mt-1 min-w-[224px] rounded-lg border border-border bg-card p-1 shadow-lg',
          !abierto && 'hidden',
        )}
      >
        {children}
      </div>
    </div>
  );
}

/** Una opción del menú: 32 px, icono de 16 en gris y el texto. */
export function OpcionMenu({ icono, children, onClick, title, ariaLabel, disabled, className }: {
  icono?: ReactNode;
  children: ReactNode;
  onClick?: () => void;
  title?: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      title={title}
      aria-label={ariaLabel}
      disabled={disabled}
      aria-disabled={disabled || undefined}
      className={cn(
        'flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] text-foreground transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:text-tenue',
        className,
      )}
    >
      {icono}
      <span className="truncate">{children}</span>
    </button>
  );
}

/** Una línea entre grupos de opciones. */
export function SeparadorMenu() {
  return <div role="separator" className="my-1 h-px bg-border" />;
}
