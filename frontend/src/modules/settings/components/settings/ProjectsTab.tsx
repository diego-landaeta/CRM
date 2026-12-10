import { useState, useEffect } from 'react';
import { Plus, Gear } from '@phosphor-icons/react';
import { useAuth } from '@/contexts/AuthContext';
import client from '@/shared/api/client';
import SkeletonTable from '@/shared/components/ui/SkeletonTable';
import ProjectSettingsDialog from '../ProjectSettingsDialog';
import ProjectDialog from './ProjectDialog';
import { lista } from '@/shared/lib/lista';
import { ProjectAvatar } from '@/shared/components/ui/ProjectAvatar';
import usePermission from '@/shared/hooks/usePermission';
import { Button } from '@/shared/components/ui/button';
import { Badge } from '@/shared/components/ui/badge';
import { CabeceraAjuste, FilaAjuste } from './FilaAjuste';

export default function ProjectsTab() {
  const { user, refreshUser } = useAuth();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [configProject, setConfigProject] = useState(null);

  // Lo que dice el servidor (#423): sale si salía antes Y tiene el permiso.
  const { can } = usePermission();
  const canCreate = user?.role === 'superadmin' && can('projects.create');

  async function load() {
    setLoading(true);
    try {
      const res = await client.get('/projects');
      if (res.success) setProjects(lista(res.data));
      // Refresca AuthContext.projects para que el sidebar incluya proyectos nuevos
      refreshUser?.();
    } finally { setLoading(false); }
  }

  useEffect(() => { load(); }, []);

  return (
    <div>
      <CabeceraAjuste
        titulo="Proyectos"
        descripcion="Campus y empresas del CRM"
        acciones={canCreate && (
          <Button onClick={() => { setEditing(null); setDialogOpen(true); }}>
            <Plus size={14} weight="bold" /> <span className="hidden sm:inline">Nuevo proyecto</span><span className="sm:hidden">Nuevo</span>
          </Button>
        )}
      />

      {loading ? (
        <SkeletonTable rows={3} columns={1} />
      ) : (
        <div className="space-y-3.5">
          {projects.map((p) => (
            <FilaAjuste
              key={p.id}
              avatar={<ProjectAvatar project={p} size="tile" soloIniciales />}
              titulo={p.nombre}
              detalle={<>
                <span className="font-mono">/{p.slug}</span> · {p.producto_label_plural || 'Productos'} · Alerta {p.dias_alerta_inactividad}d
              </>}
            >
              <Badge variant={p.type === 'ia' ? 'secondary' : 'default'}>{p.type}</Badge>
              <Badge variant={p.active ? 'exito' : 'destructive'}>{p.active ? 'activo' : 'inactivo'}</Badge>
              {canCreate && (
                <Button variant="outline" size="sm" onClick={() => setConfigProject(p)} title="Gestión completa del proyecto">
                  <Gear size={13} /> Configurar
                </Button>
              )}
            </FilaAjuste>
          ))}
          {projects.length === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">No hay proyectos</p>
          )}
        </div>
      )}

      <ProjectDialog
        open={dialogOpen}
        onClose={() => { setDialogOpen(false); setEditing(null); }}
        existing={editing}
        onSaved={load}
      />

      {configProject && (
        <ProjectSettingsDialog
          project={configProject}
          onClose={() => setConfigProject(null)}
          onSaved={load}
        />
      )}
    </div>
  );
}
