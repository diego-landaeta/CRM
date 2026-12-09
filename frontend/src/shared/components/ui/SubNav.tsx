import { NavLink } from 'react-router-dom';
import { cn } from '@/shared/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import usePermission from '@/shared/hooks/usePermission';
import { rutaPermitida } from '@/shared/components/layout/Sidebar';

interface Tab {
  label: string;
  to: string;
  icon?: any;
  /** false: sigue marcada en sus subrutas (Matrículas → Certificaciones). */
  end?: boolean;
}

interface Props {
  tabs: Tab[];
  sectionLabel?: string;
  sectionIcon?: any;
  /** Un sitio al principio de la fila para pestañas que pone la propia pantalla (Prospectos: Lista / Equipo). */
  hueco?: (el: HTMLElement | null) => void;
}

export default function SubNav({ tabs, sectionLabel, sectionIcon: Icon, hueco }: Props) {
  // Una pestaña que lleva a una pantalla sin permiso no se enseña (#631): con la
  // misma regla que el menú y la ruta. Antes Finanzas enseñaba a todos Nóminas,
  // Integraciones o Por cobrar, y al pulsar llegaba el 403. Sin el mapa de
  // permisos todavía, se enseñan todas (no se decide nada a medias).
  const { can } = usePermission();
  const { permissions } = useAuth() as { permissions?: Record<string, boolean> | null };
  const visibles = permissions ? tabs.filter((t) => rutaPermitida(t.to, can)) : tabs;
  return (
    <nav
      className={cn(
        // Los margenes negativos deshacen el relleno del contenido (AppLayout:
        // p-4 lg:p-6; rediseño #1441, sin el 8 de las pantallas anchas). Sin esto la barra sale metida hacia dentro y su
        // borde inferior corta por la mitad de la pantalla.
        '-mx-4 -mt-4 mb-4 lg:-mx-6 lg:-mt-6 lg:mb-5',
        // Rediseño #1441: pestañas subrayadas, pegadas a la línea de abajo.
        'flex items-end gap-1 overflow-x-auto border-b border-border',
        'bg-background px-4 lg:px-6',
      )}
    >
      {sectionLabel && (
        // El nombre de la sección ya es el título de la cabecera: aquí, solo para lectores de pantalla.
        <span className="sr-only">
          {Icon && <Icon size={14} weight="bold" />}
          {sectionLabel}
        </span>
      )}
      {hueco && <span ref={hueco} className="flex items-end" />}
      {visibles.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end={tab.end !== false}
          className={({ isActive }) =>
            cn(
              '-mb-px flex items-center gap-1.5 border-b-2 px-2.5 py-2.5 text-[13px] font-medium whitespace-nowrap transition-colors',
              isActive
                ? 'border-foreground text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )
          }
        >
          {tab.icon && <tab.icon size={14} />}
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}
