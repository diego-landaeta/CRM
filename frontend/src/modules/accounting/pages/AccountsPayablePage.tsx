import { lazy, Suspense, useEffect, useState } from 'react';
import { payableApi } from '../api/payable.api';
import { useProjectContext } from '@/contexts/ProjectContext';
import PageHeader from '@/shared/components/ui/PageHeader';
// El recorrido guiado de la pantalla (#941): señala, paso a paso, cada parte.
import VerRecorrido from '@/shared/components/ui/VerRecorrido';
import EmptyState from '@/shared/components/ui/EmptyState';
import SkeletonTable from '@/shared/components/ui/SkeletonTable';
import { toast } from '@/shared/hooks/useToast';
import { formatDate } from '@/shared/lib/format';
import {
  CurrencyEur,
  WarningCircle,
  Receipt,
  Plus,
  Trash,
} from '@phosphor-icons/react';
import { ambitoComoObjeto } from '@/shared/lib/ambitoInforme';
import { Button } from '@/shared/components/ui/button';
import Chip from '@/shared/components/ui/Chip';
import { Pantalla } from '@/shared/components/ui/Seccion';
import { FranjaCifras, CifraFranja } from '@/shared/components/ui/FranjaCifras';
import { Tabla, Th, Td, Fila } from '@/shared/components/ui/Tabla';

const ConfirmDialog = lazy(() => import('@/shared/components/ui/ConfirmDialog'));
const PayableDialog = lazy(() => import('../components/PayableDialog'));
const PaymentDialog = lazy(() => import('../components/PaymentDialog'));

const ESTADOS = [
  { v: '', label: 'Todas' },
  { v: 'pendiente', label: 'Pendientes' },
  { v: 'parcial', label: 'Parciales' },
  { v: 'pagado', label: 'Pagadas' },
  { v: 'cancelado', label: 'Canceladas' },
];

function fmt(n) {
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n || 0));
}

export default function AccountsPayablePage() {
  const { activeProject, activeIssuerId } = useProjectContext();
  const [items, setItems] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filterEstado, setFilterEstado] = useState('');
  const [rango, setRango] = useState({ from: '', to: '' });
  const [dialog, setDialog] = useState(null); // 'new' | { type: 'pay', payable }
  const [pendingDelete, setPendingDelete] = useState(null);
  const projId = activeProject?.id;

  async function load() {
    setLoading(true);
    try {
      const ambito = ambitoComoObjeto({ activeIssuerId, activeProject });
      const params: Record<string, string | number> = { ...ambito };
      if (filterEstado) params.estado = filterEstado;
      if (rango.from) params.from = rango.from;
      if (rango.to) params.to = rango.to;
      // Las tarjetas de arriba respetan el mismo rango que el listado.
      const statsParams: Record<string, string | number> = { ...ambito };
      if (rango.from) statsParams.from = rango.from;
      if (rango.to) statsParams.to = rango.to;
      const [listRes, statsRes] = await Promise.all([
        payableApi.list(params),
        payableApi.stats(statsParams),
      ]);
      if (listRes.success) setItems(listRes.data);
      if (statsRes.success) setStats(statsRes.data);
    } catch (err) {
      toast({ title: 'Error cargando', description: err.message, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load();   }, [projId, activeIssuerId, filterEstado, rango.from, rango.to]);

  function handleDelete(id) { setPendingDelete(id); }
  async function doDelete() {
    try {
      await payableApi.remove(pendingDelete);
      toast({ title: 'Eliminada' });
      load();
    } catch (err) { toast({ title: 'Error', description: err.message, variant: 'destructive' }); }
    finally { setPendingDelete(null); }
  }

  // Rediseño #1441: de borde a borde, cifras en franja, filtros en chips y la tabla de todas.
  const campo = 'h-8 rounded-[7px] border border-border bg-card px-2.5 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40';
  const tonoEstado = (estado) => (
    estado === 'pagado' ? 'bg-success-soft text-success-soft-foreground'
      : estado === 'cancelado' ? 'bg-muted text-muted-foreground'
        : 'bg-warning-soft text-warning-soft-foreground'
  );
  const estadoDe = (estado) => (
    <span className={`inline-flex h-[22px] items-center rounded-[6px] px-2 text-[12px] font-medium ${tonoEstado(estado)}`}>{estado}</span>
  );
  const accionesDe = (r) => (
    <div className="flex items-center justify-end gap-1">
      {r.estado !== 'pagado' && r.estado !== 'cancelado' && (
        <button
          onClick={() => setDialog({ type: 'pay', payable: r })}
          aria-label="Registrar pago"
          title="Registrar pago"
          className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          <CurrencyEur size={16} />
        </button>
      )}
      <button
        onClick={() => handleDelete(r.id)}
        aria-label="Eliminar factura"
        title="Eliminar"
        className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-destructive-soft hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <Trash size={16} />
      </button>
    </div>
  );

  return (
    /* Margen de scroll en lo que señala el recorrido (#941): lo pone Pantalla;
       en el móvil, más, que la cabecera ocupa más. */
    <Pantalla className="max-sm:[&_[data-recorrido]]:scroll-mt-64">
      <PageHeader
        title="Cuentas por pagar"
        subtitle={`${activeProject ? activeProject.nombre + ' — ' : ''}Facturas y deudas con proveedores`}
        actions={<>
          <VerRecorrido id="por-pagar" listo={!loading} />
          <Button data-recorrido="pagar-nueva" onClick={() => setDialog('new')} aria-label="Nueva factura">
            <Plus size={16} aria-hidden="true" /> <span className="hidden sm:inline">Nueva factura</span>
          </Button>
        </>}
      />

      {stats && (
        <div data-recorrido="pagar-tarjetas">
          <FranjaCifras etiqueta="Las cuentas por pagar">
            <CifraFranja titulo="Facturado" cifra={fmt(stats.total_facturado)} />
            <CifraFranja titulo="Pagado" cifra={fmt(stats.total_pagado)} />
            <CifraFranja titulo="Pendiente" cifra={fmt(stats.total_pendiente)} />
            <CifraFranja titulo="Vencidas"
              cifra={<span className={stats.vencidas > 0 ? 'text-destructive' : undefined}>{stats.vencidas}</span>} />
          </FranjaCifras>
        </div>
      )}

      <div data-recorrido="pagar-filtros" className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2.5 lg:px-6">
        {ESTADOS.map(e => (
          <Chip key={e.v} activo={filterEstado === e.v} aria-pressed={filterEstado === e.v} onClick={() => setFilterEstado(e.v)}>
            {e.label}
          </Chip>
        ))}
        <span className="mx-1 hidden h-5 w-px bg-border sm:block" aria-hidden="true" />
        <label className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
          Desde
          <input type="date" value={rango.from} onChange={(e) => setRango((v) => ({ ...v, from: e.target.value }))} className={campo} />
        </label>
        <label className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
          Hasta
          <input type="date" value={rango.to} onChange={(e) => setRango((v) => ({ ...v, to: e.target.value }))} className={campo} />
        </label>
        {(rango.from || rango.to) && (
          <button type="button" onClick={() => setRango({ from: '', to: '' })}
            className="whitespace-nowrap text-[13px] font-medium text-primary hover:underline">Quitar fechas</button>
        )}
      </div>

      {loading ? (
        <div className="px-4 py-4 lg:px-6">
          <SkeletonTable rows={5} columns={8} className="border-0" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon={Receipt} title="Sin facturas" description="No hay cuentas por pagar registradas" />
      ) : (
        /* La tabla (PC) y las filas (móvil) juntas: lo que señala el recorrido. */
        <div data-recorrido="pagar-lista">
          <div className="hidden md:block">
            <Tabla className="tabla-cifras">
              <thead>
                <tr>
                  <Th>Proveedor</Th>
                  <Th>Concepto</Th>
                  <Th>Categoría</Th>
                  <Th numero>Total</Th>
                  <Th numero>Pagado</Th>
                  <Th numero>Pendiente</Th>
                  <Th>Vence</Th>
                  <Th>Estado</Th>
                  <Th><span className="sr-only">Acciones</span></Th>
                </tr>
              </thead>
              <tbody>
                {items.map(r => (
                  <Fila key={r.id}>
                    <Td className="h-12">
                      <div className="font-medium">{r.proveedor}</div>
                      {r.proyecto_nombre && <div className="text-[12px] text-tenue">{r.proyecto_nombre}</div>}
                    </Td>
                    <Td>{r.concepto}</Td>
                    <Td className="text-muted-foreground">{r.categoria}</Td>
                    <Td numero>{fmt(r.importe_total)}</Td>
                    <Td numero className="text-muted-foreground">{fmt(r.importe_pagado)}</Td>
                    <Td numero className="font-semibold">{fmt(r.importe_pendiente)}</Td>
                    <Td>
                      {r.fecha_compromiso_pago ? (
                        <span className={r.vencido ? 'font-medium text-destructive' : ''}>
                          {r.vencido && <WarningCircle size={12} weight="fill" className="mr-1 inline" />}
                          {formatDate(r.fecha_compromiso_pago)}
                        </span>
                      ) : <span className="text-tenue">—</span>}
                    </Td>
                    <Td>{estadoDe(r.estado)}</Td>
                    <Td className="text-right">{accionesDe(r)}</Td>
                  </Fila>
                ))}
              </tbody>
            </Tabla>
          </div>

          {/* Móvil: una fila por factura, de borde a borde */}
          <ul className="md:hidden">
            {items.map(r => (
              <li key={r.id} className="border-b border-border/60 px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{r.proveedor}</div>
                    <div className="truncate text-[12.5px] text-muted-foreground">{r.concepto} · {r.categoria}</div>
                  </div>
                  <span className="flex-shrink-0 text-right">
                    <span className="block text-sm font-semibold tabular-nums">{fmt(r.importe_pendiente)}</span>
                    <span className="block text-[12px] text-tenue tabular-nums">de {fmt(r.importe_total)}</span>
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[12.5px]">
                  <div className="flex min-w-0 items-center gap-2 text-muted-foreground">
                    {estadoDe(r.estado)}
                    {r.fecha_compromiso_pago && (
                      <span className={r.vencido ? 'font-medium text-destructive' : ''}>
                        {r.vencido && <WarningCircle size={12} weight="fill" className="mr-0.5 inline" />}
                        Vence {formatDate(r.fecha_compromiso_pago)}
                      </span>
                    )}
                  </div>
                  {accionesDe(r)}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Suspense fallback={null}>
        {dialog === 'new' && <PayableDialog projectId={projId} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); load(); }} />}
        {dialog?.type === 'pay' && <PaymentDialog payable={dialog.payable} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); load(); }} />}
      </Suspense>
      {pendingDelete !== null && (
        <Suspense fallback={null}>
          <ConfirmDialog
            open={pendingDelete !== null}
            title="¿Eliminar factura?"
            message="Este registro será eliminado permanentemente."
            tone="destructive"
            confirmLabel="Eliminar"
            onConfirm={doDelete}
            onCancel={() => setPendingDelete(null)}
          />
        </Suspense>
      )}
    </Pantalla>
  );
}
