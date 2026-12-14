import { useState, useEffect, useMemo } from 'react';
import { useProjectContext } from '@/contexts/ProjectContext';
import client from '@/shared/api/client';
import { toast } from '@/shared/hooks/useToast';
import PageHeader from '@/shared/components/ui/PageHeader';
import SkeletonTable from '@/shared/components/ui/SkeletonTable';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { formatNumber, formatDate } from '@/shared/lib/format';
import { soloFecha } from '@/shared/lib/fechas';
import { ponerAmbito } from '@/shared/lib/ambitoInforme';
// El recorrido guiado de la pantalla (#941): señala, paso a paso, cada parte.
import VerRecorrido from '@/shared/components/ui/VerRecorrido';
import { Button } from '@/shared/components/ui/button';
import { Pantalla, Seccion } from '@/shared/components/ui/Seccion';
import { FranjaCifras, CifraFranja } from '@/shared/components/ui/FranjaCifras';
import { Tabla, Th, Td, Fila } from '@/shared/components/ui/Tabla';

type TipoPago = 'pago_completo' | 'abono_parcial' | string;

interface Conversion {
  id: number;
  lead_nombre?: string | null;
  lead?: string | null;
  producto_contratado?: string | null;
  importe_total: number | string;
  tipo_pago?: TipoPago | null;
  fecha_conversion: string;
}

interface MonthlyPoint {
  mes: string;
  ingresos: number;
}

const TIPO_STYLES: Record<string, string> = {
  pago_completo: 'bg-success-soft text-success-soft-foreground',
  abono_parcial: 'bg-warning-soft text-warning-soft-foreground',
};

function fmt(n: number | string | null | undefined): string {
  return formatNumber(n);
}

// Las fechas de venta llegan como DATE («2026-10-12»): `new Date()` las lee
// en UTC y en Latinoamérica salían un día antes (#693). `formatDate` lee el día
// tal cual y, si trae hora, la respeta.
function fmtDate(d: string | null | undefined): string {
  if (!d) return '—';
  return formatDate(d);
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ value: number }>;
  label?: string;
}

function CustomTooltip({ active, payload, label }: CustomTooltipProps) {
  if (!active || !payload?.length) return null;
  return (
        <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground shadow-lg">
      {label}: <span className="text-success">{fmt(payload[0].value)} €</span>
     </div>
  );
}

export default function RevenuePage() {
  const { activeProject, activeIssuerId } = useProjectContext();
  const [conversions, setConversions] = useState<Conversion[]>([]);
  const [loading, setLoading] = useState(true);
  // El servidor no ha respondido: el aviso se va solo y la pantalla decía «no hay» (QA de la #1413).
  const [fallo, setFallo] = useState(false);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    if (!activeProject?.id && !activeIssuerId) return;
    setLoading(true);
    setFallo(false);
    // Con una EMPRESA puesta van sus campus; `/conversions` ya sabia recibirlos.
    const p = ponerAmbito(new URLSearchParams({ limit: '100' }), { activeIssuerId, activeProject });
    client.get(`/conversions?${p.toString()}`)
      .then(res => { if (res.success) setConversions((res.data as Conversion[]) || []); })
      .catch(() => { setFallo(true); setConversions([]); toast({ title: 'Error al cargar conversiones', variant: 'destructive' }); })
      .finally(() => setLoading(false));
  }, [activeProject?.id, activeIssuerId, intento]);

  const stats = useMemo(() => {
    const now = new Date();
    const mesActual = now.getMonth();
    const anioActual = now.getFullYear();
    const estesMes = conversions.filter(c => {
      // Una venta del día 1 contaba en el mes anterior en Latinoamérica (#693).
      const d = soloFecha(c.fecha_conversion);
      if (!d) return false;
      return d.getMonth() === mesActual && d.getFullYear() === anioActual;
    });
    const ingresosMes = estesMes.reduce((s, c) => s + Number(c.importe_total || 0), 0);
    const convertidoMes = estesMes.length;
    const ticketMedio = convertidoMes > 0 ? ingresosMes / convertidoMes : 0;
    return { ingresosMes, convertidoMes, ticketMedio };
  }, [conversions]);

  const monthly = useMemo<MonthlyPoint[]>(() => {
    const map: Record<string, MonthlyPoint> = {};
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = d.toLocaleDateString('es-ES', { month: 'short', year: '2-digit' });
      map[key] = { mes: key, ingresos: 0 };
    }
    conversions.forEach(c => {
      const d = soloFecha(c.fecha_conversion);
      if (!d) return;
      const key = d.toLocaleDateString('es-ES', { month: 'short', year: '2-digit' });
      if (map[key]) map[key].ingresos += Number(c.importe_total || 0);
    });
    return Object.values(map);
  }, [conversions]);

  const recent = conversions.slice(0, 20);

  const tipoDe = (c, corto = false) => (
    <span className={`inline-flex h-[22px] items-center rounded-[6px] px-2 text-[12px] font-medium ${TIPO_STYLES[c.tipo_pago] || 'bg-muted text-muted-foreground'}`}>
      {c.tipo_pago === 'pago_completo' ? 'Completo' : corto || c.tipo_pago === 'abono_parcial' ? 'Parcial' : c.tipo_pago || '—'}
    </span>
  );

  return (
    /* Rediseño #1441: de borde a borde, cifras en franja y la tabla de todas.
       Margen de scroll del recorrido (#941): lo pone Pantalla; en el móvil, más. */
    <Pantalla className="max-sm:[&_[data-recorrido]]:scroll-mt-64">
      <PageHeader
        // «Conversiones», como su pestaña (#1390): decía «Ingresos», que es otra
        // pantalla de Finanzas.
        title="Conversiones"
        subtitle={`Las ventas cerradas, sus pagos y la evolución${activeProject?.nombre ? ' — ' + activeProject.nombre : ''}`}
        actions={<VerRecorrido id="conversiones" listo={!loading} />}
      />

      <div data-recorrido="conversiones-tarjetas">
        <FranjaCifras etiqueta="Las conversiones del mes">
          <CifraFranja titulo="Ingresos del mes" cifra={`${fmt(stats.ingresosMes)} €`} detalle="Este mes" />
          <CifraFranja titulo="Conversiones del mes" cifra={stats.convertidoMes} />
          <CifraFranja titulo="Ticket medio" cifra={`${fmt(stats.ticketMedio)} €`} />
        </FranjaCifras>
      </div>

      <Seccion titulo="Evolución de ingresos" detalle="Últimos 6 meses" data-recorrido="conversiones-evolucion">
        <ResponsiveContainer width="100%" height={240}>
          <AreaChart data={monthly}>
            <defs>
              <linearGradient id="colorIngresos" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="hsl(var(--success))" stopOpacity={0.15} />
                <stop offset="95%" stopColor="hsl(var(--success))" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
            <XAxis dataKey="mes" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }} />
            <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v) => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v} />
            <Tooltip content={<CustomTooltip />} />
            <Area type="monotone" dataKey="ingresos" stroke="hsl(var(--success))" strokeWidth={2} fill="url(#colorIngresos)" />
          </AreaChart>
        </ResponsiveContainer>
      </Seccion>

      <Seccion titulo="Conversiones recientes" detalle="Últimos pagos registrados" data-recorrido="conversiones-lista" sinRelleno>
        {loading ? (
          <div className="px-4 pb-4 lg:px-6"><SkeletonTable rows={4} columns={5} className="border-0 rounded-none" /></div>
        ) : fallo ? (
          <div className="px-4 py-10 text-center lg:px-6">
            <p className="text-sm font-semibold">No se han podido cargar las conversiones</p>
            <p className="mt-1 text-[13px] text-muted-foreground">No es que no haya: el servidor no ha respondido. Vuelve a intentarlo.</p>
            <Button variant="outline" className="mt-3" onClick={() => setIntento((n) => n + 1)}>Reintentar</Button>
          </div>
        ) : recent.length === 0 ? (
          <p className="px-4 py-10 text-center text-[13px] text-muted-foreground lg:px-6">No hay conversiones para este proyecto aun.</p>
        ) : (
          <>
            <div className="hidden md:block">
              <Tabla>
                <thead>
                  <tr>
                    <Th>Persona</Th>
                    <Th>Producto</Th>
                    <Th numero>Monto</Th>
                    <Th>Tipo</Th>
                    <Th>Fecha</Th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((c) => (
                    <Fila key={c.id}>
                      <Td className="font-medium">{c.lead_nombre || c.lead || '—'}</Td>
                      <Td className="text-muted-foreground">{c.producto_contratado || '—'}</Td>
                      <Td numero className="font-semibold">{fmt(c.importe_total)} &euro;</Td>
                      <Td>{tipoDe(c)}</Td>
                      <Td className="text-muted-foreground">{fmtDate(c.fecha_conversion)}</Td>
                    </Fila>
                  ))}
                </tbody>
              </Tabla>
            </div>
            <ul className="md:hidden">
              {recent.map((c) => (
                <li key={c.id} className="border-b border-border/60 px-4 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate text-sm font-medium">{c.lead_nombre || '—'}</span>
                    <span className="flex-shrink-0 text-sm font-semibold tabular-nums">{fmt(c.importe_total)} &euro;</span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-[12.5px] text-muted-foreground">
                    <span className="min-w-0 truncate">{c.producto_contratado || '—'}</span>
                    <span className="ml-auto flex flex-shrink-0 items-center gap-2">{tipoDe(c, true)}<span className="text-tenue">{fmtDate(c.fecha_conversion)}</span></span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Seccion>
    </Pantalla>
  );
}
