import type { RecorridoCobros } from '@/shared/lib/recorridosCobros';
import { FINAL_RECORRIDO as FINAL, anclaje } from '@/shared/lib/recorridosComun';

/**
 * EL RECORRIDO DE «REPORTES» (rediseño #1441). La pantalla queda con una fila
 * de periodo, la franja de cifras y los bloques del informe de borde a borde;
 * el recorrido cuenta esa forma nueva.
 *
 * El mismo modelo que `recorridosSoporte.ts`; se registra en
 * `recorridosCobros.ts`. Solo con el permiso de ver reportes.
 */

export type IdRecorridoReportes = 'reportes';

type RecorridoReportes = Omit<RecorridoCobros, 'id'> & { id: IdRecorridoReportes };

export const RECORRIDOS_REPORTES: Record<IdRecorridoReportes, RecorridoReportes> = {
  reportes: {
    id: 'reportes',
    rutas: ['/informes'],
    titulo: 'Reportes',
    permiso: 'reports.view',
    pantalla: ['modules/reports/pages/ReportsPage.tsx'],
    pasos: [
      {
        titulo: 'Qué es esta pantalla',
        texto: 'El informe del periodo: prospectos, ventas, cobros y lo que hace cada comercial. Son {pasos} pasos.',
      },
      {
        donde: anclaje('reportes-periodo'),
        titulo: 'El periodo',
        texto: 'Elige un atajo (hoy, esta semana, este mes, este año) o pon las fechas a mano. A la derecha se dice con palabras qué periodo estás viendo.',
      },
      {
        donde: anclaje('reportes-cifras'),
        titulo: 'Las cifras del periodo',
        texto: 'Prospectos que entraron, los marcados como convertidos, lo cobrado de las ventas cerradas y lo que queda por cobrar.',
      },
      {
        donde: anclaje('reportes-bloques'),
        titulo: 'El informe, bloque a bloque',
        texto: 'Primero la actividad de cada comercial y las llamadas; después la tasa de cierre con su «¿de dónde sale?», y debajo el seguimiento, los canales y los productos.',
      },
      {
        donde: anclaje('reportes-exportar'),
        titulo: 'Llevártelo',
        texto: 'Con CSV o PDF descargas el informe tal y como lo ves, con este periodo y este ámbito.',
      },
      {
        titulo: 'Y listo',
        texto: FINAL,
      },
    ],
  },
};
