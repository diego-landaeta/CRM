// Los iconos del menú del rediseño (#1441), con el mismo trazo que la propuesta:
// 24×24, línea de 1,8 y puntas redondeadas. Se usan como los de Phosphor
// (`size`, `className`); `weight` se acepta y no hace nada.
import type { SVGProps } from 'react';

type Props = Omit<SVGProps<SVGSVGElement>, 'ref'> & { size?: number | string; weight?: string };

function icono(nombre: string, trazo: JSX.Element) {
  const Icono = ({ size = 16, weight: _weight, ...resto }: Props) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...resto}>
      {trazo}
    </svg>
  );
  Icono.displayName = nombre;
  return Icono;
}

export const IconoHoy = icono('IconoHoy', <><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></>);
export const IconoWhatsApp = icono('IconoWhatsApp', <><path d="M21 11.5a8.4 8.4 0 0 1-12.6 7.3L3 21l2.2-5.3A8.4 8.4 0 1 1 21 11.5z"/></>);
export const IconoTareas = icono('IconoTareas', <><path d="m9 11 3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></>);
export const IconoProspectos = icono('IconoProspectos', <><circle cx="9" cy="8" r="4"/><path d="M2 21v-1a6 6 0 0 1 12 0v1"/><path d="M19 8v6M22 11h-6"/></>);
export const IconoVentas = icono('IconoVentas', <><path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/></>);
export const IconoPersonas = icono('IconoPersonas', <><circle cx="9" cy="8" r="4"/><path d="M2 21v-1a6 6 0 0 1 12 0v1"/><path d="M16 3.1a4 4 0 0 1 0 7.8M22 21v-1a6 6 0 0 0-4-5.6"/></>);
export const IconoCobros = icono('IconoCobros', <><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></>);
export const IconoAlumnos = icono('IconoAlumnos', <><path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/></>);
export const IconoCatalogo = icono('IconoCatalogo', <><path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/></>);
export const IconoDiploma = icono('IconoDiploma', <><circle cx="12" cy="9" r="6"/><path d="m9 14-1 8 4-2 4 2-1-8"/></>);
export const IconoDinero = icono('IconoDinero', <><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></>);
export const IconoNota = icono('IconoNota', <><path d="M4 4h16v12l-4 4H4z"/><path d="M16 20v-4h4"/></>);
export const IconoCampana = icono('IconoCampana', <><path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></>);
export const IconoVista = icono('IconoVista', <><path d="M4 6h16M4 12h16M4 18h10"/></>);
export const IconoInformes = icono('IconoInformes', <><path d="M18 20V10M12 20V4M6 20v-6"/></>);
export const IconoAjustes = icono('IconoAjustes', <><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/></>);
export const IconoConexion = icono('IconoConexion', <><path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0z"/><path d="M12 18v4"/></>);
export const IconoAyuda = icono('IconoAyuda', <><circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/></>);
export const IconoAvisos = icono('IconoAvisos', <><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></>);
export const IconoMas = icono('IconoMas', <><path d="M12 5v14M5 12h14"/></>);
export const IconoLink = icono('IconoLink', <><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></>);
export const IconoBuscar = icono('IconoBuscar', <><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></>);
