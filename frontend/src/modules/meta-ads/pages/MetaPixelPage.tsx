import { useCampusDeLaPantalla } from '@/shared/hooks/useCampusDeLaPantalla';
import ElegirCampus from '@/shared/components/ui/ElegirCampus';
import PageHeader from '@/shared/components/ui/PageHeader';
import { Pantalla } from '@/shared/components/ui/Seccion';
import usePermission from '@/shared/hooks/usePermission';
import ComprasMetaPanel from '@/modules/compras-meta/components/ComprasMetaPanel';

/** Anuncios › Píxel y compras: el píxel del campus y las compras cobradas que se le mandan. */
export default function MetaPixelPage() {
  const campus = useCampusDeLaPantalla();
  const { can } = usePermission();
  if (!can('compras_meta.gestionar')) return <p className="p-6 text-sm text-muted-foreground">El píxel y el envío de compras los lleva la administración.</p>;
  return (
    <Pantalla>
      <PageHeader title="Píxel y compras" subtitle="Las ventas cobradas, de vuelta a Meta" />
      {!campus.fijo && (
        <div className="space-y-3 border-b border-border p-4 lg:px-6">
          <ElegirCampus campus={campus} que="su píxel" />
          {!campus.id && <p className="text-sm text-muted-foreground">Elige un campus: cada uno tiene su píxel.</p>}
        </div>
      )}
      {campus.id && <div className="border-b border-border bg-card px-4 pb-4 lg:px-6"><ComprasMetaPanel key={campus.id} projectId={campus.id} /></div>}
    </Pantalla>
  );
}
