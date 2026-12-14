import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCircle, Checks, ArrowRight, Info } from '@phosphor-icons/react';
import { Button } from '@/shared/components/ui/button';
import {
  listarAvisos, marcarGrupoLeido, marcarTodasLeidas, type Aviso,
} from '../api/avisos.api';

/**
 * Todas las notificaciones (#111).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * QUE CAMBIA Y POR QUE
 *
 * Diego, el 07/09: 98 sin leer y casi todas la misma —«Revisión diaria: hay
 * cosas sin atar»—. «Si todo avisa, nada avisa».
 *
 * Dos listas, no una. Arriba lo que pide hacer algo; abajo lo que solo hay que
 * saber. Mezclados, un aviso de «tienes un prospecto nuevo» se pierde entre
 * veinte copias del informe diario, y entonces la campana deja de mirarse.
 *
 * Y lo repetido va en una fila con su «×6». El número lo cuenta el servidor en
 * SQL, no esta pantalla: contándolo aquí, con `limit: 100`, un grupo de 200
 * diría «×100».
 * ─────────────────────────────────────────────────────────────────────────────
 */

function haceCuanto(iso: string): string {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'ahora';
  if (s < 3600) return `hace ${Math.floor(s / 60)}m`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `hace ${Math.floor(s / 86400)}d`;
  return new Date(iso).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
}

function Fila({ n, alAbrir }: { n: Aviso; alAbrir: (n: Aviso) => void }) {
  const sinLeer = n.sin_leer > 0;
  return (
    <li>
      <button
        onClick={() => alAbrir(n)}
        className={`w-full text-left px-4 py-3 flex gap-3 hover:bg-muted/40 transition-colors lg:px-6 ${sinLeer ? 'bg-primary/[0.03]' : ''}`}
      >
        <span className={`mt-1.5 w-2 h-2 rounded-full flex-shrink-0 ${sinLeer ? 'bg-primary' : 'border border-border'}`} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start sm:items-center justify-between gap-2">
            <span className={`text-sm sm:truncate ${sinLeer ? 'font-bold' : 'font-medium'} text-foreground`}>
              {n.title}
            </span>
            <span className="text-[11px] text-muted-foreground flex-shrink-0 tabular-nums">{haceCuanto(n.created_at)}</span>
          </div>

          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-[10px] text-muted-foreground font-medium">{n.etiqueta}</span>
            {n.veces > 1 && (
              // El «desde» es lo que convierte «×6» en información: seis veces
              // en un día y seis en dos meses no son lo mismo.
              <span
                className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground tabular-nums"
                title={`${n.veces} avisos iguales, el primero ${haceCuanto(n.desde)}`}
              >
                ×{n.veces}
              </span>
            )}
          </div>

          {n.message && <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{n.message}</p>}
        </div>

        {n.link_path
          ? <ArrowRight size={13} weight="bold" className="text-muted-foreground mt-1 flex-shrink-0" />
          : !sinLeer && <CheckCircle size={13} weight="fill" className="text-success mt-1 flex-shrink-0" />}
      </button>
    </li>
  );
}

function Seccion({
  titulo, ayuda, avisos, alAbrir,
}: { titulo: string; ayuda: string; avisos: Aviso[]; alAbrir: (n: Aviso) => void }) {
  const sinLeer = avisos.filter((n) => n.sin_leer > 0).length;
  return (
    <section>
      <header className="flex h-9 items-center gap-2 border-b border-border/60 bg-muted/30 px-4 lg:px-6">
        <h4 className="text-[12.5px] font-medium text-foreground">{titulo}</h4>
        {sinLeer > 0 && (
          <span className="inline-flex h-[18px] items-center rounded-[6px] bg-primary/10 px-1.5 text-[11px] font-medium text-primary tabular-nums">
            {sinLeer}
          </span>
        )}
        <span className="text-[12px] text-tenue ml-auto hidden sm:inline">{ayuda}</span>
      </header>
      {avisos.length === 0 ? (
        <p className="px-4 py-5 text-sm text-muted-foreground lg:px-6">Nada por aquí.</p>
      ) : (
        <ul className="divide-y divide-border/60">
          {avisos.map((n) => <Fila key={n.grupo} n={n} alAbrir={alAbrir} />)}
        </ul>
      )}
    </section>
  );
}

export default function NotificationsList() {
  const [items, setItems] = useState<Aviso[] | null>(null);
  const [marcando, setMarcando] = useState(false);
  // No se han podido pedir. Se dice, y se deja reintentar: «No tienes
  // notificaciones» con el servidor caído es mentira.
  const [fallo, setFallo] = useState(false);
  const navigate = useNavigate();

  async function cargar() {
    const r = await listarAvisos(100);
    if (r === null) { setFallo(true); return; }
    setFallo(false); setItems(r);
  }
  useEffect(() => { cargar(); }, []);

  async function abrir(n: Aviso) {
    // El grupo entero, no solo la última. Marcando una de seis quedan cinco y
    // el globo no baja: la agrupación sería maquillaje.
    if (n.sin_leer > 0) { try { await marcarGrupoLeido(n.grupo); } catch { /* no crítico */ } }
    if (n.link_path) navigate(n.link_path);
    else cargar();
  }

  async function marcarTodas() {
    setMarcando(true);
    try { await marcarTodasLeidas(); await cargar(); } catch { /* no crítico */ } finally { setMarcando(false); }
  }

  const lista = items || [];
  const hacer = lista.filter((n) => n.clase === 'accion');
  const saber = lista.filter((n) => n.clase !== 'accion');
  const sinLeer = lista.reduce((a, n) => a + n.sin_leer, 0);

  return (
    // Rediseño #1441: una sección de borde a borde, sin tarjeta.
    <div className="border-b border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 pb-2 pt-3.5 lg:px-6">
        <div className="flex items-center gap-2 min-w-0">
          <Bell size={15} weight="duotone" className="text-primary flex-shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-semibold whitespace-nowrap">Todas las notificaciones</h3>
          {sinLeer > 0 && (
            <span className="inline-flex h-[20px] flex-shrink-0 items-center rounded-[6px] bg-primary/10 px-1.5 text-[12px] font-medium text-primary tabular-nums">
              {sinLeer} sin leer
            </span>
          )}
        </div>
        {sinLeer > 0 && (
          <Button variant="outline" size="sm" onClick={marcarTodas} disabled={marcando} className="flex-shrink-0">
            <Checks size={13} weight="bold" aria-hidden="true" /> {marcando ? 'Marcando…' : 'Marcar todas como leídas'}
          </Button>
        )}
      </div>

      {fallo ? (
        <div role="alert" className="flex flex-col items-center gap-3 border-t border-border/60 p-6 text-center text-sm text-muted-foreground">
          <span>No se han podido cargar las notificaciones.</span>
          <Button variant="outline" onClick={cargar}>
            Reintentar
          </Button>
        </div>
      ) : items === null ? (
        <div className="border-t border-border/60 p-6 text-center text-sm text-muted-foreground">Cargando…</div>
      ) : lista.length === 0 ? (
        <div className="border-t border-border/60 p-8 text-center text-sm text-muted-foreground">No tienes notificaciones.</div>
      ) : (
        <div className="max-h-[520px] overflow-y-auto divide-y divide-border/60 border-t border-border/60">
          <Seccion
            titulo="Para hacer" ayuda="Piden que alguien actúe"
            avisos={hacer} alAbrir={abrir}
          />
          <Seccion
            titulo="Para saber" ayuda="Han pasado, no piden nada"
            avisos={saber} alAbrir={abrir}
          />
        </div>
      )}

      {!fallo && items !== null && lista.some((n) => n.veces > 1) && (
        <p className="flex items-center gap-1.5 border-t border-border/60 px-4 py-2 text-[12px] text-muted-foreground lg:px-6">
          <Info size={12} weight="fill" />
          Los avisos que se repiten van juntos. El «×N» es el total, y al abrirlo se marcan todos.
        </p>
      )}
    </div>
  );
}
