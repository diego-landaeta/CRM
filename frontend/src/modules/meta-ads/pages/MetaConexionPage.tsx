import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useProjectContext } from '@/contexts/ProjectContext';
import ConfirmDialog from '@/shared/components/ui/ConfirmDialog';
import EsqueletoDePantalla from '@/shared/components/ui/EsqueletoDePantalla';
import NoSeHaPodidoLeer from '@/shared/components/ui/NoSeHaPodidoLeer';
import PageHeader from '@/shared/components/ui/PageHeader';
import { Button } from '@/shared/components/ui/button';
import { Pantalla, Seccion } from '@/shared/components/ui/Seccion';
import { Fila, Tabla, Td, Th } from '@/shared/components/ui/Tabla';
import usePermission from '@/shared/hooks/usePermission';
import { toast } from '@/shared/hooks/useToast';
import { cn } from '@/shared/lib/utils';
import MetaAppCard from '../components/MetaAppCard';
import { conexionesApi, type AvisosDeMeta, type ConexionesDelCampus } from '../api/conexiones.api';

/**
 * Anuncios › Conexión con Meta: todo lo que pide Meta, en un sitio.
 *   · Arriba, qué tiene conectado cada campus, con su enlace para ponerlo.
 *   · Debajo, lo que es de todo el CRM: la app y la dirección de los avisos.
 */

type Tono = 'bien' | 'aviso' | 'falta';
const TONO: Record<Tono, string> = {
  bien: 'bg-success-soft text-success-soft-foreground',
  aviso: 'bg-warning-soft text-warning-soft-foreground',
  falta: 'bg-muted text-muted-foreground',
};
function Estado({ tono, children }: { tono: Tono; children: string }) {
  return <span className={cn('inline-flex whitespace-nowrap rounded-full px-2 py-px text-xs font-medium', TONO[tono])}>{children}</span>;
}

const mensajeDe = (e: unknown) => {
  const err = e as { data?: { error?: string }; message?: string };
  return err?.data?.error || err?.message || 'Error desconocido';
};

function Celda({ a, nombre, tono, estado, etiqueta }: { a: string; nombre?: string; tono: Tono; estado: string; etiqueta: string }) {
  return (
    <Td>
      <Link to={a} aria-label={`${etiqueta}: ${nombre ? `${nombre}, ` : ''}${estado}`} className="group inline-flex min-h-8 flex-col items-start justify-center gap-0.5">
        {nombre && <span className="group-hover:underline">{nombre}</span>}
        {estado === 'Conectar' ? <span className="font-medium text-primary group-hover:underline">Conectar</span> : <Estado tono={tono}>{estado}</Estado>}
      </Link>
    </Td>
  );
}

const varias = (lista: Array<{ nombre: string }>) => (lista.length > 1 ? `${lista[0].nombre} y ${lista.length - 1} más` : lista[0]?.nombre);

function FilaCampus({ c, vePixel }: { c: ConexionesDelCampus; vePixel: boolean }) {
  const con = `?campus=${c.id}`;
  const falla = (l: Array<{ falla: boolean }>) => l.some((x) => x.falla);
  const encendida = c.instagram.some((i) => i.encendida);
  return (
    <Fila>
      <Td className="font-medium">{c.nombre}</Td>
      <Celda a={`/meta-ads${con}`} etiqueta={`Cuenta de anuncios de ${c.nombre}`} nombre={varias(c.anuncios)}
        tono={!c.anuncios.length ? 'falta' : falla(c.anuncios) ? 'aviso' : 'bien'}
        estado={!c.anuncios.length ? 'Conectar' : falla(c.anuncios) ? 'No sincroniza' : 'Conectada'} />
      <Celda a={`/instagram${con}`} etiqueta={`Instagram de ${c.nombre}`} nombre={varias(c.instagram)}
        tono={!c.instagram.length ? 'falta' : falla(c.instagram) ? 'aviso' : encendida ? 'bien' : 'falta'}
        estado={!c.instagram.length ? 'Conectar' : falla(c.instagram) ? 'Con un fallo' : encendida ? 'Encendida' : 'Conectada, apagada'} />
      {vePixel && (
        <Celda a={`/meta-ads/pixel${con}`} etiqueta={`Píxel de ${c.nombre}`} nombre={c.pixel?.id}
          tono={!c.pixel ? 'falta' : c.pixel.encendido ? 'bien' : 'falta'}
          estado={!c.pixel ? 'Conectar' : !c.pixel.conectado ? 'Falta su token' : c.pixel.encendido ? 'Encendido' : 'Conectado, apagado'} />
      )}
    </Fila>
  );
}

const AVISOS: Record<AvisosDeMeta['estado'], { tono: Tono; estado: string; texto: string }> = {
  sin_app: { tono: 'falta', estado: 'Falta la app', texto: 'Pon primero la app de Meta, aquí abajo.' },
  sin_poner: { tono: 'falta', estado: 'Sin activar', texto: 'Meta todavía no avisa al CRM de los mensajes ni de los comentarios.' },
  incompletos: { tono: 'aviso', estado: 'A medias', texto: 'Falta que avise de los mensajes o de los comentarios. Vuelve a activarlos.' },
  otra: { tono: 'aviso', estado: 'Van a otro sitio', texto: 'La app manda sus avisos a otra dirección:' },
  bien: { tono: 'bien', estado: 'Activados', texto: 'Meta avisa al CRM de cada mensaje y de cada comentario.' },
  error: { tono: 'aviso', estado: 'No se ha podido mirar', texto: 'Meta ha contestado:' },
};

function Avisos({ version }: { version: number }) {
  const { can } = usePermission();
  const [d, setD] = useState<AvisosDeMeta | null>(null);
  const [error, setError] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const cargar = useCallback(() => {
    setError(false);
    conexionesApi.avisos().then((r) => setD(r.data ?? null)).catch(() => setError(true));
  }, []);
  useEffect(() => { cargar(); }, [cargar, version]); // y al cambiar la app de abajo

  const poner = async (cambiar: boolean) => {
    setEnviando(true);
    try {
      const r = await conexionesApi.ponerAvisos(cambiar);
      setD(r.data ?? null);
      toast({ title: 'Avisos activados' });
    } catch (e) { toast({ title: 'No se han activado', description: mensajeDe(e), variant: 'destructive' }); } finally { setEnviando(false); setConfirmar(false); }
  };

  const e = d && AVISOS[d.estado];
  const sePuede = can('meta_ads.app') && d && !['sin_app', 'bien', 'error'].includes(d.estado);
  return (
    <Seccion titulo="Avisos de Instagram"
      detalle="Para que los mensajes y los comentarios lleguen al CRM al momento."
      accion={(
        <>
          <Button type="button" variant="ghost" onClick={cargar}>Comprobar</Button>
          {sePuede && <Button type="button" disabled={enviando} onClick={() => (d.estado === 'otra' ? setConfirmar(true) : poner(false))}>{enviando ? 'Activando…' : 'Activar'}</Button>}
        </>
      )}>
      {error && <p role="alert" className="text-sm text-destructive">No se ha podido mirar. Prueba con «Comprobar».</p>}
      {e && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <Estado tono={e.tono}>{e.estado}</Estado>
          <span className="min-w-0 break-words text-muted-foreground">{e.texto} {d.van_a || d.detalle}</span>
        </p>
      )}
      <ConfirmDialog open={confirmar} onCancel={() => setConfirmar(false)} loading={enviando}
        title="¿Traer los avisos a este CRM?"
        message={`Ahora van a ${d?.van_a}. Meta solo guarda una dirección por app: allí dejarán de llegar.`}
        confirmLabel="Traerlos aquí" onConfirm={() => poner(true)} />
    </Seccion>
  );
}

export default function MetaConexionPage() {
  const { can } = usePermission();
  const puede = can('meta_ads.edit');
  const { activeProject, activeIssuerId } = useProjectContext() as { activeProject: { id?: number } | null; activeIssuerId?: number | null };
  const projectId = activeProject?.id && activeProject.id > 0 ? activeProject.id : undefined;
  const issuerId = projectId ? undefined : activeIssuerId || undefined;
  const [campus, setCampus] = useState<ConexionesDelCampus[] | null>(null);
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  const pedida = useRef(0);

  const cargar = useCallback(() => {
    if (!puede) return;
    const esta = ++pedida.current; // si se cambia de empresa a media carga, la vieja se tira
    setError(false);
    conexionesApi.campus({ projectId, issuerId })
      .then((r) => { if (esta === pedida.current) setCampus(r.data ?? []); })
      .catch(() => { if (esta === pedida.current) setError(true); });
  }, [puede, projectId, issuerId]);
  useEffect(() => { setCampus(null); cargar(); }, [cargar]);

  if (!puede) return <p className="p-6 text-sm text-muted-foreground">Conectar Meta es cosa de administración.</p>;
  const vePixel = can('compras_meta.gestionar');
  return (
    <Pantalla>
      <PageHeader title="Conexión con Meta" subtitle="Lo que tiene conectado cada campus" />
      <Seccion titulo="Por campus" detalle="Pulsa en lo que quieras conectar o cambiar." sinRelleno>
        {error && <NoSeHaPodidoLeer que="las conexiones de los campus" onReintentar={cargar} />}
        {!campus && !error && <EsqueletoDePantalla />}
        {campus?.length === 0 && <p className="px-4 pb-4 text-sm text-muted-foreground lg:px-6">No hay ningún campus aquí.</p>}
        {!!campus?.length && (
          <Tabla>
            <thead><tr><Th>Campus</Th><Th>Cuenta de anuncios</Th><Th>Instagram</Th>{vePixel && <Th>Píxel</Th>}</tr></thead>
            <tbody>{campus.map((c) => <FilaCampus key={c.id} c={c} vePixel={vePixel} />)}</tbody>
          </Tabla>
        )}
      </Seccion>
      <Avisos version={version} />
      {can('meta_ads.app') && <div className="bg-card px-4 pb-4 lg:px-6"><MetaAppCard alCambiar={() => setVersion((n) => n + 1)} /></div>}
    </Pantalla>
  );
}
