import { useEffect, useState, useCallback } from 'react';
import { Flag, CheckCircle, X, ArrowSquareOut } from '@phosphor-icons/react';
import { useNavigate } from 'react-router-dom';
import client from '@/shared/api/client';
import { toast } from '@/shared/hooks/useToast';
import { useAuth } from '@/contexts/AuthContext';
import usePermission from '@/shared/hooks/usePermission';
import { Button } from '@/shared/components/ui/button';

interface SpamReport {
  id: number;
  lead_id: number;
  motivo: string | null;
  status: string;
  created_at: string;
  lead_nombre: string;
  lead_email: string;
  lead_telefono: string | null;
  proyecto_nombre: string;
  proyecto_slug: string;
  reportado_por_nombre: string;
  reportado_por_email: string;
}

// Lista de reportes de spam pendientes. Solo visible al superadmin.
// Cada reporte se puede confirmar (soft-delete el lead) o descartar.
export default function SpamReportsSection() {
  // Lo que dice el servidor (#423): sale si salía antes Y tiene el permiso.
  const { can } = usePermission();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [reports, setReports] = useState<SpamReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [resolvingId, setResolvingId] = useState<number | null>(null);

  const fetchReports = useCallback(async () => {
    setLoading(true);
    try {
      const res = await client.get('/leads/spam-reports');
      if (res.success) setReports(res.data || []);
    } catch (err: any) {
      // 403 si no es superadmin; lo absorbemos
      if (err?.status !== 403) toast({ title: 'Error', description: err?.message, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'superadmin' && can('leads.spam')) fetchReports();
  }, [user?.role, fetchReports]);

  if (user?.role !== 'superadmin' || !can('leads.spam')) return null;

  async function resolve(reportId: number, action: 'confirm' | 'dismiss') {
    setResolvingId(reportId);
    try {
      const res = await client.patch(`/leads/spam-reports/${reportId}`, { action });
      if (res.success) {
        toast({
          title: action === 'confirm' ? 'Confirmado como spam' : 'Reporte descartado',
          description: action === 'confirm' ? 'El lead ha sido eliminado.' : 'El lead sigue activo.',
        });
        setReports((prev) => prev.filter((r) => r.id !== reportId));
      }
    } catch (err: any) {
      toast({ title: 'Error', description: err?.data?.error || err?.message, variant: 'destructive' });
    } finally {
      setResolvingId(null);
    }
  }

  if (loading) {
    return <div className="border-b border-border px-4 py-3 text-sm text-muted-foreground lg:px-6">Cargando reportes…</div>;
  }

  return (
    // Rediseño #1441: una sección de borde a borde; cada reporte, una fila.
    <section className="border-b border-border bg-card">
      <div className="flex items-center gap-2.5 px-4 pb-2 pt-3.5 lg:px-6">
        <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-[7px] bg-warning-soft text-warning-soft-foreground">
          <Flag size={15} weight="duotone" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">Reportes de spam pendientes</h2>
          <p className="text-[12.5px] text-muted-foreground">
            {reports.length === 0 ? 'No hay reportes pendientes de revisar' : `${reports.length} reporte${reports.length !== 1 ? 's' : ''} esperando tu decisión`}
          </p>
        </div>
      </div>

      {reports.length === 0 ? (
        <p className="px-4 pb-4 text-[13px] text-muted-foreground italic lg:px-6">Todo limpio. Cuando una gestora reporte un lead como spam aparecerá aquí.</p>
      ) : (
        <div className="divide-y divide-border/60 border-t border-border/60">
          {reports.map((r) => (
            <div key={r.id} className="px-4 py-3 transition-colors hover:bg-muted/40 lg:px-6">
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <button
                      onClick={() => navigate(`/prospectos/${r.lead_id}`)}
                      className="font-semibold text-sm hover:text-primary inline-flex items-center gap-1"
                    >
                      {r.lead_nombre}
                      <ArrowSquareOut size={11} weight="bold" />
                    </button>
                    <span className="inline-flex h-[20px] items-center rounded-[6px] bg-muted px-1.5 text-[12px] text-muted-foreground">{r.proyecto_nombre}</span>
                  </div>
                  <p className="text-xs text-muted-foreground truncate">
                    {r.lead_email || '(sin email)'} {r.lead_telefono ? `· ${r.lead_telefono}` : ''}
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Reportado por <strong className="text-foreground">{r.reportado_por_nombre}</strong> el {new Date(r.created_at).toLocaleString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </p>
                  {r.motivo && (
                    <p className="text-xs mt-1.5 p-2 rounded bg-muted/50 italic">"{r.motivo}"</p>
                  )}
                </div>
                <div className="flex flex-col gap-1.5 flex-shrink-0">
                  <Button
                    variant="destructive" size="sm"
                    onClick={() => resolve(r.id, 'confirm')}
                    disabled={resolvingId === r.id}
                    title="Confirmar — elimina el lead como spam"
                  >
                    <CheckCircle size={12} weight="bold" aria-hidden="true" />
                    Confirmar
                  </Button>
                  <Button
                    variant="outline" size="sm"
                    onClick={() => resolve(r.id, 'dismiss')}
                    disabled={resolvingId === r.id}
                    title="Descartar — el lead sigue activo"
                  >
                    <X size={12} weight="bold" aria-hidden="true" />
                    Descartar
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
