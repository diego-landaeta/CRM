import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  CaretLeft, NotePencil, WhatsappLogo, Phone, ChatCircle, FileText, GitMerge, CalendarCheck,
  EnvelopeSimple, UserSwitch, BookmarkSimple,
} from '@phosphor-icons/react';
import { useCabecera } from '@/shared/components/layout/CabeceraContext';
import MenuAcciones, { OpcionMenu, SeparadorMenu } from '@/shared/components/ui/MenuAcciones';
import VerRecorrido from '@/shared/components/ui/VerRecorrido';
import AccionNoPermitida from '@/shared/components/ui/AccionNoPermitida';
import usePermission from '@/shared/hooks/usePermission';
import { usePorQueNo } from '@/shared/lib/faltaPermiso';
import { etiquetaCampusPais } from '@/shared/lib/paises';
import type { Lead } from '@/shared/types';
import QuickStatusChange from '../QuickStatusChange';
import { getInitials } from './InfoField';
import { useContactarDesdeLaFicha } from '../../hooks/useContactarDesdeLaFicha';

const BotonCrearLink = lazy(() => import('@/modules/links-pago/components/BotonCrearLink'));
const CompartirVentaBoton = lazy(() => import('@/modules/sales/components/CompartirVentaBoton'));

// Los botones de la cabecera: 32 px, borde fino, letra de 13. El único azul es «Link de pago».
const BOTON = 'inline-flex h-8 items-center gap-[7px] whitespace-nowrap rounded-[7px] border border-border bg-card px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50';

/**
 * La cabecera de la ficha, en la barra de arriba: volver, la persona, su estado (que
 * se cambia ahí mismo), de qué campus es y quién la lleva; a la derecha, lo que se
 * hace con ella. Lo que no cabe como botón va al «⋮».
 */
export default function FichaCabecera({
  lead, isAdmin, onEstadoCambiado, onConvertir, onNota, onRecordatorio, onCorreo, onReasignar, onFusionar,
  onInteres, aviso, onLlamada, onWhatsapp,
}: {
  lead: Lead;
  isAdmin: boolean;
  onEstadoCambiado: () => void;
  /** «Convertido» en el estado: lleva a registrar la venta. */
  onConvertir: () => void;
  onNota: () => void;
  onRecordatorio: () => void;
  onCorreo: () => void;
  onReasignar: () => void;
  onFusionar: () => void;
  /** Abre «Interés y becas» para añadir otro programa que le interesa. */
  onInteres?: () => void;
  /** Lo que hay que resolver ya (una cuota vencida): sale en la píldora del estado. */
  aviso?: { texto: string; clase: string } | null;
  onLlamada?: (nota: string) => Promise<unknown> | unknown;
  onWhatsapp?: (nota: string) => Promise<unknown> | unknown;
}) {
  const navigate = useNavigate();
  const { can, veGestoras } = usePermission();
  const porQueNoFusionar = usePorQueNo()('leads.edit', 'fusionar duplicados');
  const hayAnterior = useLocation().key !== 'default';
  const contacto = useContactarDesdeLaFicha(lead, { onLlamada, onWhatsapp });
  const reasigna = veGestoras && can('leads.assign');

  const ctx = useCabecera();
  const marcarOcupado = ctx?.marcarOcupado;
  useEffect(() => {
    if (!marcarOcupado) return undefined;
    marcarOcupado(true);
    return () => marcarOcupado(false);
  }, [marcarOcupado]);

  const campus = lead.proyecto_nombre ? etiquetaCampusPais(lead.proyecto_nombre, lead.pais_origen) : null;
  const responsable = lead.responsable_nombre ? `asignado a ${lead.responsable_nombre}` : 'sin asignar';

  const contenido: ReactNode = (
    <div data-recorrido="ficha-cabecera" className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5 sm:flex-nowrap">
      <button
        type="button"
        onClick={() => (hayAnterior ? navigate(-1) : navigate('/prospectos'))}
        aria-label="Volver a la página anterior"
        title="Volver a la página anterior"
        className="grid h-8 w-8 flex-none place-items-center rounded-[7px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <CaretLeft size={16} aria-hidden="true" />
      </button>
      <span aria-hidden="true" className="grid h-[30px] w-[30px] flex-none place-items-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground">
        {getInitials(lead.nombre)}
      </span>
      <h1 className="min-w-0 truncate text-[15px] font-semibold">{lead.nombre}</h1>
      {/* El estado se cambia aquí mismo: el paso «Cambiar estado» del recorrido (#941). */}
      <span data-recorrido="ficha-estado" className="flex-none">
        <QuickStatusChange leadId={lead.id} currentStatus={lead.estado} responsableId={lead.responsable_id} onChanged={onEstadoCambiado} alConvertir={onConvertir} aviso={aviso} />
      </span>
      <span className="hidden min-w-0 truncate text-[13px] text-tenue md:inline">
        {campus}{campus && ' · '}
        {reasigna ? (
          <button type="button" onClick={onReasignar} aria-label={`Reasignar (${responsable})`} title="Reasignar a otra gestora"
            className="rounded hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {responsable}
          </button>
        ) : responsable}
      </span>
      <span className="flex-1" />
      <div className="flex flex-none items-center gap-2">
        <button type="button" onClick={onNota} className={BOTON} aria-label="Nota" title="Apuntar una nota, una llamada o un contacto">
          <NotePencil size={16} aria-hidden="true" /> <span className="max-lg:hidden">Nota</span>
        </button>
        {contacto.puedeWhatsapp && (
          <button type="button" onClick={contacto.abrirWhatsapp} disabled={contacto.abriendoWa} className={BOTON} aria-label="WhatsApp" title="Abrir la conversación en el CRM">
            <WhatsappLogo size={16} aria-hidden="true" /> <span className="max-lg:hidden">{contacto.abriendoWa ? 'Abriendo…' : 'WhatsApp'}</span>
          </button>
        )}
        {contacto.puedeLlamar && (
          <button type="button" onClick={contacto.llamar} disabled={contacto.llamando} className={BOTON} aria-label="Llamar" title="Llamar desde el móvil y apuntarlo">
            <Phone size={16} aria-hidden="true" /> <span className="max-lg:hidden">{contacto.llamando ? 'Apuntando…' : 'Llamar'}</span>
          </button>
        )}
        <Suspense fallback={null}>
          <BotonCrearLink leadId={lead.id} texto="Link de pago" />
        </Suspense>
        <MenuAcciones>
          <OpcionMenu icono={<CalendarCheck size={16} aria-hidden="true" />} onClick={onRecordatorio}>Programar recordatorio</OpcionMenu>
          {lead.email && <OpcionMenu icono={<EnvelopeSimple size={16} aria-hidden="true" />} onClick={onCorreo}>Enviar correo</OpcionMenu>}
          <OpcionMenu icono={<FileText size={16} aria-hidden="true" />} title="Emitir una proforma (presupuesto) para este prospecto, sin convertir"
            onClick={() => navigate(`/finanzas/facturas/nueva?tipo=proforma&leadId=${lead.id}`)}>Emitir proforma</OpcionMenu>
          {onInteres && <OpcionMenu icono={<BookmarkSimple size={16} aria-hidden="true" />} onClick={onInteres}>Añadir programa de interés</OpcionMenu>}
          <SeparadorMenu />
          {reasigna && <OpcionMenu icono={<UserSwitch size={16} aria-hidden="true" />} onClick={onReasignar}>Reasignar</OpcionMenu>}
          {/* Por permiso, no por rol (#423): también la líder de equipo, dentro del suyo (CRM#1105). */}
          {can('conversions.reparto') && (
            <Suspense fallback={null}><CompartirVentaBoton leadId={lead.id} comoOpcion /></Suspense>
          )}
          {isAdmin && lead.responsable_id && (
            <OpcionMenu icono={<ChatCircle size={16} aria-hidden="true" />} title="Chatear con el responsable sobre este prospecto"
              onClick={() => navigate(`/mensajes?chatWith=${lead.responsable_id}&leadId=${lead.id}`)}>Mensaje al responsable</OpcionMenu>
          )}
          {/* Sin `leads.edit` el servidor no deja fusionar: apagado y dice qué falta (CRM#1341). */}
          {porQueNoFusionar ? (
            <AccionNoPermitida porque={porQueNoFusionar} ariaLabel="Fusionar duplicado (no disponible)" testId="fusionar-cabecera-no-permitido"
              className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-[13px] opacity-50">
              <GitMerge size={16} aria-hidden="true" /> Fusionar duplicado
            </AccionNoPermitida>
          ) : (
            <OpcionMenu icono={<GitMerge size={16} aria-hidden="true" />} onClick={onFusionar} title="Fusionar con otro prospecto duplicado">Fusionar duplicado</OpcionMenu>
          )}
          <SeparadorMenu />
          <VerRecorrido id="prospecto-ficha" comoOpcion />
        </MenuAcciones>
      </div>
    </div>
  );

  if (ctx) return ctx.hueco ? createPortal(contenido, ctx.hueco) : null;
  return <div className="mb-4">{contenido}</div>;
}
