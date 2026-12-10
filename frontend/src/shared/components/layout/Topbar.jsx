import { lazy, Suspense } from 'react';
import { useLocation } from 'react-router-dom';
import { useProjectContext } from '@/contexts/ProjectContext';
import { tituloDeRuta } from '@/shared/lib/rutasTitulos';
import { cn } from '@/shared/lib/utils';
import { useCabecera } from './CabeceraContext';
import SelectorProyecto from './SelectorProyecto';
import BotonRecorrido from './BotonRecorrido';

const NotificationsBell = lazy(() => import('./NotificationsBell'));

/**
 * La cabecera: donde estoy, en que marca, y que puedo hacer aqui.
 *
 * No existia. Cada pantalla dibujaba su propio titulo dentro del contenido,
 * cada una a su manera, y no habia ninguna barra arriba — por eso al bajar por
 * una tabla larga se perdia la referencia de donde estabas.
 *
 * El titulo sale de dos sitios, en este orden:
 *
 *  1. Lo que pinta la pantalla con `PageHeader` en el hueco de aqui, que es lo
 *     mas concreto — puede llevar el nombre del cliente que se esta viendo.
 *  2. Si la pantalla no trae cabecera, el mapa de rutas: el mismo que nombra la
 *     pestana del navegador, asi que una pantalla no se llama de dos formas.
 *
 * Las acciones de la pantalla suben aqui. Antes competian con el titulo en una
 * fila dentro del contenido; arriba estan siempre en el mismo sitio, se vea la
 * pantalla que se vea.
 */
export default function Topbar({ className }) {
  const { pathname } = useLocation();
  const { activeProject } = useProjectContext();
  const ctx = useCabecera();
  const ocupado = !!ctx?.ocupado;
  const titulo = tituloDeRuta(pathname);

  return (
    <header
      className={cn(
        'sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur',
        'supports-[backdrop-filter]:bg-background/80',
        // En el móvil, blanca y opaca, como la barra de abajo (#1441).
        'max-lg:bg-card max-lg:backdrop-blur-none max-lg:supports-[backdrop-filter]:bg-card',
        className,
      )}
    >
      {/* Una fila de 56 px en el móvil y en el PC. En el móvil (#1441) el menú y el
          selector de proyecto viven en «Más», en la barra de abajo: aquí quedan el
          título, los botones de la pantalla y la campana. Antes eran dos filas
          porque el selector se montaba encima de «Nuevo» (#106). */}
      <div className="flex min-h-14 items-center gap-x-2.5 gap-y-2 px-4 py-2 lg:gap-x-3 lg:px-6">

        {/* El hueco que usa `PageHeader`. Va siempre montado —aunque no se vea—
            para que la pantalla lo encuentre en cuanto se pinta. */}
        <div
          ref={ctx?.registrarHueco}
          /* `flex-wrap` en el móvil: si los botones no caben junto al título, bajan a
             otra línea. Sin él se comían todo el ancho y el título se quedaba en 0 px
             (Ventas, Feedback, Tareas: tres botones). */
          className={cn('min-w-0 flex-wrap items-center gap-3 sm:flex-nowrap', ocupado ? 'flex flex-1 basis-auto' : 'hidden')}
        />

        {/* Pantalla sin cabecera propia: el nombre de la ruta.
            Si la ruta no esta en el mapa —un enlace roto, un 404— no se pinta
            un <h1> vacio: la pantalla ya trae el suyo y saldrian dos. */}
        {!ocupado && (
          <div className="min-w-0 flex-1 basis-auto">
            {titulo && (
              <h1 className="truncate text-base font-semibold leading-tight max-lg:text-[17px]">{titulo}</h1>
            )}
          </div>
        )}

        {/* En qué marca estás, Y cómo cambiarla.
            Era una píldora que solo informaba: para cambiar de marca había que
            bajar al menú lateral — donde además el nombre salía otras dos veces
            (#79, punto 2). Ahora sale una vez y desde aquí se cambia. */}
        <SelectorProyecto className="min-w-0 flex-shrink-0 max-lg:hidden" />

        {/* La campana estaba al fondo del menu lateral, junto al usuario. Aqui
            arriba es donde se busca, y se ve sin desplegar nada. */}
        <div className="flex flex-shrink-0 items-center gap-1.5">
          {/* «Recorrido» (CRM#1012): el de esta pantalla y el general según el
              rol. Siempre aquí, en todas las pantallas; ninguno se abre solo. */}
          <BotonRecorrido />
          {/* En el móvil, la campana solo en Hoy (#1441); en el resto de pantallas
              los avisos están a un toque, en Hoy y en «Más». */}
          <div className={cn('flex', pathname !== '/' && 'max-lg:hidden')}>
            <Suspense fallback={null}>
              <NotificationsBell enMovil />
            </Suspense>
          </div>
        </div>
      </div>
    </header>
  );
}
