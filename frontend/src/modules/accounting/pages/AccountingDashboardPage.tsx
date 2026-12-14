import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { accountingApi } from '../api/accounting.api';
import client from '@/shared/api/client';
import { useProjectContext } from '@/contexts/ProjectContext';
import { toast } from '@/shared/hooks/useToast';
import useUrlFilters from '@/shared/hooks/useUrlFilters';
import PageHeader from '@/shared/components/ui/PageHeader';
import { Button } from '@/shared/components/ui/button';
import { Pantalla, Seccion, SeccionesLadoALado } from '@/shared/components/ui/Seccion';
import { FranjaCifras, CifraFranja } from '@/shared/components/ui/FranjaCifras';
import { Tabla, Th, Td, Fila } from '@/shared/components/ui/Tabla';
import EmptyState from '@/shared/components/ui/EmptyState';
import { useStripeMonitor } from '@/modules/ia-dashboard/hooks/useStripeMonitor';
import PorQueSeVan from '@/modules/ia-dashboard/components/PorQueSeVan';
import {
  CurrencyEur,
  WarningCircle,
  Receipt,
  ArrowRight,
  Plus,
} from '@phosphor-icons/react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line, CartesianGrid, Legend } from 'recharts';
import { formatDate } from '@/shared/lib/format';
import { ponerAmbito, ambitoComoObjeto } from '@/shared/lib/ambitoInforme';
import { esProyectoIA } from '@/shared/lib/proyectosIA';
// El recorrido guiado de la pantalla (#941): señala, paso a paso, cada parte.
import VerRecorrido from '@/shared/components/ui/VerRecorrido';
import { hoyEnMadrid } from '@/shared/lib/fechas';

function fmt(n) {
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n || 0));
}


// Defaults para filtros persistidos en URL (refresh-safe + compartible)
// 1 de enero del año de Madrid, escrito tal cual: `new Date(año, 0, 1).toISOString()` en
// España daba el 31/12 del año anterior (medianoche local = 23:00 UTC). CRM#1449.
const DEFAULT_FROM = `${hoyEnMadrid().slice(0, 4)}-01-01`;
const DEFAULT_TO = hoyEnMadrid();

export default function AccountingDashboardPage() {
  const navigate = useNavigate();
  const { activeProject, activeIssuerId } = useProjectContext();

  /**
   * En un proyecto IA este panel enseña MENOS (#44).
   *
   * Una suscripcion se cobra o no se cobra: no hay «por cobrar», ni
   * «vencido», ni una vendedora detras de cada alta. Y no se emite factura
   * por cada cobro de 4,90 EUR, asi que «Facturado» sale a cero siempre.
   *
   * Lo que si aplica se queda: lo cobrado, los gastos --que los hay, del
   * software de la propia app-- y el balance.
   */
  // Lo del #44, solo en pruebas (`shared/lib/proyectosIA`).
  const esIA = esProyectoIA(activeProject);

  /**
   * Y lo que SÍ tiene un proyecto IA, aqui mismo.
   *
   * Al quitar lo que no aplica, el panel se quedaba en tres numeros y dos
   * graficas. El hueco se llena con lo de su propio negocio --cuanto entra
   * al mes de forma recurrente, cuantos pagan, cuantos se dieron de alta y
   * cuantos se fueron-- que hasta ahora vivia en otra pantalla.
   *
   * Con esto sobra la pantalla «Resumen»: eran dos sitios contando lo mismo
   * del mismo proyecto, que es como se llega a que digan cifras distintas.
   */
  const { metrics: ia } = useStripeMonitor(esIA ? activeProject?.id : undefined);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useUrlFilters({ from: DEFAULT_FROM, to: DEFAULT_TO });
  const [vend, setVend] = useState([]);

  useEffect(() => {
    const p = new URLSearchParams();
    ponerAmbito(p, { activeIssuerId, activeProject });
    if (range.from) p.set('from', range.from);
    if (range.to) p.set('to', range.to);
    client.get(`/informes/ventas-vendedora?${p.toString()}`)
      .then((r) => setVend(r.success ? (r.data || []) : []))
      .catch(() => setVend([]));
  }, [activeProject?.id, activeIssuerId, range.from, range.to]);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const res = await accountingApi.dashboard({
          // Con una sociedad puesta, sus campus sumados; con un campus, ese.
          // Antes se mandaba `activeProject.id` a secas, que con «todos» vale
          // -1 y el servidor contestaba «Number must be greater than 0»: el
          // panel se quedaba en blanco con un aviso rojo.
          ...ambitoComoObjeto({ activeIssuerId, activeProject }),
          from: range.from,
          to: range.to,
        });
        if (res.success) setData(res.data);
      } catch (err) {
        toast({ title: 'Error cargando dashboard', description: err?.data?.error || err.message, variant: 'destructive' });
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [activeProject?.id, activeIssuerId, range.from, range.to]);

  if (loading) {
    return (
      <Pantalla>
        <PageHeader title="Contabilidad" subtitle="Cargando…" />
        <div className="h-[74px] animate-pulse border-b border-border bg-muted/40" aria-busy="true" aria-label="Cargando las cifras" />
      </Pantalla>
    );
  }

  if (!data) return null;

  const { ingresos, egresos, balance, cuentas_por_cobrar, trend } = data;
  // Quien lleva un equipo comercial (QA del 09/11/2026): el servidor le
  // recorta las cifras a ella y su equipo y no le manda egresos ni balance,
  // que son de la empresa. Aquí no se pintan, y se dice por qué.
  const soloAdmin: string[] = Array.isArray(data.solo_administracion) ? data.solo_administracion : [];
  const sinEgresos = soloAdmin.includes('egresos');

  // Merge trend ingresos + egresos
  // El backend manda los totales reales; el listado viene con LIMIT 50.
  const cxc = data.cuentas_por_cobrar_resumen || {
    num: cuentas_por_cobrar.length,
    total: cuentas_por_cobrar.reduce((s, r) => s + Number(r.importe_pendiente || 0), 0),
    num_vencido: 0,
    total_vencido: 0,
  };

  const mesesSet = new Set([...trend.ingresos.map(x => x.mes), ...trend.egresos.map(x => x.mes)]);
  const meses = Array.from(mesesSet).sort();
  const trendData = meses.map(m => ({
    mes: m.slice(5),
    ingresos: trend.ingresos.find(x => x.mes === m)?.total || 0,
    egresos: trend.egresos.find(x => x.mes === m)?.total || 0,
  }));

  // Rediseño #1441: de borde a borde, sin tarjetas. Las cifras en una franja,
  // cada bloque en su sección y las tablas con las medidas de todas.
  const campoFecha = 'h-8 rounded-[7px] border border-border bg-card px-2.5 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40';
  const ejes = { stroke: 'hsl(var(--muted-foreground))', fontSize: 11, tickLine: false, axisLine: false };
  const rejilla = 'hsl(var(--border))';
  const globo = { borderRadius: 7, border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))', fontSize: 12 };

  return (
    /* Margen de scroll en lo que señala el recorrido (#941): en el móvil las
       fechas y los botones de la cabecera ocupan más y la barra fija mide más. */
    <Pantalla className="max-sm:[&_[data-recorrido]]:scroll-mt-80">
      <PageHeader
        title="Contabilidad"
        subtitle={activeProject ? `${activeProject.nombre}` : 'Todos los proyectos'}
        actions={
          <>
            {/* En IA el panel es otro (MRR, altas y bajas): el recorrido es de Finanzas. */}
            {!esIA && <VerRecorrido id="finanzas-dashboard" />}
            <div data-recorrido="dashboard-fechas" className="flex items-center gap-2">
              <input
                type="date"
                value={range.from}
                onChange={e => setRange({ ...range, from: e.target.value })}
                aria-label="Fecha desde"
                className={campoFecha}
              />
              <span className="hidden text-[13px] text-tenue sm:inline">hasta</span>
              <input
                type="date"
                value={range.to}
                onChange={e => setRange({ ...range, to: e.target.value })}
                aria-label="Fecha hasta"
                className={campoFecha}
              />
            </div>
            {!sinEgresos && (
              <Button onClick={() => navigate('/finanzas/egresos')} aria-label="Nuevo egreso" className="whitespace-nowrap">
                <Plus size={16} aria-hidden="true" /> <span className="hidden sm:inline">Egreso</span>
              </Button>
            )}
          </>
        }
      />

      {sinEgresos && (
        <p className="border-b border-border/60 px-4 py-2 text-[13px] text-muted-foreground lg:px-6">
          Cifras de tu equipo comercial. Egresos y balance: solo para administración sin equipo.
        </p>
      )}

      <div data-recorrido="dashboard-tarjetas">
        <FranjaCifras etiqueta="Las cifras del periodo">
          <CifraFranja titulo="Ingresos cobrados" cifra={fmt(ingresos.total_cobrado)} />
          {!esIA && (<>
            <CifraFranja titulo="Facturado (emitido)" cifra={fmt(ingresos.total_emitido || 0)}
              detalle={ingresos.num_facturas ? `${ingresos.num_facturas} facturas` : null} />
            <CifraFranja titulo="Por cobrar" cifra={fmt(cxc.total)}
              detalle={cxc.num ? `${cxc.num} ventas` : null} />
            <CifraFranja titulo="Vencido"
              cifra={<span className={cxc.total_vencido > 0 ? 'text-destructive' : undefined}>{fmt(cxc.total_vencido)}</span>}
              detalle={cxc.num_vencido ? `${cxc.num_vencido} ventas` : null} />
          </>)}
          {!sinEgresos && (<>
            <CifraFranja titulo="Egresos" cifra={fmt(egresos.total)} />
            <CifraFranja titulo="Balance neto"
              cifra={<span className={balance < 0 ? 'text-destructive' : undefined}>{fmt(balance)}</span>} />
          </>)}
        </FranjaCifras>
      </div>

      {/* Lo recurrente: lo que de verdad define a una suscripcion. Solo
          cuando hay conexion con Stripe; sin clave no se pinta un cuadro de
          ceros, que es peor que no pintar nada. */}
      {esIA && ia && ia.mrr > 0 && (
        <FranjaCifras etiqueta="Las suscripciones">
          <CifraFranja titulo="MRR" cifra={fmt(ia.mrr)} />
          <CifraFranja titulo="Suscripciones activas" cifra={String(ia.activeSubs)} />
          <CifraFranja titulo="Altas del mes" cifra={String(ia.newSubs)} />
          <CifraFranja titulo="Bajas del mes" cifra={String(ia.cancelledSubs)} />
        </FranjaCifras>
      )}

      {esIA && (
        <div className="border-b border-border px-4 py-4 lg:px-6">
          <PorQueSeVan datos={ia?.porQueSeVan} comentarios={ia?.comentariosDeBaja} />
        </div>
      )}

      {/* Graficas */}
      <SeccionesLadoALado>
        <Seccion titulo="Evolución mensual (12 meses)" data-recorrido="dashboard-evolucion" className={sinEgresos ? 'lg:col-span-2' : undefined}>
          <ResponsiveContainer width="100%" height={220} minHeight={200}>
            <LineChart data={trendData} margin={{ top: 5, right: 12, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="2 4" stroke={rejilla} />
              <XAxis dataKey="mes" {...ejes} />
              <YAxis {...ejes} tickFormatter={(v) => v >= 1000 ? `${v/1000}k` : v} />
              <Tooltip formatter={(v) => fmt(v)} contentStyle={globo} />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
              <Line type="monotone" dataKey="ingresos" stroke="hsl(var(--success))" strokeWidth={2} name="Ingresos" dot={{ fill: 'hsl(var(--success))', r: 3 }} />
              {!sinEgresos && <Line type="monotone" dataKey="egresos" stroke="hsl(var(--destructive))" strokeWidth={2} name="Egresos" dot={{ fill: 'hsl(var(--destructive))', r: 3 }} />}
            </LineChart>
          </ResponsiveContainer>
        </Seccion>

        {!sinEgresos && (
          <Seccion titulo="Egresos por categoría" data-recorrido="dashboard-egresos-categoria">
            {egresos.por_categoria.length === 0 ? (
              <EmptyState icon={Receipt} title="Sin egresos" description="No hay gastos registrados en este período" />
            ) : (
              <ResponsiveContainer width="100%" height={220} minHeight={200}>
                <BarChart data={egresos.por_categoria} layout="vertical" margin={{ top: 5, right: 12, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="2 4" stroke={rejilla} horizontal={false} />
                  <XAxis type="number" {...ejes} tickFormatter={(v) => v >= 1000 ? `${v/1000}k` : v} />
                  <YAxis type="category" dataKey="categoria" {...ejes} fontSize={12} width={100} />
                  <Tooltip formatter={(v) => fmt(v)} cursor={{ fill: 'hsl(var(--muted))' }} contentStyle={globo} />
                  <Bar dataKey="total" fill="hsl(var(--destructive))" radius={[0, 4, 4, 0]} maxBarSize={20} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </Seccion>
        )}
      </SeccionesLadoALado>

      {/* Ventas por vendedora. En IA no hay: la gente se suscribe sola. */}
      {!esIA && (
        <Seccion titulo="Ventas por vendedora" data-recorrido="dashboard-vendedoras" sinRelleno={vend.length > 0}>
          {vend.length === 0 ? (
            <EmptyState icon={CurrencyEur} title="Sin ventas" description="No hay ventas en este período" />
          ) : (
            <Tabla className="tabla-cifras">
              <thead>
                <tr>
                  <Th>Vendedora</Th>
                  <Th numero>Ventas</Th>
                  <Th numero>Clientes</Th>
                  <Th numero>Cobrado</Th>
                  <Th numero>Pendiente</Th>
                </tr>
              </thead>
              <tbody>
                {vend.map((v) => (
                  <Fila key={v.vendedora}>
                    <Td className="font-medium">{v.vendedora}</Td>
                    <Td numero>{v.ventas}</Td>
                    <Td numero>{v.clientes}</Td>
                    <Td numero className="font-semibold">{fmt(v.cobrado)}</Td>
                    <Td numero className={Number(v.pendiente) > 0 ? 'text-warning' : 'text-muted-foreground'}>{fmt(v.pendiente)}</Td>
                  </Fila>
                ))}
              </tbody>
            </Tabla>
          )}
        </Seccion>
      )}

      {/* Cuentas por cobrar. Tampoco en IA: Stripe cobra o no cobra, no deja
          una deuda pendiente que perseguir. */}
      {!esIA && (
        <Seccion
          titulo={`Cuentas por cobrar (${cxc.num})`}
          data-recorrido="dashboard-por-cobrar"
          sinRelleno={cuentas_por_cobrar.length > 0}
          accion={cxc.num > 0 ? (
            <span className="text-muted-foreground">
              Total pendiente: <span className="font-semibold tabular-nums text-foreground">{fmt(cxc.total)}</span>
            </span>
          ) : null}
        >
          {cuentas_por_cobrar.length === 0 ? (
            <EmptyState icon={CurrencyEur} title="Todo cobrado" description="No hay cuentas pendientes en este momento" />
          ) : (
            <>
              {/* PC: la tabla */}
              <div className="hidden lg:block">
                <Tabla className="tabla-cifras">
                  <thead>
                    <tr>
                      <Th>Persona</Th>
                      <Th>Producto</Th>
                      <Th>Proyecto</Th>
                      <Th numero>Total</Th>
                      <Th numero>Pagado</Th>
                      <Th numero>Pendiente</Th>
                      <Th>Vence</Th>
                      <Th><span className="sr-only">Abrir</span></Th>
                    </tr>
                  </thead>
                  <tbody>
                    {cuentas_por_cobrar.map(r => (
                      <Fila key={r.id} className="cursor-pointer" onClick={() => navigate(`/prospectos/${r.lead_id}`)}>
                        <Td className="h-12">
                          <div className="font-medium">{r.lead_nombre}</div>
                          <div className="text-[12px] text-tenue">{r.lead_email}</div>
                        </Td>
                        <Td>{r.producto_contratado}</Td>
                        <Td className="text-muted-foreground">{r.proyecto_nombre}</Td>
                        <Td numero>{fmt(r.importe_total)}</Td>
                        <Td numero className="text-muted-foreground">{fmt(r.importe_pagado)}</Td>
                        <Td numero className="font-semibold">{fmt(r.importe_pendiente)}</Td>
                        <Td>
                          {r.fecha_compromiso_pago ? (
                            <span className={r.vencido ? 'font-medium text-destructive' : ''}>
                              {r.vencido && <WarningCircle size={12} weight="fill" className="mr-1 inline" />}
                              {formatDate(r.fecha_compromiso_pago)}
                            </span>
                          ) : (
                            <span className="text-tenue">Sin fecha</span>
                          )}
                        </Td>
                        <Td className="text-right">
                          <ArrowRight size={14} className="inline text-tenue" />
                        </Td>
                      </Fila>
                    ))}
                  </tbody>
                </Tabla>
              </div>

              {/* Móvil: una fila por persona, de borde a borde */}
              <ul className="lg:hidden">
                {cuentas_por_cobrar.map(r => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => navigate(`/prospectos/${r.lead_id}`)}
                      className="flex w-full items-center gap-3 border-b border-border/60 px-4 py-3 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{r.lead_nombre}</span>
                        <span className="block truncate text-[12.5px] text-muted-foreground">{r.producto_contratado} · {r.proyecto_nombre}</span>
                      </span>
                      <span className="flex-shrink-0 text-right">
                        <span className="block text-sm font-semibold tabular-nums">{fmt(r.importe_pendiente)}</span>
                        {r.fecha_compromiso_pago && (
                          <span className={`block text-[12px] ${r.vencido ? 'font-medium text-destructive' : 'text-tenue'}`}>
                            {r.vencido && <WarningCircle size={11} weight="fill" className="mr-0.5 inline" />}
                            Vence {formatDate(r.fecha_compromiso_pago)}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>

              {cxc.num > cuentas_por_cobrar.length && (
                <p className="px-4 py-3 text-[12.5px] text-muted-foreground lg:px-6">
                  Mostrando las {cuentas_por_cobrar.length} más próximas a vencer de {cxc.num}.{' '}
                  <button type="button" onClick={() => navigate('/finanzas/por-cobrar')} className="font-medium text-primary hover:underline">Ver todas</button>
                </p>
              )}
            </>
          )}
        </Seccion>
      )}
    </Pantalla>
  );
}
