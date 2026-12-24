import { useCallback, useEffect, useState } from 'react';
import { ArrowCounterClockwise, CaretDown, CaretRight, PaperPlaneTilt } from '@phosphor-icons/react';
import { toast } from '@/shared/hooks/useToast';
import {
  correosAutomaticosApi,
  type CorreoAutomatico,
  type CorreoCampoEstado,
} from '../../api/correos-automaticos.api';

/**
 * Configuración → «Correos automáticos» (#1203): informe mensual a la
 * gestoría y facturas de colaboradores — encendido, destinatarios, día y
 * hora desde la pantalla. Mismo patrón que «Avisos del sistema»
 * (CRM#1275): la pantalla manda, el `.env` queda de reserva, y cada campo
 * dice de dónde sale. La copia diaria NO está aquí (bloqueada por Diego,
 * 03/12/2026): esa es CRM#745 / CRM-ISEIE#440, no esta pantalla.
 *
 * Solo con `correos_automaticos.view`/`.configurar` (de serie, admin).
 */

type CampoTipo = 'booleano' | 'correos' | 'texto' | 'numero' | 'hora';

const CAMPO_META: Record<string, { etiqueta: string; tipo: CampoTipo; placeholder?: string }> = {
  activo: { etiqueta: 'Encendido', tipo: 'booleano' },
  destinatarios: { etiqueta: 'Destinatarios', tipo: 'correos', placeholder: 'correo@empresa.com, otro@empresa.com' },
  destinatariosCedia: { etiqueta: 'Destinatarios (CEDIA)', tipo: 'correos', placeholder: 'correo@cedia.com' },
  empresas: { etiqueta: 'Empresas', tipo: 'texto', placeholder: 'serie-a, serie-b' },
  dia: { etiqueta: 'Día del mes', tipo: 'numero' },
  hora: { etiqueta: 'Hora', tipo: 'hora' },
};

const ORIGEN: Record<CorreoCampoEstado['origen'], string> = {
  pantalla: 'del CRM',
  servidor: 'del servidor',
  defecto: 'sin configurar',
};

const cuando = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

function CampoCorreo({ campo, estado, valor, onCambio, onQuitar }: {
  campo: string; estado: CorreoCampoEstado; valor: string;
  onCambio: (v: string) => void; onQuitar: () => void;
}) {
  const meta = CAMPO_META[campo];
  const id = `correo-${campo}`;
  const pie = estado.origen === 'pantalla'
    ? `Puesto en el CRM${estado.cambiadoEn ? ` el ${cuando(estado.cambiadoEn)}` : ''}. Sin él: ${estado.servidor ? `${estado.servidor} (del servidor)` : 'no sale nada (sin configurar)'}.`
    : estado.origen === 'servidor'
      ? 'Sale del servidor (su variable en el .env). Si lo cambias aquí, manda el CRM.'
      : 'Sin configurar en ningún sitio. Si lo pones aquí, manda el CRM.';

  return (
    <div className="py-2.5 border-t border-border/60 first:border-t-0">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={id} className="text-sm font-medium flex-1 min-w-[160px]">{meta.etiqueta}</label>
        <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${estado.origen === 'pantalla'
          ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}
        >{ORIGEN[estado.origen]}</span>
        {meta.tipo === 'booleano' ? (
          <label className="inline-flex items-center gap-2 h-8">
            <input id={id} type="checkbox" checked={valor === 'true'}
              onChange={(e) => onCambio(e.target.checked ? 'true' : 'false')}
              className="h-4 w-4 rounded border-border" />
            <span className="text-sm">{valor === 'true' ? 'Encendido' : 'Apagado'}</span>
          </label>
        ) : meta.tipo === 'numero' ? (
          <input id={id} type="number" min={1} max={28} value={valor} onChange={(e) => onCambio(e.target.value)}
            className="h-8 w-24 px-2 rounded-md border border-border bg-background text-sm" />
        ) : meta.tipo === 'hora' ? (
          <input id={id} type="time" value={valor} onChange={(e) => onCambio(e.target.value)}
            className="h-8 w-28 px-2 rounded-md border border-border bg-background text-sm" />
        ) : (
          <input id={id} type="text" value={valor} onChange={(e) => onCambio(e.target.value)}
            placeholder={meta.placeholder}
            className="h-8 w-full sm:w-96 px-2 rounded-md border border-border bg-background text-sm" />
        )}
        {estado.origen === 'pantalla' && (
          <button type="button" onClick={onQuitar} title="Quitarlo del CRM: vuelve a mandar el servidor"
            className="inline-flex items-center gap-1 h-8 px-2 rounded-md border border-border text-xs hover:bg-muted">
            <ArrowCounterClockwise size={12} /> Devolver al servidor
          </button>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground mt-1">{pie}</p>
    </div>
  );
}

function CorreoCard({ correo, borrador, onCambio, onQuitar, onGuardar, onDescartar, onProbar, guardando, probando }: {
  correo: CorreoAutomatico; borrador: Record<string, string>;
  onCambio: (campo: string, v: string) => void; onQuitar: (campo: string) => void;
  onGuardar: () => void; onDescartar: () => void; onProbar: () => void;
  guardando: boolean; probando: boolean;
}) {
  const cambiados = Object.keys(borrador).filter((c) => correo.campos[c] && borrador[c] !== correo.campos[c].valor);
  const ultimo = correo.ultimoEnvio;

  return (
    <section className="rounded-md border border-border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold">{correo.nombre}</h4>
          <p className="text-xs text-muted-foreground mt-0.5">{correo.descripcion}</p>
        </div>
        <button type="button" onClick={onProbar} disabled={probando}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-border text-xs font-medium hover:bg-muted disabled:opacity-50 flex-shrink-0">
          <PaperPlaneTilt size={13} /> {probando ? 'Mandando…' : 'Mandar una prueba a mi correo'}
        </button>
      </div>

      <p className="text-[11px] text-muted-foreground mt-2">
        {ultimo
          ? `Último envío: ${ultimo.estado} · ${cuando(ultimo.en)}`
          : 'Sin envíos todavía.'}
      </p>

      {Object.keys(correo.campos).map((campo) => (
        <CampoCorreo key={campo} campo={campo} estado={correo.campos[campo]}
          valor={borrador[campo] ?? correo.campos[campo].valor}
          onCambio={(v) => onCambio(campo, v)} onQuitar={() => onQuitar(campo)} />
      ))}

      {cambiados.length > 0 && (
        <div className="flex items-center gap-2 justify-end mt-3 pt-2 border-t border-border/60">
          <button type="button" onClick={onDescartar} disabled={guardando}
            className="h-8 px-3 rounded-md border border-border text-xs hover:bg-muted">Descartar</button>
          <button type="button" onClick={onGuardar} disabled={guardando}
            className="h-8 px-3 rounded-md bg-primary text-primary-foreground text-xs font-semibold disabled:opacity-50">
            {guardando ? 'Guardando…' : `Guardar (${cambiados.length})`}
          </button>
        </div>
      )}
    </section>
  );
}

export default function CorreosAutomaticosTab() {
  const [correos, setCorreos] = useState<CorreoAutomatico[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [borradores, setBorradores] = useState<Record<string, Record<string, string>>>({});
  const [verPasos, setVerPasos] = useState(false);
  const [guardandoId, setGuardandoId] = useState<string | null>(null);
  const [probandoId, setProbandoId] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const r = await correosAutomaticosApi.listar();
      if (!r.success) throw new Error(r.error || 'No se pudo leer');
      setCorreos(r.data as CorreoAutomatico[]);
      setError(null);
    } catch (e) {
      setError((e as Error)?.message || String(e));
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  const cambiar = (correoId: string, campo: string, v: string) =>
    setBorradores((b) => ({ ...b, [correoId]: { ...(b[correoId] || {}), [campo]: v } }));

  const descartar = (correoId: string) =>
    setBorradores((b) => { const copia = { ...b }; delete copia[correoId]; return copia; });

  async function guardar(correo: CorreoAutomatico) {
    const borrador = borradores[correo.id] || {};
    const cambios: Record<string, string> = {};
    for (const [campo, valor] of Object.entries(borrador)) {
      if (correo.campos[campo] && valor !== correo.campos[campo].valor) cambios[campo] = valor;
    }
    if (!Object.keys(cambios).length) return;
    setGuardandoId(correo.id);
    try {
      const r = await correosAutomaticosApi.guardar(correo.id, cambios);
      if (!r.success) throw new Error(r.error || 'No se pudo guardar');
      setCorreos((lista) => (lista || []).map((c) => (c.id === correo.id ? (r.data as CorreoAutomatico) : c)));
      descartar(correo.id);
      toast({ title: `${correo.nombre}: guardado` });
    } catch (e) {
      toast({ title: 'No se pudo guardar', description: (e as Error)?.message, variant: 'destructive' });
    } finally { setGuardandoId(null); }
  }

  async function quitar(correo: CorreoAutomatico, campo: string) {
    const estado = correo.campos[campo];
    const meta = CAMPO_META[campo];
    if (!window.confirm(`¿Quitar «${meta.etiqueta}» del CRM? Volverá a valer ${estado?.servidor ? `lo del servidor (${estado.servidor})` : 'nada (sin configurar)'}.`)) return;
    setGuardandoId(correo.id);
    try {
      const r = await correosAutomaticosApi.guardar(correo.id, { [campo]: null });
      if (!r.success) throw new Error(r.error || 'No se pudo guardar');
      setCorreos((lista) => (lista || []).map((c) => (c.id === correo.id ? (r.data as CorreoAutomatico) : c)));
      descartar(correo.id);
      toast({ title: 'Devuelto al servidor' });
    } catch (e) {
      toast({ title: 'No se pudo guardar', description: (e as Error)?.message, variant: 'destructive' });
    } finally { setGuardandoId(null); }
  }

  async function probar(correo: CorreoAutomatico) {
    setProbandoId(correo.id);
    try {
      const r = await correosAutomaticosApi.probar(correo.id);
      if (!r.success) throw new Error(r.error || 'No se pudo mandar');
      toast({ title: `Prueba de «${correo.nombre}» mandada a tu correo` });
    } catch (e) {
      toast({ title: 'No se pudo mandar la prueba', description: (e as Error)?.message, variant: 'destructive' });
    } finally { setProbandoId(null); }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-seccion">Correos automáticos</h2>
        <p className="text-normal text-muted-foreground mt-0.5">El informe mensual a la gestoría y los avisos de facturas de colaboradores: encendido, destinatarios y cuándo se mandan. Antes solo se tocaba en el servidor.</p>
      </div>

      <div className="rounded-md bg-muted/40 border border-border p-3 text-xs">
        <button type="button" onClick={() => setVerPasos(!verPasos)} aria-expanded={verPasos}
          className="font-semibold inline-flex items-center gap-1">
          {verPasos ? <CaretDown size={12} /> : <CaretRight size={12} />} Cómo funciona
        </button>
        {verPasos && (
          <ol className="list-decimal list-inside space-y-1.5 pl-1 mt-2 text-muted-foreground">
            <li>Cada campo dice de dónde sale: <strong>del CRM</strong> (puesto aquí), <strong>del servidor</strong> (su variable en el <code>.env</code>) o <strong>sin configurar</strong> (no sale nada).</li>
            <li>Lo que pongas aquí manda sobre el servidor. «Devolver al servidor» lo quita del CRM.</li>
            <li>«Mandar una prueba a mi correo» manda un correo corto solo a ti, aunque el correo esté apagado — no cuenta como el envío real.</li>
            <li>«Último envío» es el envío real más reciente de ese correo, con su resultado.</li>
            <li>Cada cambio queda en el <strong>Registro</strong>: quién y qué campos, sin los valores.</li>
          </ol>
        )}
      </div>

      {error && <p role="alert" className="text-sm text-destructive">No se han podido cargar los correos automáticos: {error}</p>}
      {!correos && !error && <p className="text-sm text-muted-foreground">Cargando…</p>}

      {correos?.map((correo) => (
        <CorreoCard key={correo.id} correo={correo} borrador={borradores[correo.id] || {}}
          onCambio={(campo, v) => cambiar(correo.id, campo, v)}
          onQuitar={(campo) => quitar(correo, campo)}
          onGuardar={() => guardar(correo)}
          onDescartar={() => descartar(correo.id)}
          onProbar={() => probar(correo)}
          guardando={guardandoId === correo.id}
          probando={probandoId === correo.id} />
      ))}
    </div>
  );
}

