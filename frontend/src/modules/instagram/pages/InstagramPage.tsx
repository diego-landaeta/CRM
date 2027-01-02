import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowSquareOut, InstagramLogo, PaperPlaneRight, PencilSimple, Plus, Trash, Warning } from '@phosphor-icons/react';
import { useCampusDeLaPantalla } from '@/shared/hooks/useCampusDeLaPantalla';
import ElegirCampus from '@/shared/components/ui/ElegirCampus';
import ConfirmDialog from '@/shared/components/ui/ConfirmDialog';
import AvisoEnPruebas from '@/shared/components/ui/EnPruebas';
import PageHeader from '@/shared/components/ui/PageHeader';
import { Button } from '@/shared/components/ui/button';
import Casilla from '@/shared/components/ui/Casilla';
import EsqueletoDePantalla from '@/shared/components/ui/EsqueletoDePantalla';
import Field from '@/shared/components/ui/Field';
import NoSeHaPodidoLeer from '@/shared/components/ui/NoSeHaPodidoLeer';
import { Pantalla, Seccion, SeccionesLadoALado } from '@/shared/components/ui/Seccion';
import Select from '@/shared/components/ui/Select';
import VerRecorrido from '@/shared/components/ui/VerRecorrido';
import usePermission from '@/shared/hooks/usePermission';
import { toast } from '@/shared/hooks/useToast';
import { inputClass } from '@/shared/lib/ui';
import {
  instagramApi, type Conversacion, type CuentaInstagram, type EstadoInstagram, type Paso, type Regla,
} from '../api/instagram.api';

/**
 * Instagram con palabras clave (épica #464): conectar la cuenta del campus, qué
 * se contesta a cada palabra, un chat de prueba que no envía nada y las últimas
 * conversaciones. Sin IA: lo que se escribe aquí es lo que se manda, tal cual.
 */

const AREA = `${inputClass} h-auto py-2`;
const REGLA_NUEVA: Regla = { keyword: '', applies_to: 'both', private_message: '', public_reply: null, active: true };
const DONDE = { both: 'Comentarios y mensajes', comment: 'Solo comentarios', dm: 'Solo mensajes' };
const OPCIONES_DONDE = (Object.keys(DONDE) as Regla['applies_to'][]).map((value) => ({ value, label: DONDE[value] }));
const PASO: Record<Paso, string> = { nuevo: 'Sin contestar', preguntado: 'Se le preguntó qué busca', entregado: 'Con el equipo' };

const mensajeDe = (e: unknown) => {
  const err = e as { data?: { error?: string }; message?: string };
  return err?.data?.error || err?.message || 'Error desconocido';
};

export default function InstagramPage() {
  const campus = useCampusDeLaPantalla();
  const { can } = usePermission();
  const puede = can('meta_ads.edit');
  const [estado, setEstado] = useState<EstadoInstagram | null>(null);
  const [error, setError] = useState(false);

  const pedida = useRef(0);

  const cargar = useCallback(async () => {
    const esta = ++pedida.current; // si se cambia de campus a media carga, la respuesta vieja se tira
    if (!campus.id || !puede) return;
    try {
      const r = await instagramApi.listar(campus.id);
      if (esta !== pedida.current) return;
      setEstado(r.data ?? null);
      setError(false);
    } catch { if (esta === pedida.current) setError(true); }
  }, [campus.id, puede]);
  useEffect(() => { setEstado(null); setError(false); cargar(); }, [cargar]);

  if (!puede) return <p className="p-6 text-sm text-muted-foreground">Conectar Instagram es cosa de administración.</p>;
  return (
    <Pantalla>
      <PageHeader title="Instagram" subtitle="Palabras clave en comentarios y mensajes" actions={<VerRecorrido id="instagram" />} />
      <div className="space-y-3 border-b border-border p-4 lg:px-6">
        <ElegirCampus campus={campus} que="su Instagram" />
        <AvisoEnPruebas que="Instagram" />
        {!campus.id && <p className="text-sm text-muted-foreground">Elige un campus para ver su Instagram.</p>}
      </div>
      {error && <NoSeHaPodidoLeer que="las cuentas de Instagram" onReintentar={cargar} />}
      {campus.id && !estado && !error && <EsqueletoDePantalla />}
      {campus.id && estado && (
        <>
          {estado.cuentas.map((c) => <Cuenta key={c.id} cuenta={c} deSerie={estado.textos_de_serie} recargar={cargar} />)}
          <Conectar key={`${campus.id}-${estado.cuentas.length}`} projectId={campus.id} primera={estado.cuentas.length === 0} hecho={cargar} />
        </>
      )}
    </Pantalla>
  );
}

function Conectar({ projectId, primera, hecho }: { projectId: number; primera: boolean; hecho: () => void }) {
  const [token, setToken] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [abierto, setAbierto] = useState(primera);
  const conectar = async () => {
    setEnviando(true);
    try {
      await instagramApi.conectar(projectId, token.trim());
      setToken('');
      toast({ title: 'Instagram conectado. Está apagado hasta que lo enciendas.' });
      hecho();
    } catch (e) { toast({ title: mensajeDe(e), variant: 'destructive' }); } finally { setEnviando(false); }
  };
  return (
    <Seccion
      titulo={primera ? 'Conectar el Instagram del campus' : 'Conectar otra cuenta o cambiar su token'}
      data-recorrido="instagram-conectar"
      accion={!primera && <Button type="button" variant="outline" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>{abierto ? 'Cerrar' : 'Ver pasos'}</Button>}
    >
      {abierto && (
        <div className="space-y-3">
          <ol className="list-inside list-decimal space-y-1 text-sm text-muted-foreground">
            <li>La app y sus avisos se ponen una sola vez, en <Link className="text-primary hover:underline" to="/meta-ads/conexion">Conexión con Meta</Link>.</li>
            <li>Abre esa app en <a className="text-primary hover:underline" href="https://developers.facebook.com/apps/" target="_blank" rel="noopener noreferrer">developers.facebook.com <ArrowSquareOut size={16} className="inline" aria-hidden /></a>.</li>
            <li>Entra en Casos de uso › API de Instagram › API setup with Unified login.</li>
            <li>En «Genera identificadores de acceso», añade la cuenta del campus y genera su token eligiendo solo esa cuenta.</li>
            <li>Pégalo aquí. Se guarda cifrado y no se vuelve a enseñar.</li>
          </ol>
          <div className="flex gap-2">
            <input type="password" autoComplete="off" aria-label="Token de Instagram" value={token} onChange={(e) => setToken(e.target.value)} className={`${inputClass} max-w-md`} />
            <Button type="button" disabled={enviando || token.trim().length < 20} onClick={conectar}>{enviando ? 'Conectando…' : 'Conectar'}</Button>
          </div>
        </div>
      )}
    </Seccion>
  );
}

function Cuenta({ cuenta, deSerie, recargar }: {
  cuenta: CuentaInstagram; deSerie: EstadoInstagram['textos_de_serie']; recargar: () => void;
}) {
  const [regla, setRegla] = useState<Regla | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [quitar, setQuitar] = useState<Regla | null>(null);
  const [bienvenida, setBienvenida] = useState(cuenta.welcome_message || deSerie.welcome_message);
  const [saluda, setSaluda] = useState(!!cuenta.welcome_enabled);
  const [paso, setPaso] = useState(cuenta.handoff_message || deSerie.handoff_message);
  const id = useId();
  const nombre = cuenta.username ? `@${cuenta.username}` : cuenta.ig_user_id;

  const hacer = async (fn: () => Promise<unknown>, bien: string) => {
    try { await fn(); toast({ title: bien }); recargar(); return true; } catch (e) { toast({ title: mensajeDe(e), variant: 'destructive' }); return false; }
  };

  const cambiarPalabras = async (fn: () => Promise<{ data?: { cuenta_apagada: boolean } }>, bien: string) => {
    let apagada = false;
    const ok = await hacer(async () => { apagada = !!(await fn()).data?.cuenta_apagada; }, bien);
    if (apagada) toast({ title: `${nombre} se ha apagado`, description: 'No le queda ninguna palabra clave encendida.' });
    return ok;
  };

  return (
    <section aria-label={nombre}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card p-4 lg:px-6">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 truncate text-lg font-semibold"><InstagramLogo size={24} className="shrink-0 text-muted-foreground" aria-hidden />{nombre}</h2>
          <p className="text-sm text-muted-foreground">{cuenta.active ? 'Encendida: contesta sola' : 'Apagada: guarda lo que llega y no contesta'}</p>
        </div>
        <Button type="button" data-recorrido="instagram-encender" variant={cuenta.active ? 'outline' : 'default'}
          onClick={() => hacer(() => instagramApi.encender(cuenta.id, !cuenta.active), cuenta.active ? 'Apagada' : 'Encendida')}>
          {cuenta.active ? 'Apagar' : 'Encender'}
        </Button>
        {(cuenta.token_error || cuenta.webhook_error) && (
          <p className="w-full text-sm text-warning-soft-foreground">
            <Warning size={16} className="mr-1 inline" aria-hidden />
            {cuenta.token_error || `Meta no deja recibir sus avisos: ${cuenta.webhook_error}`}
          </p>
        )}
      </div>

      <Seccion titulo="Palabras clave" data-recorrido="instagram-palabras"
        accion={<Button type="button" variant="outline" onClick={() => setRegla({ ...REGLA_NUEVA })}><Plus aria-hidden /> Añadir</Button>}>
        {cuenta.reglas.length === 0 && !regla && <p className="text-sm text-muted-foreground">Aún no hay ninguna. Empieza por «info».</p>}
        <ul className="divide-y divide-border">
          {cuenta.reglas.map((r) => (
            <li key={r.id} className="flex items-start justify-between gap-3 py-2">
              <div className="min-w-0 flex-1 text-sm">
                <p><strong className="uppercase">{r.keyword}</strong> <span className="text-xs text-muted-foreground">{DONDE[r.applies_to]}{r.active ? '' : ' · apagada'}</span></p>
                <p className="whitespace-pre-wrap break-words text-muted-foreground">{r.private_message}</p>
                {r.public_reply && <p className="break-words text-xs text-muted-foreground">En público: {r.public_reply}</p>}
              </div>
              <div className="flex gap-1">
                <Button type="button" variant="ghost" size="icon" aria-label={`Editar ${r.keyword}`} onClick={() => setRegla({ ...r })}><PencilSimple aria-hidden /></Button>
                <Button type="button" variant="ghost" size="icon" aria-label={`Quitar ${r.keyword}`} onClick={() => setQuitar(r)}><Trash aria-hidden /></Button>
              </div>
            </li>
          ))}
        </ul>
        {regla && (
          <form className="mt-3 space-y-3 border-t border-border pt-4" onSubmit={async (e) => {
            e.preventDefault();
            if (guardando) return;
            setGuardando(true);
            if (await cambiarPalabras(() => instagramApi.guardarRegla(cuenta.id, regla), 'Palabra guardada')) setRegla(null);
            setGuardando(false);
          }}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Palabra" htmlFor={`${id}-palabra`}>
                <input id={`${id}-palabra`} className={inputClass} value={regla.keyword} maxLength={60} disabled={!!regla.id} onChange={(e) => setRegla({ ...regla, keyword: e.target.value })} />
              </Field>
              <Field label="Dónde vale" htmlFor={`${id}-donde`}>
                <Select id={`${id}-donde`} value={regla.applies_to} onChange={(v) => setRegla({ ...regla, applies_to: v })} options={OPCIONES_DONDE} />
              </Field>
            </div>
            <Field label="Mensaje por privado" hint="Acábalo con una pregunta: lo que conteste es lo que busca." htmlFor={`${id}-privado`}>
              <textarea id={`${id}-privado`} className={AREA} rows={3} maxLength={900} value={regla.private_message} onChange={(e) => setRegla({ ...regla, private_message: e.target.value })} />
            </Field>
            <Field label="Respuesta en público al comentario (opcional)" htmlFor={`${id}-publico`}>
              <input id={`${id}-publico`} className={inputClass} maxLength={900} value={regla.public_reply || ''} onChange={(e) => setRegla({ ...regla, public_reply: e.target.value || null })} />
            </Field>
            <Casilla marcada={regla.active} onCambiar={(v) => setRegla({ ...regla, active: v })} etiqueta="Encendida" />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setRegla(null)}>Cancelar</Button>
              <Button type="submit" disabled={guardando || !regla.keyword.trim() || !regla.private_message.trim()}>Guardar palabra</Button>
            </div>
          </form>
        )}
      </Seccion>

      <SeccionesLadoALado>
        <Seccion titulo="Los otros dos mensajes" data-recorrido="instagram-mensajes">
          <div className="space-y-3">
            <Casilla marcada={saluda} onCambiar={setSaluda} etiqueta="Contestar también a quien escribe sin palabra clave"
              descripcion={saluda ? undefined : 'Ahora no se les contesta: su mensaje os espera en Instagram.'} />
            {saluda && (
              <Field label="Bienvenida" hint="También la recibirá un alumno que escriba con una duda, y si contesta entrará como prospecto." htmlFor={`${id}-bienvenida`}>
                <textarea id={`${id}-bienvenida`} className={AREA} rows={3} maxLength={900} value={bienvenida} onChange={(e) => setBienvenida(e.target.value)} />
              </Field>
            )}
            <Field label="Cuando dice qué busca y pasa al equipo" htmlFor={`${id}-paso`}>
              <textarea id={`${id}-paso`} className={AREA} rows={3} maxLength={900} value={paso} onChange={(e) => setPaso(e.target.value)} />
            </Field>
            <div className="flex justify-end">
              <Button type="button" variant="outline"
                onClick={() => hacer(() => instagramApi.guardarTextos(cuenta.id, { welcome_message: bienvenida, handoff_message: paso, welcome_enabled: saluda }), 'Mensajes guardados')}>
                Guardar mensajes
              </Button>
            </div>
          </div>
        </Seccion>
        <Probar cuenta={cuenta} />
      </SeccionesLadoALado>
      <Conversaciones cuentaId={cuenta.id} />

      <ConfirmDialog
        open={!!quitar}
        title={`Quitar «${quitar?.keyword}»`}
        message="Quien comente o escriba esa palabra dejará de recibir su mensaje."
        confirmLabel="Quitar"
        tone="destructive"
        onCancel={() => setQuitar(null)}
        onConfirm={async () => {
          if (quitar?.id) await cambiarPalabras(() => instagramApi.borrarRegla(cuenta.id, quitar.id as number), 'Palabra quitada');
          setQuitar(null);
        }}
      />
    </section>
  );
}

type Linea = { de: 'persona' | 'crm' | 'nota'; texto: string };

function Probar({ cuenta }: { cuenta: CuentaInstagram }) {
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [paso, setPaso] = useState<Paso>('nuevo');
  const [donde, setDonde] = useState<'comment' | 'dm'>('comment');
  const [palabra, setPalabra] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const enviar = async () => {
    const t = texto.trim();
    if (!t) return;
    try {
      const { data } = await instagramApi.probar(cuenta.id, { texto: t, paso, donde, palabra });
      if (!data) return;
      const nuevas: Linea[] = [{ de: 'persona', texto: donde === 'comment' ? `(comentario) ${t}` : t }];
      if (data.publica) nuevas.push({ de: 'crm', texto: `(en público) ${data.publica}` });
      if (data.respuesta) nuevas.push({ de: 'crm', texto: data.respuesta });
      if (data.entregar) nuevas.push({ de: 'nota', texto: 'Aquí entraría como prospecto y se avisaría a quien le toque.' });
      if (!data.respuesta) nuevas.push({ de: 'nota', texto: data.avisar ? 'No contesta: ya la lleva el equipo. Si nadie le ha escrito en un día, se avisa a su gestora.' : 'No contesta.' });
      setLineas((l) => [...l, ...nuevas]);
      setPaso(data.paso);
      if (data.respuesta) setPalabra(data.palabra ?? null);
      setTexto('');
      if (data.respuesta) setDonde('dm');
    } catch (e) { toast({ title: mensajeDe(e), variant: 'destructive' }); }
  };
  return (
    <Seccion titulo="Probar (no envía nada)" data-recorrido="instagram-probar"
      accion={<Button type="button" variant="ghost" size="sm" onClick={() => { setLineas([]); setPaso('nuevo'); setDonde('comment'); setPalabra(null); }}>Empezar de nuevo</Button>}>
      <div aria-live="polite" className="min-h-36 space-y-2 rounded-md bg-muted/40 p-3 text-sm">
        {lineas.length === 0 && <p className="text-muted-foreground">Escribe «info» como si comentaras en un post.</p>}
        {lineas.map((l, i) => l.de === 'nota'
          ? <p key={i} className="text-center text-xs text-muted-foreground">{l.texto}</p>
          : <p key={i} className={`w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-lg px-3 py-1.5 ${l.de === 'crm' ? 'ml-auto bg-primary text-primary-foreground' : 'border border-border bg-card'}`}>{l.texto}</p>)}
      </div>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
        <Select ariaLabel="Dónde escribe" className="w-32 shrink-0" value={donde} onChange={setDonde}
          options={[{ value: 'comment', label: 'Comentario' }, { value: 'dm', label: 'Mensaje' }]} />
        <input aria-label="Texto de prueba" className={inputClass} value={texto} maxLength={1000} onChange={(e) => setTexto(e.target.value)} />
        <Button type="submit" variant="outline" size="icon" className="shrink-0" aria-label="Probar"><PaperPlaneRight aria-hidden /></Button>
      </form>
    </Seccion>
  );
}

function Conversaciones({ cuentaId }: { cuentaId: number }) {
  const [filas, setFilas] = useState<Conversacion[] | null>(null);
  const [error, setError] = useState(false);
  const cargar = useCallback(async () => {
    try {
      const r = await instagramApi.conversaciones(cuentaId);
      setFilas(r.data ?? []);
      setError(false);
    } catch { setError(true); }
  }, [cuentaId]);
  useEffect(() => { cargar(); }, [cargar]);
  return (
    <Seccion titulo="Últimas conversaciones" data-recorrido="instagram-conversaciones"
      accion={<Button type="button" variant="ghost" size="sm" onClick={cargar}>Actualizar</Button>}>
      {error && <NoSeHaPodidoLeer que="las conversaciones" onReintentar={cargar} />}
      {!filas && !error && <p role="status" className="text-sm text-muted-foreground">Cargando…</p>}
      {filas?.length === 0 && <p className="text-sm text-muted-foreground">Todavía no ha escrito nadie.</p>}
      <ul className="divide-y divide-border">
        {(filas || []).map((f) => (
          <li key={f.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <div className="min-w-0">
              <p className="font-medium">{f.nombre || (f.username ? `@${f.username}` : 'Sin nombre')} <span className="text-xs font-normal text-muted-foreground">{f.step !== 'entregado' && f.paused_until && new Date(f.paused_until) > new Date() ? 'Le está contestando el equipo' : PASO[f.step]}</span></p>
              <p className="truncate text-muted-foreground">{f.ultimo}</p>
              {f.lead_error && <p className="text-xs text-destructive">No se ha podido crear su ficha. Contéstale desde Instagram y créala a mano.</p>}
              {f.ultimo_error && <p className="text-xs text-destructive">No salió: {f.ultimo_error}</p>}
            </div>
            {f.lead_id && <Link className="shrink-0 text-xs text-primary hover:underline" to={`/prospectos/${f.lead_id}`}>Ver prospecto</Link>}
          </li>
        ))}
      </ul>
    </Seccion>
  );
}
