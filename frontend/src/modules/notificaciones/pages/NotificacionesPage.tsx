import { Link } from 'react-router-dom';
import { useState } from 'react';
import PageHeader from '@/shared/components/ui/PageHeader';
import { Button } from '@/shared/components/ui/button';
import { Pantalla, Seccion } from '@/shared/components/ui/Seccion';
import SpamReportsSection from '../components/SpamReportsSection';
import NotificationsList from '../components/NotificationsList';
import QueAvisosQuiero from '../components/QueAvisosQuiero';
import EmptyState from '@/shared/components/ui/EmptyState';
import { toast } from '@/shared/hooks/useToast';
import {
  Bell, BellRinging, BellSlash, EnvelopeSimple, DeviceMobile, ChatCircle,
  CheckCircle, WarningCircle, MoonStars, Lightning, ShieldCheck,
} from '@phosphor-icons/react';
import { useNotifications } from '../hooks/useNotifications';
import { KIND_META, type NotificationKind, type NotificationChannel } from '../lib/preferences';

const CHANNEL_META: Record<NotificationChannel, { label: string; Icon: typeof Bell; help: string }> = {
  inApp: { label: 'En la app', Icon: ChatCircle, help: 'Toast + campana' },
  push: { label: 'Push', Icon: DeviceMobile, help: 'Notificación del sistema' },
  email: { label: 'Email', Icon: EnvelopeSimple, help: 'Vía Brevo (pendiente backend)' },
};

export default function NotificacionesPage() {
  const {
    permission, isSupported, isPushSupported, isSubscribed,
    prefs, requestPermission, subscribe, unsubscribe, showLocal, updatePrefs,
  } = useNotifications();
  const [savingPrefs, setSavingPrefs] = useState(false);

  async function handleEnable() {
    const result = await requestPermission();
    if (result === 'granted') {
      const ok = await subscribe();
      if (ok) toast({ title: 'Notificaciones activadas', description: 'Recibirás alertas según tus preferencias.' });
    } else if (result === 'denied') {
      toast({
        title: 'Permiso denegado',
        description: 'Ve a la configuración del navegador para volver a habilitarlas.',
        variant: 'destructive',
      });
    }
  }

  async function handleDisable() {
    await unsubscribe();
    toast({ title: 'Notificaciones desactivadas' });
  }

  function handleTest() {
    if (permission !== 'granted') {
      toast({ title: 'Activa primero las notificaciones', variant: 'destructive' });
      return;
    }
    showLocal('CRM — Notificación de prueba', {
      body: 'Si ves esto, tu navegador está listo para recibir alertas push.',
      tag: 'test',
    });
    toast({ title: 'Notificación enviada', description: 'Si no la ves, revisa permisos del navegador.' });
  }

  function toggleKind(kind: NotificationKind) {
    setSavingPrefs(true);
    updatePrefs({ ...prefs, enabled: { ...prefs.enabled, [kind]: !prefs.enabled[kind] } });
    setTimeout(() => setSavingPrefs(false), 300);
  }

  function toggleChannel(kind: NotificationKind, channel: NotificationChannel) {
    const current = prefs.channels[kind] || [];
    const next = current.includes(channel)
      ? current.filter(c => c !== channel)
      : [...current, channel];
    updatePrefs({ ...prefs, channels: { ...prefs.channels, [kind]: next } });
  }

  function toggleDoNotDisturb() {
    updatePrefs({ ...prefs, doNotDisturb: !prefs.doNotDisturb });
    toast({ title: prefs.doNotDisturb ? 'Modo "no molestar" desactivado' : 'Modo "no molestar" activado' });
  }

  // ─── Estados UI ──────────────────────────────────────────────────────────
  if (!isSupported) {
    return (
      <Pantalla>
        <PageHeader title="Centro de notificaciones" />
        <EmptyState
          icon={WarningCircle}
          title="Tu navegador no soporta notificaciones"
          description="Las notificaciones del navegador requieren un browser moderno con soporte de Notifications API. Edge, Chrome y Firefox actualizados funcionan."
        />
      </Pantalla>
    );
  }

  // Rediseño #1441: de borde a borde, sin tarjetas. La lista y las preferencias, en
  // secciones separadas por líneas finas; el estado del permiso, como franja.
  return (
    <Pantalla>
      <PageHeader
        title="Centro de notificaciones"
        subtitle="Tus avisos, y cuáles quieres recibir."
        actions={
          <Button variant="outline" onClick={handleTest} disabled={permission !== 'granted'}>
            <Lightning size={14} weight="bold" aria-hidden="true" /> Probar
          </Button>
        }
      />

      {/* Listado completo de notificaciones (lo que abre "Ver todas"). */}
      <NotificationsList />

      {/* Reportes de spam pendientes (solo superadmin) */}
      <SpamReportsSection />

      {/* Estado del permiso */}
      <section
        className={`flex items-start gap-3 border-b border-border px-4 py-3.5 lg:px-6 ${
          permission === 'granted'
          ? 'bg-success-soft'
            : permission === 'denied'
              ? 'bg-destructive-soft'
              : 'bg-card'
        }`}
      >
        <div className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[7px] ${
          permission === 'granted'
          ? 'bg-card/60 text-success-soft-foreground'
            : permission === 'denied'
              ? 'bg-card/60 text-destructive-soft-foreground'
              : 'bg-primary/10 text-primary'
        }`}>
          {permission === 'granted' && isSubscribed
            ? <BellRinging size={18} weight="duotone" aria-hidden="true" />
            : permission === 'denied'
              ? <BellSlash size={18} weight="duotone" aria-hidden="true" />
              : <Bell size={18} weight="duotone" aria-hidden="true" />}
        </div>
        <div className="min-w-0 flex-1">
          {permission === 'granted' && isSubscribed ? (
            <>
              <h2 className="text-sm font-semibold">Notificaciones activas</h2>
              <p className="mt-0.5 text-[13px] text-muted-foreground">
                Tu navegador entregará alertas según las preferencias configuradas abajo.
                {!isPushSupported && (
                  <> Push no está disponible en este navegador — solo recibirás avisos in-app.</>
                )}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <Button variant="outline" onClick={handleDisable}>
                  <BellSlash size={14} weight="bold" aria-hidden="true" /> Desactivar
                </Button>
                <Button variant={prefs.doNotDisturb ? 'default' : 'outline'} onClick={toggleDoNotDisturb}>
                  <MoonStars size={14} weight="bold" aria-hidden="true" /> {prefs.doNotDisturb ? 'No molestar (ON)' : 'No molestar'}
                </Button>
              </div>
            </>
          ) : permission === 'denied' ? (
            <>
              <h2 className="text-sm font-semibold">Permiso bloqueado en el navegador</h2>
              <p className="mt-0.5 text-[13px] text-muted-foreground">
                Has denegado el permiso anteriormente. Para reactivarlo: clic en el icono de candado/ajustes
                de la barra de URL → Permisos del sitio → Notificaciones → Permitir.
              </p>
            </>
          ) : (
            <>
              <h2 className="text-sm font-semibold">Activa las notificaciones</h2>
              <p className="mt-0.5 text-[13px] text-muted-foreground">
                El navegador te avisa cuando te asignan un prospecto, vence un recordatorio o llega un pago,
                aunque tengas el CRM en otra pestaña. Solo de los tipos que tengas encendidos abajo.
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <Button onClick={handleEnable}>
                  <BellRinging size={14} weight="bold" aria-hidden="true" /> Activar notificaciones
                </Button>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Qué avisos quiero — apagar por tipo (#111).

          Sustituye a los siete interruptores que había aquí. Aquellos no
          apagaban nada: guardaban en `localStorage` y encima con nombres de
          tipo que el backend no emite. Y solo se veían con el permiso de push
          concedido, que no tiene nada que ver con la campana de dentro. */}
      <QueAvisosQuiero />

      {/* Estado backend */}
      <Seccion
        titulo={
          <span className="inline-flex items-center gap-2">
            <ShieldCheck size={15} weight="regular" className="text-muted-foreground" aria-hidden="true" />
            Por dónde te llegan los avisos
          </span>
        }
      >
          <div className="space-y-2 text-[13px] text-muted-foreground">
            <ul className="ml-4 list-disc space-y-1">
              <li>
                <strong>En el CRM:</strong> funcionan. Lo repetido va en una sola fila con su
                «×N», y lo que pide hacer algo va separado de lo que solo hay que saber.
                La campana de arriba (
                <Bell size={11} weight="bold" className="inline mx-0.5" />) enseña además los recordatorios
                vencidos, los cobros atrasados y los prospectos recientes.
              </li>
              <li>
                <strong>En el navegador:</strong> {permission === 'granted'
                  ? 'tienes el permiso dado. Todavía no llegan con el CRM cerrado: esa parte está por hacer.'
                  : 'falta tu permiso. Lo das arriba, en «Activa las notificaciones».'}
              </li>
              <li>
                <strong>Por correo:</strong> todavía no hay un correo por cada aviso. Los correos de
                seguimiento a prospectos (
                <Link to="/secuencias-email" className="text-primary font-medium hover:underline">secuencias</Link>) sí
                funcionan.
              </li>
            </ul>
            {/* Decia «se guardan en este navegador. Cuando exista
                /api/notification-preferences, se sincronizaran con tu cuenta».
                Las dos cosas dejaron de ser verdad al hacer el #111: se guardan
                por usuario y el endpoint existe. Un pie que miente sobre donde
                van tus datos es peor que no ponerlo. */}
            <p className="pt-1 text-[12.5px] italic">
              Lo que apagues arriba se guarda en tu cuenta, no en este navegador, y es
              lo mismo que se apaga en <strong>Mis avisos por correo</strong>: un aviso
              apagado lo está en los dos sitios.
            </p>
          </div>
      </Seccion>
    </Pantalla>
  );
}
