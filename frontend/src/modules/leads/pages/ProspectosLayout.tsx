import { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Users, ListBullets, Kanban, UsersThree } from '@phosphor-icons/react';
import SubNav from '@/shared/components/ui/SubNav';
import { HuecoPestanas } from '../lib/huecoPestanas';

const TABS = [
  { label: 'Lista', to: '/prospectos', icon: ListBullets },
  { label: 'Pipeline', to: '/prospectos/pipeline', icon: Kanban },
  { label: 'Audiencias', to: '/prospectos/audiencias', icon: UsersThree },
];

export default function ProspectosLayout() {
  // En la lista, sus pestañas (Lista / Equipo) entran en esta misma fila, en
  // lugar de la de «Lista», que ya es esa pantalla. En Pipeline y Audiencias,
  // la pestaña «Lista» lleva de vuelta.
  const { pathname } = useLocation();
  const enLaLista = /\/prospectos\/?$/.test(pathname);
  // La ficha de una persona va sin las pestañas de la lista: su cabecera ya lleva
  // la vuelta y sus propias pestañas (Todo, Notas, Llamadas…).
  const enUnaFicha = /\/prospectos\/\d+/.test(pathname);
  const [hueco, setHueco] = useState<HTMLElement | null>(null);
  return (
    <HuecoPestanas.Provider value={enLaLista ? hueco : null}>
      <div className="flex flex-col h-full">
        {!enUnaFicha && <SubNav
          tabs={enLaLista ? TABS.slice(1) : TABS}
          sectionLabel="Prospectos"
          sectionIcon={Users}
          hueco={enLaLista ? setHueco : undefined}
          // Rediseño #1441: las pestañas de la entrada Prospectos del menú (Proceso
          // comercial, Convocatorias…). En la lista, la suya la pone la pantalla.
          conMenu
          omitir={enLaLista ? ['/prospectos'] : []}
        />}
        <div className="flex-1 overflow-y-auto">
          <Outlet />
        </div>
      </div>
    </HuecoPestanas.Provider>
  );
}
