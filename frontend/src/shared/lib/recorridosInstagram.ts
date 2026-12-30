import type { RecorridoCobros } from '@/shared/lib/recorridosCobros';
import { FINAL_RECORRIDO as FINAL, anclaje } from '@/shared/lib/recorridosComun';

/**
 * EL RECORRIDO DE INSTAGRAM (épica #464): Publicidad › Instagram. El mismo modelo
 * que `recorridosCobros.ts`, que es donde se registra. Solo importa TIPOS de allí
 * (sin ciclo de módulos). No se abre solo.
 */
export type IdRecorridoInstagram = 'instagram';

type RecorridoInstagram = Omit<RecorridoCobros, 'id'> & { id: IdRecorridoInstagram };

export const RECORRIDOS_INSTAGRAM: Record<IdRecorridoInstagram, RecorridoInstagram> = {
  instagram: {
    id: 'instagram',
    rutas: ['/instagram'],
    titulo: 'Instagram',
    permiso: 'meta_ads.edit',
    pantalla: ['modules/instagram/pages/InstagramPage.tsx'],
    pasos: [
      {
        titulo: 'Para qué sirve',
        texto: 'Alguien comenta o escribe una palabra, por ejemplo «INFO». El CRM le escribe por privado, le pregunta qué busca y, cuando contesta, crea su ficha de prospecto y avisa a su gestora. Son {pasos} pasos.',
      },
      {
        donde: anclaje('instagram-conectar'),
        titulo: 'Conectar la cuenta',
        texto: 'Se pega el token que da Meta para el Instagram del campus. Se guarda cifrado y no se vuelve a enseñar.',
      },
      {
        donde: anclaje('instagram-encender'),
        titulo: 'Encender y apagar',
        texto: 'Nace apagada: guarda lo que llega y no contesta. Si quitas o apagas la última palabra clave, se apaga sola.',
      },
      {
        donde: anclaje('instagram-palabras'),
        titulo: 'Palabras clave',
        texto: 'Cada palabra tiene su mensaje. Acábalo con una pregunta: lo que conteste es lo que busca. Si quieres, también se contesta en público al comentario.',
      },
      {
        donde: anclaje('instagram-mensajes'),
        titulo: 'Quien escribe sin palabra clave',
        texto: 'No recibe nada, porque puede ser un alumno con una duda. Si prefieres contestar a todos, enciende la bienvenida: quien responda a ella entra como prospecto.',
      },
      {
        donde: anclaje('instagram-probar'),
        titulo: 'Probar antes de encender',
        texto: 'Escribe como si fueras la persona y mira qué contestaría. No envía ni guarda nada.',
      },
      {
        donde: anclaje('instagram-conversaciones'),
        titulo: 'Las conversaciones',
        texto: 'Cuando la persona dice qué busca, o si alguien del equipo le contesta desde Instagram, el CRM se calla un día y la lleva el equipo. Aquí ves en qué punto está cada una y si algo no salió.',
      },
      { titulo: 'Y listo', texto: FINAL },
    ],
  },
};
