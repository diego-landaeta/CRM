import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowSquareOut, InstagramLogo, PaperPlaneRight, PencilSimple, Plus, Trash, Warning } from '@phosphor-icons/react';
import { useCampusDeLaPantalla } from '@/shared/hooks/useCampusDeLaPantalla';
import ElegirCampus from '@/shared/components/ui/ElegirCampus';
import ConfirmDialog from '@/shared/components/ui/ConfirmDialog';
import AvisoEnPruebas from '@/shared/components/ui/EnPruebas';
import PageHeader from '@/shared/components/ui/PageHeader';
import VerRecorrido from '@/shared/components/ui/VerRecorrido';
import usePermission from '@/shared/hooks/usePermission';
import { toast } from '@/shared/hooks/useToast';
import {
  instagramApi, type Conversacion, type CuentaInstagram, type EstadoInstagram, type Paso, type Regla,
} from '../api/instagram.api';

/**
 * Instagram con palabras clave (épica #464): conectar la cuenta del campus, qué
 * se contesta a cada palabra, un chat de prueba que no envía nada y las últimas
 * conversaciones. Sin IA: lo que se escribe aquí es lo que se manda, tal cual.
 */

const BOTON = 'inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-sm font-medium hover:bg-muted disabled:opacity-50';
const PRIMARIO = 'inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50';
const CAMPO = 'w-full rounded-md border border-border bg-background px-3 py-2 text-sm';
const TARJETA = 'space-y-3 rounded-lg border border-border bg-card p-4';
const REGLA_NUEVA: Regla = { keyword: '', applies_to: 'both', private_message: '', public_reply: null, active: true };
const DONDE = { both: 'Comentarios y mensajes', comment: 'Solo comentarios', dm: 'Solo mensajes' };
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
  const [error, setError] = useState<string | null>(null);

  const pedida = useRef(0);

  const cargar = useCallback(async () => {
    const esta = ++pedida.current; // si se cambia de campus a media carga, la respuesta vieja se tira
    if (!campus.id || !puede) return;
    try {
      const r = await instagramApi.listar(campus.id);
      if (esta !== pedida.current) return;
      setEstado(r.data ?? null);
      setError(null);
    } catch (e) { if (esta === pedida.current) setError(mensajeDe(e)); }
  }, [campus.id, puede]);
  useEffect(() => { setEstado(null); setError(null); cargar(); }, [cargar]);

  if (!puede) return <p className="p-6 text-sm text-muted-foreground">Conectar Instagram es cosa de administración.</p>;
  return (
    <div className="space-y-4 pb-8">
      <PageHeader title="Instagram" subtitle="Palabras clave en comentarios y mensajes" />
      <ElegirCampus campus={campus} que="su Instagram" />
      <AvisoEnPruebas que="Instagram" />
      <VerRecorrido id="instagram" />
      {!campus.id && <p className="text-sm text-muted-foreground">Elige un campus para ver su Instagram.</p>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          No se ha podido cargar Instagram: {error} <button type="button" onClick={cargar} className="underline">Reintentar</button>
        </p>
      )}
      {campus.id && !estado && !error && <p role="status" className="text-sm text-muted-foreground">Cargando Instagram…</p>}
      {campus.id && estado && (
        <>
          {estado.cuentas.map((c) => <Cuenta key={c.id} cuenta={c} deSerie={estado.textos_de_serie} recargar={cargar} />)}
          <Conectar key={campus.id} projectId={campus.id} primera={estado.cuentas.length === 0} hecho={cargar} />
        </>
      )}
    </div>
  );
}

function Conectar({ projectId, primera, hecho }: { projectId: number; primera: boolean; hecho: () => void }) {
  const [token, setToken] = useState('');
  const [enviando, setEnviando] = useState(false);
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
    <details open={primera} className={TARJETA} data-recorrido="instagram-conectar">
      <summary className="cursor-pointer text-sm font-semibold">{primera ? 'Conectar el Instagram del campus' : 'Conectar otra cuenta o renovar su token'}</summary>
      <ol className="list-inside list-decimal space-y-1 text-sm text-muted-foreground">
        <li>Abre la app del CRM en <a className="text-primary hover:underline" href="https://developers.facebook.com/apps/" target="_blank" rel="noopener noreferrer">developers.facebook.com <ArrowSquareOut size={11} className="inline" /></a>.</li>
        <li>Entra en Instagram › Configuración de la API con inicio de sesión de Instagram.</li>
        <li>En «Generar tokens de acceso», añade la cuenta del campus y genera su token.</li>
        <li>Pégalo aquí. Se guarda cifrado y no se vuelve a enseñar.</li>
      </ol>
      <div className="flex flex-wrap gap-2">
        <input type="password" autoComplete="off" aria-label="Token de Instagram" value={token} onChange={(e) => setToken(e.target.value)} className={`${CAMPO} max-w-md`} />
        <button type="button" className={PRIMARIO} disabled={enviando || token.trim().length < 20} onClick={conectar}>{enviando ? 'Conectando…' : 'Conectar'}</button>
      </div>
    </details>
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
    <section aria-label={nombre} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4">
        <div className="flex items-center gap-3">
          <InstagramLogo size={24} weight="duotone" className="text-primary" aria-hidden />
          <div>
            <h2 className="text-lg font-bold">{nombre}</h2>
            <p className="text-xs text-muted-foreground">{cuenta.active ? 'Encendida: contesta sola' : 'Apagada: guarda lo que llega y no contesta'}</p>
          </div>
        </div>
        <button type="button" data-recorrido="instagram-encender" className={cuenta.active ? BOTON : PRIMARIO}
          onClick={() => hacer(() => instagramApi.encender(cuenta.id, !cuenta.active), cuenta.active ? 'Apagada' : 'Encendida')}>
          {cuenta.active ? 'Apagar' : 'Encender'}
        </button>
        {(cuenta.token_error || cuenta.webhook_error) && (
          <p className="w-full text-sm text-warning-soft-foreground">
            <Warning size={14} className="mr-1 inline" />
            {cuenta.token_error || `Meta no deja recibir sus avisos: ${cuenta.webhook_error}`}
          </p>
        )}
      </div>

      <div className={TARJETA} data-recorrido="instagram-palabras">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Palabras clave</h3>
          <button type="button" className={BOTON} onClick={() => setRegla({ ...REGLA_NUEVA })}><Plus size={14} /> Añadir</button>
        </div>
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
                <button type="button" className={BOTON} aria-label={`Editar ${r.keyword}`} onClick={() => setRegla({ ...r })}><PencilSimple size={14} /></button>
                <button type="button" className={BOTON} aria-label={`Quitar ${r.keyword}`} onClick={() => setQuitar(r)}><Trash size={14} /></button>
              </div>
            </li>
          ))}
        </ul>
        {regla && (
          <form className="space-y-2 rounded-md border border-border p-3" onSubmit={async (e) => {
            e.preventDefault();
            if (guardando) return;
            setGuardando(true);
            if (await cambiarPalabras(() => instagramApi.guardarRegla(cuenta.id, regla), 'Palabra guardada')) setRegla(null);
            setGuardando(false);
          }}>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="text-xs font-medium">Palabra
                <input className={CAMPO} value={regla.keyword} maxLength={60} disabled={!!regla.id} onChange={(e) => setRegla({ ...regla, keyword: e.target.value })} />
              </label>
              <label className="text-xs font-medium">Dónde vale
                <select className={CAMPO} value={regla.applies_to} onChange={(e) => setRegla({ ...regla, applies_to: e.target.value as Regla['applies_to'] })}>
                  {Object.entries(DONDE).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                </select>
              </label>
            </div>
            <label className="block text-xs font-medium">Mensaje por privado (acábalo con una pregunta)
              <textarea className={CAMPO} rows={3} maxLength={900} value={regla.private_message} onChange={(e) => setRegla({ ...regla, private_message: e.target.value })} />
            </label>
            <label className="block text-xs font-medium">Respuesta en público al comentario (opcional)
              <input className={CAMPO} maxLength={900} value={regla.public_reply || ''} onChange={(e) => setRegla({ ...regla, public_reply: e.target.value || null })} />
            </label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={regla.active} onChange={(e) => setRegla({ ...regla, active: e.target.checked })} /> Encendida</label>
            <div className="flex gap-2">
              <button type="submit" className={PRIMARIO} disabled={guardando || !regla.keyword.trim() || !regla.private_message.trim()}>Guardar palabra</button>
              <button type="button" className={BOTON} onClick={() => setRegla(null)}>Cancelar</button>
            </div>
          </form>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className={TARJETA} data-recorrido="instagram-mensajes">
          <h3 className="text-sm font-semibold">Los otros dos mensajes</h3>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={saluda} onChange={(e) => setSaluda(e.target.checked)} /> Contestar también a quien escribe sin palabra clave
          </label>
          {saluda ? (
            <label className="block text-xs font-medium">Bienvenida
              <textarea className={CAMPO} rows={3} maxLength={900} value={bienvenida} onChange={(e) => setBienvenida(e.target.value)} />
              <span className="font-normal text-muted-foreground">También la recibirá un alumno que escriba con una duda, y si contesta entrará como prospecto.</span>
            </label>
          ) : <p className="text-xs text-muted-foreground">Ahora no se les contesta: su mensaje os espera en Instagram.</p>}
          <label className="block text-xs font-medium">Cuando dice qué busca y pasa al equipo
            <textarea className={CAMPO} rows={3} maxLength={900} value={paso} onChange={(e) => setPaso(e.target.value)} />
          </label>
          <button type="button" className={PRIMARIO}
            onClick={() => hacer(() => instagramApi.guardarTextos(cuenta.id, { welcome_message: bienvenida, handoff_message: paso, welcome_enabled: saluda }), 'Mensajes guardados')}>
            Guardar mensajes
          </button>
        </div>
        <Probar cuenta={cuenta} />
      </div>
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
  const [texto, setTexto] = useState('');
  const enviar = async () => {
    const t = texto.trim();
    if (!t) return;
    try {
      const { data } = await instagramApi.probar(cuenta.id, { texto: t, paso, donde });
      if (!data) return;
      const nuevas: Linea[] = [{ de: 'persona', texto: donde === 'comment' ? `(comentario) ${t}` : t }];
      if (data.publica) nuevas.push({ de: 'crm', texto: `(en público) ${data.publica}` });
      if (data.respuesta) nuevas.push({ de: 'crm', texto: data.respuesta });
      if (data.entregar) nuevas.push({ de: 'nota', texto: 'Aquí entraría como prospecto y se avisaría a quien le toque.' });
      if (!data.respuesta) nuevas.push({ de: 'nota', texto: data.avisar ? 'No contesta: ya la lleva el equipo. Si nadie le ha escrito en un día, se avisa a su gestora.' : 'No contesta.' });
      setLineas((l) => [...l, ...nuevas]);
      setPaso(data.paso);
      setTexto('');
      if (data.respuesta) setDonde('dm');
    } catch (e) { toast({ title: mensajeDe(e), variant: 'destructive' }); }
  };
  return (
    <div className={TARJETA} data-recorrido="instagram-probar">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Probar (no envía nada)</h3>
        <button type="button" className="text-xs text-primary hover:underline" onClick={() => { setLineas([]); setPaso('nuevo'); setDonde('comment'); }}>Empezar de nuevo</button>
      </div>
      <div aria-live="polite" className="min-h-[9rem] space-y-1.5 rounded-md bg-muted/40 p-3 text-sm">
        {lineas.length === 0 && <p className="text-muted-foreground">Escribe «info» como si comentaras en un post.</p>}
        {lineas.map((l, i) => l.de === 'nota'
          ? <p key={i} className="text-center text-xs text-muted-foreground">{l.texto}</p>
          : <p key={i} className={`w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-lg px-3 py-1.5 ${l.de === 'crm' ? 'ml-auto bg-primary text-primary-foreground' : 'border border-border bg-card'}`}>{l.texto}</p>)}
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
        <select aria-label="Dónde escribe" className="rounded-md border border-border bg-background px-2 text-sm" value={donde} onChange={(e) => setDonde(e.target.value as 'comment' | 'dm')}>
          <option value="comment">Comentario</option>
          <option value="dm">Mensaje</option>
        </select>
        <input aria-label="Texto de prueba" className={CAMPO} value={texto} maxLength={1000} onChange={(e) => setTexto(e.target.value)} />
        <button type="submit" className={PRIMARIO} aria-label="Probar"><PaperPlaneRight size={14} /></button>
      </form>
    </div>
  );
}

function Conversaciones({ cuentaId }: { cuentaId: number }) {
  const [filas, setFilas] = useState<Conversacion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cargar = useCallback(async () => {
    try {
      const r = await instagramApi.conversaciones(cuentaId);
      setFilas(r.data ?? []);
      setError(null);
    } catch (e) { setError(mensajeDe(e)); }
  }, [cuentaId]);
  useEffect(() => { cargar(); }, [cargar]);
  return (
    <div className={TARJETA} data-recorrido="instagram-conversaciones">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Últimas conversaciones</h3>
        <button type="button" className="text-xs text-primary hover:underline" onClick={cargar}>Actualizar</button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">No se han podido cargar: {error}</p>}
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
    </div>
  );
}
