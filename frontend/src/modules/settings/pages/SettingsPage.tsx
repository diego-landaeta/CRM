import { useState } from 'react';
import { NavLink, useSearchParams } from 'react-router-dom';
import { MagnifyingGlass } from '@phosphor-icons/react';
import PageHeader from '@/shared/components/ui/PageHeader';
import usePermission from '@/shared/hooks/usePermission';
import { cn } from '@/shared/lib/utils';
import { TABS } from '../components/settings/shared';
import UsersTab from '../components/settings/UsersTab';
import ProjectsTab from '../components/settings/ProjectsTab';
import ApisTab from '../components/settings/ApisTab';
import SecurityTab from '../components/settings/SecurityTab';
import FormsTab from '../components/settings/FormsTab';
import AvailabilityTab from '../components/settings/AvailabilityTab';
import ConexionesTab, { filasVisibles } from '../components/settings/ConexionesTab';

// Todos los iconos del submenú, del mismo tamaño y del mismo grosor: lo que
// marca la selección es el fondo y el color, no un dibujo distinto. Y nunca
// emojis: cambian de dibujo en cada sistema y no se alinean con el texto.
const ICONO_TAM = 16;
const ICONO_GROSOR = 'regular' as const;

const ITEM_BASE =
  'flex h-8 flex-shrink-0 items-center gap-[9px] rounded-md px-2 text-left text-sm font-medium whitespace-nowrap transition-colors';
const ITEM_NORMAL = 'text-muted-foreground hover:bg-muted hover:text-foreground';
// La elegida: la misma superficie que el fondo, con un filo y una sombra leve.
const ITEM_ELEGIDO = 'bg-background text-foreground shadow-sm ring-1 ring-border';

const GRUPOS = ['Trabajo', 'Equipo', 'Sistema', 'Personal'];

const TAB_CONTENT = {
  conexiones: ConexionesTab,
  users: UsersTab,
  availability: AvailabilityTab,
  projects: ProjectsTab,
  forms: FormsTab,
  apis: ApisTab,
  security: SecurityTab,
};

// Pestañas que piden un permiso para leerse (QA de /testeo del 18/11/2026). Sin
// él, el servidor contesta 403: Usuarios y Disponibilidad leen `/users*`
// (users.view) y APIs globales lee `/credentials` (credentials.view). Antes se
// pintaban igual, y una gestora veía «sin configurar» con un «Configurar» que
// acababa en 403, o tres peticiones fallidas detrás del aviso de Usuarios.
// Las que no salen aquí no piden permiso para leerse.
// Diego, 21/11/2026: una gestora tampoco ve «Roles y Permisos» ni «Webhooks»
// (las dos piden su permiso en el servidor y la gestora no lo trae).
// Claves y Tareas programadas: el mismo permiso que su entrada del menú.
// Las de Ajustes que llevan a otra pantalla (#1441), con el permiso de su entrada
// del menú: Reparto, WhatsApp, Campus Moodle, Correos, Registro y Solicitudes.
// Con una lista basta uno cualquiera. «Conexiones» sale si se ve alguna de sus filas.
export const PERMISO_DE_PESTANA: Record<string, string | string[]> = {
  users: 'users.view',
  availability: 'users.view',
  apis: 'credentials.view',
  roles: 'roles.view',
  webhooks: 'webhooks.view',
  claves: 'credentials.view',
  scheduled: 'tareas_programadas.view',
  reparto: 'webhooks_salientes.view',
  whatsapp: 'whatsapp.usar',
  moodle: 'integrations.view',
  correos: 'correos.view',
  registro: ['registro.view', 'status.view', 'credentials.view', 'woocommerce.view'],
  solicitudes: 'change_requests.view',
};

/** «Registro y estado»: el registro; sin él, el estado de las piezas. */
const destinoDe = (tab: { id: string; to?: string }, can: (k: string) => boolean) =>
  (tab.id === 'registro' && !can('registro.view') ? '/status' : tab.to);

// Sin tildes ni mayúsculas: «categorias» encuentra «Árbol de categorías».
const normalizar = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default function SettingsPage() {
  // `?pestana=users` abre directamente esa pestaña (el buscador, Ctrl K, #591).
  // Sin el parámetro: Conexiones (#1441), y si no ve ninguna, Proyectos.
  const [params] = useSearchParams();
  const { can } = usePermission();
  const [busqueda, setBusqueda] = useState('');
  const permitida = (id: string) => {
    if (id === 'conexiones') return filasVisibles(can).length > 0;
    const p = PERMISO_DE_PESTANA[id];
    return !p || (Array.isArray(p) ? p.some(can) : can(p));
  };
  const pestanas = TABS.filter((tab) => permitida(tab.id));
  const pedida = params.get('pestana');
  const inicial = permitida('conexiones') ? 'conexiones' : 'projects';
  const [elegida, setActiveTab] = useState(pedida && pedida in TAB_CONTENT ? pedida : inicial);
  // Con la dirección a mano (`?pestana=users`) y sin el permiso: la de entrada.
  const activeTab = permitida(elegida) ? elegida : inicial;
  const TabContent = TAB_CONTENT[activeTab];

  const filtro = normalizar(busqueda.trim());
  const visibles = filtro ? pestanas.filter((t) => normalizar(t.label).includes(filtro)) : pestanas;

  return (
    <>
      <PageHeader
        title="Ajustes"
        subtitle="Ajustes del sistema y gestión de usuarios"
        actions={
          <label className="hidden h-8 w-[260px] items-center gap-2 rounded-md border border-border bg-background px-[9px] text-[13px] text-muted-foreground focus-within:ring-2 focus-within:ring-ring sm:flex">
            <MagnifyingGlass size={16} className="flex-shrink-0" />
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar un ajuste"
              aria-label="Buscar un ajuste"
              className="min-w-0 flex-1 bg-transparent text-foreground outline-none placeholder:text-muted-foreground"
            />
          </label>
        }
      />

      {/* De borde a borde, como el resto del marco: deshace el relleno del
          contenido (AppLayout: p-4 lg:p-6) para que la línea del submenú baje
          desde la cabecera sin cortes. */}
      <div className="-m-4 flex flex-col lg:-m-6 lg:grid lg:min-h-[calc(100vh-3.5rem)] lg:grid-cols-[240px_minmax(0,1fr)]">
        <nav
          aria-label="Secciones de los ajustes"
          className="flex gap-0.5 overflow-x-auto border-b border-border px-3 py-2 lg:grid lg:content-start lg:overflow-visible lg:border-b-0 lg:border-r lg:py-4"
        >
          {GRUPOS.map((grupo) => {
            const items = visibles.filter((t) => t.grupo === grupo);
            if (!items.length) return null;
            return (
              <div key={grupo} className="contents">
                <div className="hidden px-2 pb-1 pt-3 text-xs font-medium text-muted-foreground lg:block">{grupo}</div>
                {items.map((tab) => {
                  if (tab.to) {
                    return (
                      <NavLink key={tab.id} to={destinoDe(tab, can)} className={cn(ITEM_BASE, ITEM_NORMAL)}>
                        <tab.icon size={ICONO_TAM} weight={ICONO_GROSOR} className="flex-shrink-0" />
                        <span>{tab.label}</span>
                      </NavLink>
                    );
                  }
                  const seleccionado = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id)}
                      aria-current={seleccionado ? 'page' : undefined}
                      className={cn(ITEM_BASE, seleccionado ? ITEM_ELEGIDO : ITEM_NORMAL)}
                    >
                      <tab.icon size={ICONO_TAM} weight={ICONO_GROSOR} className="flex-shrink-0" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
          {!visibles.length && (
            <p className="px-2 py-2 text-[13px] text-muted-foreground">Ningún ajuste con ese nombre.</p>
          )}
        </nav>

        <div className="min-w-0 px-4 pb-6 pt-5 lg:px-7">
          <TabContent />
        </div>
      </div>
    </>
  );
}
