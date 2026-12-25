import { Outlet } from 'react-router-dom';
import { WebhooksLogo } from '@phosphor-icons/react';
import SubNav from '@/shared/components/ui/SubNav';
import { useProjectContext } from '@/contexts/ProjectContext';
import { tipoDelMenu } from '@/shared/lib/proyectosIA';
import { pestanasDe } from '../lib/pestanas';

/*
  Conexión › Webhooks (#690): un solo apartado para todos. El Resumen los reúne
  por función; las otras pestañas son las pantallas de siempre, que estaban
  sueltas en Captación (Webhooks y Make) y en Conexión (transferencias). Sus
  direcciones viejas redirigen aquí (App.jsx). SubNav esconde la pestaña que no
  se puede abrir, con el permiso de `SIN_ENTRADA` en el Sidebar; las pestañas y
  su módulo, en ../lib/pestanas.
*/
export default function WebhooksLayout() {
  const { activeProject } = useProjectContext() as {
    activeProject: { modules?: Record<string, boolean> | null; type?: string | null } | null;
  };
  // El tipo, con la MISMA regla que el menú y el buscador (`tipoDelMenu` del
  // proyecto de arriba): las pestañas de Captación salen donde salía su sección.
  // Con una empresa o «Todos» (`type: 'multi'`), salen, como salía Captación.
  const tipo = tipoDelMenu(activeProject?.type);
  return (
    <div className="flex flex-col h-full">
      <SubNav tabs={pestanasDe(activeProject?.modules, tipo)} sectionLabel="Webhooks" sectionIcon={WebhooksLogo} />
      <div className="-mx-4 -mt-4 -mb-4 flex-1 overflow-y-auto px-4 pb-4 pt-4 lg:-mx-6 lg:-mt-5 lg:-mb-6 lg:px-6 lg:pb-6 lg:pt-5">
        <Outlet />
      </div>
    </div>
  );
}
