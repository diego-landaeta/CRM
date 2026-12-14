// Detalle de una venta: cabecera con el cliente y la asesora, el estado de cobro,
// el plan de cuotas y cada pago con su factura. Todo lo que hay que mirar cuando
// alguien pregunta "¿esta persona qué debe?".
import { useEffect, useState } from 'react';
import { incidenciaDe } from '@/modules/conversions/lib/incidenciaCuota';
import { Link, useNavigate, useParams } from 'react-router-dom';
import client from '@/shared/api/client';
import { formatDate } from '@/shared/lib/format';
import PageHeader from '@/shared/components/ui/PageHeader';
import { FranjaCifras, CifraFranja } from '@/shared/components/ui/FranjaCifras';
import { Pantalla, Seccion } from '@/shared/components/ui/Seccion';
import { Tabla, Th, Td, Fila } from '@/shared/components/ui/Tabla';
import { Button } from '@/shared/components/ui/button';
import EmptyState from '@/shared/components/ui/EmptyState';
import { SkeletonCard } from '@/shared/components/ui/SkeletonTable';
import { toast } from '@/shared/hooks/useToast';
import RepartoVentaCard from '../components/RepartoVentaCard';
import FechaInicioEditable from '@/modules/conversions/components/FechaInicioEditable';
import usePermission from '@/shared/hooks/usePermission';
import EnlazarStripeCard from '../components/EnlazarStripeCard';
import BajaAlumnoCard from '../components/BajaAlumnoCard';
import AdicionalesVentaCard from '../components/AdicionalesVentaCard';
import ApostillasBloque from '@/modules/apostillas/components/ApostillasBloque';
import VerRecorrido from '@/shared/components/ui/VerRecorrido';
import DocumentoCuota from '../components/DocumentoCuota';
import { conversionsApi, type DocumentoDeCuota } from '@/modules/conversions/api/conversions.api';
// Links de pago (#680): solo en pruebas; la tarjeta se esconde sola en /crm.
import LinksDePagoCard from '@/modules/links-pago/components/LinksDePagoCard';
import BotonCrearLink from '@/modules/links-pago/components/BotonCrearLink';
import AccionesCobroVenta from '@/modules/links-pago/components/AccionesCobroVenta';
import CobroAutomaticoVenta from '@/modules/links-pago/components/CobroAutomaticoCuotas';
// «Mandar link de pago» de una cuota que Stripe ya no cobrará (CRM#1103).
import LinkDeCuotaCancelada from '@/modules/links-pago/components/LinkDeCuotaCancelada';
// «Enviar factura automáticamente: Sí / No» y el correo (#764, 24/11).
import FacturaAutomaticaVentaCard from '@/modules/factura-automatica/components/FacturaAutomaticaVentaCard';
import {
  Receipt, ArrowLeft, Calendar,
  WarningCircle, CreditCard, ClockCounterClockwise,
} from '@phosphor-icons/react';

function fmt(n: unknown) {
  return new Intl.NumberFormat('es-ES', {
    style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(Number(n || 0));
}
// La fecha de la venta es un DATE («2026-10-12»). `new Date('2026-10-12')` es
// medianoche UTC y, en un navegador de Latinoamérica, el 11 por la tarde: la
// lista (Finanzas › Ventas) decía 12 y este detalle 11 (#693). Mismo
// formateador que la lista, que lee el día tal cual.
function fecha(d: unknown) {
  return d ? formatDate(String(d)) : '—';
}

type Cuota = {
  id: number; numero: number; importe_previsto: string | number;
  fecha_vencimiento: string; fecha_cobro: string | null; importe_cobrado: string | number | null;
  metodo: string | null; pagado_por_stripe?: boolean; notas?: string | null;
  factura_id?: number | null; factura_codigo?: string | null; factura_estado?: string | null;
  /** CRM#1103: Stripe canceló (o dio por perdido) su cobro automático. Sigue pendiente. */
  cobro_auto_cancelado_el?: string | null; cobro_auto_cancelado_motivo?: string | null;
  /** CRM#1438: devuelta, en disputa o disputa perdida/ganada, con su nota. */
  incidencia?: string | null; incidencia_nota?: string | null;
};
type Pago = {
  id: number; importe: string | number; fecha: string; notas: string | null; metodo: string | null;
  cuota_numero: number | string | null; pagado_por_stripe?: boolean;
  factura_id?: number | null; factura_codigo?: string | null; factura_estado?: string | null;
  /** «No se envía automáticamente: la envía la gestora» (#764, 24/11). */
  factura_envio_nota?: string | null;
};
type Venta = {
  id: number; lead_id: number; producto_contratado: string;
  project_id?: number; producto_contratado_id?: number | null;
  importe_total: string | number; importe_pagado: string | number; importe_pendiente: string | number;
  // #692: `importe_pagado` ya es la suma de los pagos; el guardado en la venta
  // viene aparte para avisar si no cuadra. Opcionales: un servidor anterior no los manda.
  importe_pagado_guardado?: string | number | null; cobrado_de_mas?: string | number | null;
  fecha_conversion: string; fecha_compromiso_pago: string | null; metodo_pago: string | null;
  /** Inicio del curso pactado (#767). Opcional: un servidor anterior no lo manda. */
  fecha_inicio?: string | null;
  notas_pago: string | null; lead_nombre: string; lead_email: string; proyecto_nombre: string;
  payments?: Pago[]; installments?: Cuota[]; items?: Array<{ id: number; descripcion: string; cantidad: number; precio_unitario: string | number }>;
};

function Chip({ tone, children }: { tone: 'ok' | 'warn' | 'bad' | 'mute'; children: React.ReactNode }) {
  const tones = {
    ok: 'bg-success-soft text-success-soft-foreground',
    warn: 'bg-warning-soft text-warning-soft-foreground',
    bad: 'bg-destructive-soft text-destructive-soft-foreground',
    mute: 'bg-muted text-muted-foreground',
  };
  return <span className={`inline-flex h-[20px] items-center whitespace-nowrap rounded-[6px] px-1.5 text-[12px] font-medium ${tones[tone]}`}>{children}</span>;
}

export default function SaleDetailPage() {
  const { id } = useParams();
  const { can } = usePermission();
  const navigate = useNavigate();
  const [venta, setVenta] = useState<Venta | null>(null);
  const [loading, setLoading] = useState(true);
  // La carga falló y no por un 404 (QA #1413): no es «Venta no encontrada».
  const [fallo, setFallo] = useState(false);
  // Se sube al enlazar un cargo de Stripe: la venta se vuelve a leer.
  const [recarga, setRecarga] = useState(0);
  // El documento de cada cuota (CRM#1338): factura, la de toda la venta, proforma o qué falta.
  const [documentos, setDocumentos] = useState<Map<number, DocumentoDeCuota>>(new Map());

  useEffect(() => {
    (async () => {
      setLoading(true);
      setFallo(false);
      try {
        const res = await client.get<Venta>(`/conversions/${id}`);
        if (res.success) setVenta(res.data);
      } catch (err) {
        // Un 404 es que no existe (o no es suya): eso ya lo dice la pantalla.
        if ((err as { status?: number })?.status === 404) return;
        setFallo(true);
        toast({
          title: 'No se pudo cargar la venta',
          description: (err as { message?: string })?.message || '',
          variant: 'destructive',
        });
      } finally { setLoading(false); }
    })();
  }, [id, recarga]);

  useEffect(() => {
    if (!id) return;
    conversionsApi.documentosCuotas(Number(id))
      .then((r) => setDocumentos(new Map((r?.success ? r.data : []).map((d) => [d.cuota_id, d]))))
      .catch(() => setDocumentos(new Map()));
  }, [id, recarga]);

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Venta" subtitle="Cargando…" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[1, 2, 3, 4].map((i) => <SkeletonCard key={i} />)}</div>
      </div>
    );
  }
  if (!venta && fallo) {
    return (
      <EmptyState
        icon={WarningCircle}
        title="No se ha podido cargar la venta"
        description="La venta sigue ahí: el servidor no ha respondido. Vuelve a intentarlo."
        action={<Button type="button" variant="outline" onClick={() => setRecarga((n) => n + 1)}>Reintentar</Button>}
      />
    );
  }
  if (!venta) {
    return <EmptyState icon={Receipt} title="Venta no encontrada" description="Puede que se haya eliminado." />;
  }

  const cuotas = venta.installments || [];
  const pagos = venta.payments || [];
  const pendiente = Number(venta.importe_pendiente || 0);
  const cuotasPend = cuotas.filter((c) => !c.fecha_cobro);
  const cuotasVenc = cuotasPend.filter((c) => new Date(c.fecha_vencimiento) < new Date());
  // CRM#1103: las que Stripe ya no cobrará solas (siguen pendientes).
  const cuotasCanceladas = cuotasPend.filter((c) => c.cobro_auto_cancelado_el);
  const deAnteriores = cuotas.filter((c) => (c.notas || '').toLowerCase().includes('facturacion anterior'));
  const cobradoDeMas = Number(venta.cobrado_de_mas || 0);
  const guardado = venta.importe_pagado_guardado;
  const noCuadra = guardado != null && Math.abs(Number(guardado) - Number(venta.importe_pagado || 0)) > 0.005;

  return (
    // Rediseño #1441: de borde a borde, como la ficha. Las cifras en franja, los
    // avisos como franjas, los datos a la izquierda y las cuotas y los pagos en
    // secciones con Tabla.
    // El margen de scroll del recorrido (#941, #928) lo pone Pantalla; en el móvil, más.
    <Pantalla className="max-sm:[&_[data-recorrido]]:scroll-mt-64">
      <div className="border-b border-border px-4 py-1 lg:px-6">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="inline-flex items-center gap-1.5 min-h-8 text-[13px] text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft size={14} weight="bold" /> Volver
      </button>
      </div>

      <PageHeader
        // El nombre lleva a la ficha del cliente (#1390): sobra el botón «Ficha del
        // cliente», y los demás caben en una fila.
        // Si la barra lo corta (en el 360 comparte sitio con el campus), el nombre
        // entero sale al pasar el ratón.
        title={(
          <Link to={`/prospectos/${venta.lead_id}`} title={`Abrir la ficha de ${venta.lead_nombre || 'este cliente'}`} className="underline decoration-dotted decoration-muted-foreground/60 underline-offset-4 hover:decoration-solid">
            {venta.lead_nombre || `Venta #${venta.id}`}
          </Link>
        )}
        subtitle={`${venta.producto_contratado || 'Sin programa'} · ${venta.proyecto_nombre || ''}`}
        actions={
          <span className="flex items-center gap-2 max-sm:flex-wrap max-sm:justify-end sm:shrink-0">
            {/* El recorrido de las cuotas y los cobros (#928): solo con el botón (CRM#1012). */}
            <VerRecorrido id="venta-cuotas" />
            {/* «Crear link de pago» arriba (Diego, 19/11), con esta venta ya elegida. */}
            <BotonCrearLink leadId={venta.lead_id} conversionId={venta.id} />
            {/* «Generar plan de pago» (19/11): un link por cuota pendiente. */}
            <AccionesCobroVenta leadId={venta.lead_id} conversionId={venta.id} pendiente={pendiente} soloPlan />
          </span>
        }
      />

      <FranjaCifras etiqueta="Las cifras de la venta">
        <CifraFranja titulo="Importe de la venta" cifra={fmt(venta.importe_total)} />
        <CifraFranja titulo="Cobrado" cifra={<span className="text-success">{fmt(venta.importe_pagado)}</span>}
          detalle={pagos.length ? `${pagos.length} pago${pagos.length === 1 ? '' : 's'}` : null} />
        <CifraFranja titulo="Pendiente" cifra={<span className={pendiente > 0 ? 'text-warning' : undefined}>{fmt(pendiente)}</span>}
          detalle={cuotasPend.length ? `${cuotasPend.length} cuota${cuotasPend.length === 1 ? '' : 's'}` : null} />
        <CifraFranja titulo="Cuotas vencidas"
          cifra={<span className={cuotasVenc.length ? 'text-destructive' : undefined}>{String(cuotasVenc.length)}</span>} />
      </FranjaCifras>

      {/* #692: «Cobrado» es lo que suman los pagos de abajo. Si el importe que
          guardaba la venta dice otra cosa, se avisa: se corrige venta a venta. */}
      {noCuadra && (
        <p role="alert" className="border-b border-border bg-warning-soft px-4 py-2 text-[13px] text-warning-soft-foreground lg:px-6">
          El cobrado que tenía apuntado la venta ({fmt(guardado)}) no coincide con sus pagos registrados
          ({fmt(venta.importe_pagado)}). Aquí se cuenta lo de los pagos. Hay que revisarla: o falta apuntar un pago o sobra el importe.
        </p>
      )}
      {cobradoDeMas > 0.005 && (
        <p role="note" data-recorrido="venta-cobrado-de-mas" className="border-b border-border bg-warning-soft px-4 py-2 text-[13px] text-warning-soft-foreground lg:px-6">
          Sus pagos suman {fmt(cobradoDeMas)} más que el importe de la venta. Suele ser un cobro repetido o un importe mal puesto.
        </p>
      )}

      <div className="grid grid-cols-1 border-b border-border lg:grid-cols-3">
        {/* Primera columna: los datos y quien la vendio, uno debajo del otro. */}
        <div className="max-lg:border-b max-lg:border-border lg:border-r lg:border-border">
        <Seccion titulo="Datos de la venta">
        <div className="space-y-2.5 text-[13px]">
          {/* Con varias líneas, sus cursos en una lista con su cantidad, en vez
              del «1x A + 2x B» que se guardaba en el nombre (#223). */}
          {(venta.items?.length ?? 0) > 1 && (
            <div className="pb-2.5 border-b border-border/60">
              <span className="text-muted-foreground">Cursos</span>
              <ul className="mt-1 space-y-1" aria-label="Cursos de la venta">
                {venta.items!.map((it) => (
                  <li key={it.id} className="flex justify-between gap-3">
                    <span className="font-medium">{it.descripcion}</span>
                    <span className="text-muted-foreground whitespace-nowrap">
                      {Number(it.cantidad) > 1 ? `${it.cantidad} × ` : ''}{fmt(it.precio_unitario)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {/* El cliente y el programa, enteros: a 1280 px la barra de arriba los corta
              («Jorge P…»), y sin ratón no hay forma de leer el resto (QA de la #1413). */}
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">Cliente</span>
            <span className="min-w-0 font-medium break-words text-right">{venta.lead_nombre || '—'}</span>
          </div>
          {(venta.items?.length ?? 0) <= 1 && (
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Programa</span>
              <span className="min-w-0 font-medium break-words text-right">{venta.producto_contratado || 'Sin programa'}</span>
            </div>
          )}
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">Fecha</span>
            <span className="font-medium">{fecha(venta.fecha_conversion)}</span>
          </div>
          <FechaInicioEditable key={venta.id} conversionId={venta.id} value={venta.fecha_inicio}
            canEdit={can('conversions.edit')}
            onSaved={(nueva) => setVenta((v) => (v ? { ...v, fecha_inicio: nueva } : v))} />
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">Email</span>
            <span className="min-w-0 font-medium break-all text-right">{venta.lead_email || '—'}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">Método</span>
            <span className="font-medium">{venta.metodo_pago || '—'}</span>
          </div>
          {venta.fecha_compromiso_pago && (
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Compromiso de pago</span>
              <span className="font-medium">{fecha(venta.fecha_compromiso_pago)}</span>
            </div>
          )}
          {deAnteriores.length > 0 && (
            <p className="pt-2 text-[12px] text-warning-soft-foreground flex items-start gap-1.5">
              <ClockCounterClockwise size={13} weight="bold" className="mt-0.5 flex-shrink-0" />
              {deAnteriores.length} cuota{deAnteriores.length === 1 ? '' : 's'} de esta venta se cobraron bajo la facturación anterior.
            </p>
          )}
          {venta.notas_pago && (
            <p className="pt-2 text-[12px] text-muted-foreground whitespace-pre-line border-t border-border/60">{venta.notas_pago}</p>
          )}
        </div>
        </Seccion>

        {/* El resto de la columna: sus bloques, uno debajo de otro. */}
        <div className="space-y-4 px-4 py-4 empty:hidden lg:px-6">
        {/* Quien vendio, y si la venta esta repartida entre dos gestoras. */}
        <RepartoVentaCard conversionId={venta.id} />
        <FacturaAutomaticaVentaCard conversionId={venta.id} />
        {/* La baja o el desistimiento del alumno (25/11): no toca facturas, cobros ni Moodle. */}
        <BajaAlumnoCard conversionId={venta.id} />
        {/* Los adicionales de la venta (CRM#1298): la apostilla, desglosada, con su
            importe; añadirla, quitarla o cobrarla aparte. Al cambiar, se relee la venta. */}
        <AdicionalesVentaCard conversionId={venta.id} onCambio={() => setRecarga((n) => n + 1)} />
        {/* La Apostilla de La Haya de la venta (CRM#1130): solo si la lleva. */}
        <ApostillasBloque key={`apostillas-${recarga}`} conversionId={venta.id} />
        {venta.project_id != null && (
          <LinksDePagoCard projectId={venta.project_id} leadId={venta.lead_id} conversionId={venta.id} conRecorrido />
        )}
        </div>
        </div>

        <Seccion titulo="Plan de cuotas" sinRelleno className="border-b-0 lg:col-span-2" data-recorrido="venta-cuotas"
          /* Qué documento lleva cada cuota y qué hacer si falta (CRM#1338). */
          accion={cuotas.length > 0 ? <VerRecorrido id="cuotas-y-facturas" /> : null}>
          {cuotasCanceladas.length > 0 && (
            <p role="alert" className="flex items-start gap-1.5 border-y border-border bg-destructive-soft px-4 py-2 text-[13px] text-destructive-soft-foreground lg:px-6">
              <WarningCircle size={14} weight="fill" className="mt-0.5 flex-shrink-0" aria-hidden="true" />
              <span>
                Stripe ya no cobrará sola{cuotasCanceladas.length === 1 ? ' la cuota' : 's las cuotas'}{' '}
                {cuotasCanceladas.map((c) => c.numero).join(', ')}: su cobro automático se canceló. Siguen pendientes
                (si vencen sin cobrarse, son impago). Mándale un link de pago de cada una o habla con el alumno.
              </span>
            </p>
          )}
          {cuotas.length === 0 ? (
            <EmptyState icon={Calendar} title="Sin plan de cuotas" description="Esta venta no está fraccionada." />
          ) : (
              <Tabla className="tabla-cifras">
                <thead>
                  <tr>
                    <Th>#</Th>
                    <Th>Vence</Th>
                    <Th numero>Importe</Th>
                    <Th data-recorrido="venta-cuotas-estado">Estado</Th>
                    <Th className="hidden sm:table-cell" data-recorrido="venta-cuotas-factura">Factura</Th>
                  </tr>
                </thead>
                <tbody>
                  {cuotas.map((c, i) => {
                    const cobrada = !!c.fecha_cobro;
                    const vencida = !cobrada && new Date(c.fecha_vencimiento) < new Date();
                    const anterior = (c.notas || '').toLowerCase().includes('facturacion anterior');
                    return (
                      <Fila key={c.id}>
                        <Td className="font-medium tabular-nums">{c.numero}</Td>
                        <Td className="text-muted-foreground">{fecha(c.fecha_vencimiento)}</Td>
                        <Td numero className="font-medium">
                          {fmt(cobrada ? c.importe_cobrado : c.importe_previsto)}
                        </Td>
                        <Td className="whitespace-normal py-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {cobrada
                              ? <Chip tone="ok">Cobrada {fecha(c.fecha_cobro)}</Chip>
                              : vencida ? <Chip tone="bad">Vencida</Chip> : <Chip tone="warn">Pendiente</Chip>}
                            {c.pagado_por_stripe && <Chip tone="mute">Stripe</Chip>}
                            {cobrada && incidenciaDe(c.incidencia) && (
                              <span title={c.incidencia_nota || undefined} data-testid="incidencia-cuota">
                                <Chip tone={incidenciaDe(c.incidencia)!.tono}>{incidenciaDe(c.incidencia)!.texto}</Chip>
                              </span>
                            )}
                            {anterior && <Chip tone="mute">Facturación anterior</Chip>}
                            {!cobrada && c.cobro_auto_cancelado_el && (
                              <span title={c.cobro_auto_cancelado_motivo || undefined}>
                                <Chip tone="bad">Cobro automático cancelado</Chip>
                              </span>
                            )}
                          </div>
                          {cobrada && incidenciaDe(c.incidencia) && c.incidencia_nota && (
                            <p className="mt-1 text-[12px] text-muted-foreground">{c.incidencia_nota}</p>
                          )}
                          {/* En el móvil la columna «Factura» quedaba fuera, tras desplazar la
                              tabla: el documento va aquí, debajo del estado (CRM#1338). */}
                          {documentos.get(c.id) && (
                            <div className="mt-1.5 sm:hidden" data-recorrido={i === 0 ? 'venta-cuotas-factura' : undefined}>
                              <DocumentoCuota doc={documentos.get(c.id)!} conversionId={venta.id} primera={i === 0}
                                onEmitida={() => setRecarga((n) => n + 1)} />
                            </div>
                          )}
                          {!cobrada && c.cobro_auto_cancelado_el && (
                            <div className="mt-1 space-y-1">
                              <p className="text-[12px] text-muted-foreground">
                                Stripe, el {fecha(c.cobro_auto_cancelado_el)}
                                {c.cobro_auto_cancelado_motivo ? `: ${c.cobro_auto_cancelado_motivo}` : ''}
                              </p>
                              <LinkDeCuotaCancelada conversionId={venta.id} cuotaId={c.id} nombre={venta.lead_nombre} />
                            </div>
                          )}
                        </Td>
                        <Td className="hidden sm:table-cell">
                          {documentos.get(c.id)
                            ? <DocumentoCuota doc={documentos.get(c.id)!} conversionId={venta.id} primera={i === 0}
                                onEmitida={() => setRecarga((n) => n + 1)} />
                            : c.factura_codigo
                              ? <span className="font-mono text-[12px] whitespace-nowrap">{c.factura_codigo}</span>
                              : <span className="text-muted-foreground text-[12px]">—</span>}
                        </Td>
                      </Fila>
                    );
                  })}
                </tbody>
              </Tabla>
          )}
        </Seccion>
      </div>

      {/* Cobro automático de las cuotas con Stripe (309) y enlazar con Stripe: sus bloques. */}
      <div className="space-y-4 border-b border-border px-4 py-4 empty:hidden lg:px-6">
      {/* Cobro automático de las cuotas con Stripe (309): tarjeta guardada y cuota a cuota. */}
      <CobroAutomaticoVenta conversionId={venta.id} />

      <EnlazarStripeCard conversionId={venta.id} onEnlazado={() => setRecarga((n) => n + 1)} />
      </div>

      <Seccion titulo={`Pagos registrados (${pagos.length})`} sinRelleno data-recorrido="venta-pagos">
        {pagos.length === 0 ? (
          <EmptyState icon={CreditCard} title="Sin pagos" description="Todavía no se ha registrado ningún cobro." />
        ) : (
            <Tabla className="tabla-cifras">
              <thead>
                <tr>
                  <Th>Fecha</Th>
                  <Th numero>Importe</Th>
                  <Th>Cuota</Th>
                  <Th>Método</Th>
                  <Th>Factura</Th>
                  <Th>Notas</Th>
                </tr>
              </thead>
              <tbody>
                {pagos.map((pg) => (
                  <Fila key={pg.id}>
                    <Td className="text-muted-foreground">{fecha(pg.fecha)}</Td>
                    <Td numero className="font-medium text-success">{fmt(pg.importe)}</Td>
                    <Td>{pg.cuota_numero ? <Chip tone="mute">Cuota {pg.cuota_numero}</Chip> : <span className="text-muted-foreground">—</span>}</Td>
                    <Td>
                      {pg.pagado_por_stripe ? <Chip tone="mute">Stripe</Chip> : (pg.metodo || '—')}
                    </Td>
                    <Td>
                      {pg.factura_codigo
                        ? <span className="font-mono text-[12px] whitespace-nowrap">{pg.factura_codigo}</span>
                        : <Chip tone="warn">Sin factura</Chip>}
                      {pg.factura_envio_nota && (
                        <span className="block text-[12px] text-warning-soft-foreground">{pg.factura_envio_nota}</span>
                      )}
                    </Td>
                    <Td className="text-[12.5px] text-muted-foreground max-w-[240px] truncate" title={pg.notas || ''}>{pg.notas || '—'}</Td>
                  </Fila>
                ))}
              </tbody>
            </Tabla>
        )}
      </Seccion>
    </Pantalla>
  );
}
