import { Link, useLocation } from 'react-router-dom';
import { Tray, ChatCircle, MagnifyingGlass, UserPlus, List } from '@phosphor-icons/react';
import { useAuth } from '@/contexts/AuthContext';
import { useProjectContext } from '@/contexts/ProjectContext';
import usePermission from '@/shared/hooks/usePermission';
import { cn } from '@/shared/lib/utils';
import { entradasVisiblesDelMenu } from './Sidebar';

// Cada hueco de la barra: icono de 20 px y su nombre debajo, a todo el alto (64 px).
const HUECO = 'relative grid min-w-0 content-center justify-items-center gap-[3px] text-[11px] leading-tight text-muted-foreground transition-colors';

/**
 * La barra de abajo del móvil (#1441): lo de cada día a un toque y «Más» para el
 * resto del menú.
 *
 * Los atajos salen del menú de esa persona (`entradasVisiblesDelMenu`): si no
 * tiene WhatsApp o Prospectos, su hueco no aparece y nada de lo que se ve aquí
 * deja de estar en «Más». Buscar y Más están siempre.
 */
export default function BarraInferior({ masAbierto = false, onMas, onIr }) {
  const { user } = useAuth();
  const { activeProject } = useProjectContext();
  const { can } = usePermission();
  const { pathname } = useLocation();
  const visibles = entradasVisiblesDelMenu({ user, can, activeProject });
  const ruta = (r) => visibles.find((e) => e.to === r)?.to;
  // WhatsApp es el atajo al chat: quien no lo tiene (solo ve la guía o la actividad)
  // llega a lo suyo desde «Más», como siempre.
  const whatsapp = ruta('/whatsapp/chat');

  const atajos = [
    ruta('/') && { to: '/', label: 'Hoy', icon: Tray, activo: pathname === '/' },
    whatsapp && { to: whatsapp, label: 'WhatsApp', icon: ChatCircle, activo: pathname.startsWith('/whatsapp') },
    { buscar: true, label: 'Buscar', icon: MagnifyingGlass },
    ruta('/prospectos') && { to: '/prospectos', label: 'Prospectos', icon: UserPlus, activo: pathname.startsWith('/prospectos') },
  ].filter(Boolean);

  return (
    <nav
      aria-label="Navegación inferior"
      className="fixed inset-x-0 bottom-0 z-50 grid border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
      style={{ gridTemplateColumns: `repeat(${atajos.length + 1}, minmax(0, 1fr))` }}
    >
      {atajos.map(({ to, label, icon: Icon, activo, buscar }) => {
        if (buscar) {
          return (
            <button
              key="buscar"
              type="button"
              data-recorrido="menu-buscar"
              onClick={() => { onIr?.(); window.dispatchEvent(new Event('crm:open-palette')); }}
              className={cn(HUECO, 'h-16')}
            >
              <Icon size={20} weight="regular" aria-hidden="true" />
              {label}
            </button>
          );
        }
        // Con el «Más» abierto, la pantalla de debajo no se marca: se está en «Más».
        const encendido = activo && !masAbierto;
        return (
          <Link
            key={to}
            to={to}
            onClick={onIr}
            aria-current={encendido ? 'page' : undefined}
            className={cn(HUECO, 'h-16', encendido && 'text-foreground')}
          >
            <Icon size={20} weight="regular" aria-hidden="true" />
            {label}
          </Link>
        );
      })}
      <button
        type="button"
        onClick={onMas}
        aria-expanded={masAbierto}
        aria-controls={masAbierto ? 'menu-mas' : undefined}
        aria-current={masAbierto ? 'page' : undefined}
        className={cn(HUECO, 'h-16', masAbierto && 'text-foreground')}
      >
        <List size={20} weight="regular" aria-hidden="true" />
        Más
      </button>
    </nav>
  );
}
