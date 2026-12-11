import { Outlet } from 'react-router-dom';
import { Globe, ListBullets } from '@phosphor-icons/react';
import SubNav from '@/shared/components/ui/SubNav';

// Webhooks y Make eran pestañas de aquí; desde la #690 viven en Conexión ›
// Webhooks, con todos los demás (sus direcciones viejas redirigen allí).
const TABS = [
  { label: 'Formularios', to: '/captacion', icon: ListBullets },
];

export default function CaptacionLayout() {
  return (
    <div className="flex flex-col h-full">
      {/* `conMenu` (#1441): las pestañas de la entrada del menú (Formularios y web). */}
      <SubNav tabs={TABS} sectionLabel="Captación" sectionIcon={Globe} conMenu />
      {/* La caja que desplaza llega a los bordes y devuelve el relleno: así no recorta lo
          que la pantalla saca hasta el borde con márgenes negativos (#1441). */}
      <div className="-mx-4 -mt-4 flex-1 overflow-y-auto px-4 pt-4 lg:-mx-6 lg:-mt-5 lg:px-6 lg:pt-5">
        <Outlet />
      </div>
    </div>
  );
}
