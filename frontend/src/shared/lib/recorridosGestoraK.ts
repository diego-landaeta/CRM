import type { RecorridoCobros } from '@/shared/lib/recorridosCobros';
import { FINAL_RECORRIDO as FINAL, anclaje } from '@/shared/lib/recorridosComun';

/**
 * LAS DEL MENÚ QUE SEGUÍAN SIN RECORRIDO, CUARTA Y ÚLTIMA PARTE (#941, tanda M;
 * sigue en #1173, gemela CRM-ISEIE#815). Tras la L quedaban:
 *
 *  · Las dos guías: el Manual del CRM y «Cómo se usa» de WhatsApp.
 *  · Las tres pantallas de IA del CRM: Pregunta a tus datos, Chat IA y Análisis
 *    IA (esta, solo en el 360).
 *
 * LAS DE IA ESTÁN APAGADAS (`VITE_PANTALLAS_IA`, Diego 10/11: se usa Claude por
 * el MCP). Sus recorridos se dejan hechos para cuando se enciendan: con la
 * bandera apagada su dirección lleva al inicio, así que ni el botón «Recorrido»
 * de la cabecera ni «Ver recorrido» llegan a salir. La prueba las pinta con la
 * bandera encendida.
 *
 * El mismo modelo que `recorridosCobros.ts`, que es donde se registran: allí se
 * suman a `RECORRIDOS_COBROS`, y así `VerRecorrido`, el botón «Recorrido» de la
 * cabecera (por sus `rutas`) y las pruebas de siempre (la de los anclajes y la
 * de 375 px) los ven sin tocar nada más. Ninguno se abre solo (#1012).
 *
 *  · Cada paso apunta a un `data-recorrido` de su pantalla; lo que no está en ese
 *    momento (el índice del Manual en pantallas estrechas, la respuesta antes de
 *    preguntar, el aviso del chat cuando se puede escribir, el PDF sin informe
 *    elegido) se salta solo.
 *  · El permiso de cada recorrido es el de la pantalla en el menú y en el
 *    servidor; el de un paso, el del bloque o el botón que explica.
 *
 * Solo importa TIPOS de `recorridosCobros` (se borran al compilar): así no hay un
 * ciclo de módulos entre los dos ficheros.
 *
 * PARIDAD: mismos ids y anclajes que tendrá CRM-ISEIE en el Manual, «Cómo se
 * usa» de WhatsApp, Pregunta a tus datos y Chat IA. Análisis IA solo existe aquí.
 */

export type IdRecorridoGestoraK =
  | 'manual'
  | 'whatsapp-ayuda'
  | 'preguntar'
  | 'chat-ia'
  | 'analisis-ia';

type RecorridoGestoraK = Omit<RecorridoCobros, 'id'> & { id: IdRecorridoGestoraK };

/** Por el menú: las guías y, cuando se enciendan, las pantallas de IA. */
export const RECORRIDOS_GESTORA_K: Record<IdRecorridoGestoraK, RecorridoGestoraK> = {
  // ─── Sistema › Manual del CRM (también en el menú de tu usuario) ───────────
  manual: {
    id: 'manual',
    rutas: ['/manual'],
    titulo: 'Manual del CRM',
    // De todos, como en el menú.
    pantalla: ['modules/manual/pages/ManualPage.tsx'],
    pasos: [
      {
        titulo: 'El manual',
        texto: 'Cómo se usa cada parte del CRM, en una sola página que se lee de arriba abajo. Son {pasos} pasos.',
      },
      {
        donde: anclaje('manual-indice'),
        titulo: 'El índice',
        texto: 'Las secciones, en seis grupos: Empezar, Operación, Campus y tutores, Cobros, Análisis y Sistema. Pulsa una para bajar hasta ella; la que estás leyendo queda marcada.',
      },
      {
        donde: anclaje('manual-accesos'),
        titulo: 'Lo más buscado',
        texto: 'Atajos a lo que más se consulta: empezar con prospectos, las facturas, un link de pago, enlazar WhatsApp, crear un usuario y los atajos de teclado. Pulsa uno y baja hasta allí.',
      },
      {
        // El buscador (#1584).
        donde: anclaje('manual-buscador'),
        titulo: 'Buscar en el manual',
        texto: 'Escribe lo que buscas («link de pago», «disputa», «suspensión»…) y salen las secciones que lo explican, con tildes o sin ellas. Pulsa una y baja hasta allí.',
      },
      {
        donde: anclaje('manual-roles'),
        titulo: 'Qué ve cada rol',
        texto: 'Lo que puede hacer un superadmin, un admin y un gestor. Si no ves una sección en el menú, tu rol no la tiene o ese módulo está apagado en el campus.',
      },
      {
        donde: anclaje('manual-atajos'),
        titulo: 'Atajos de teclado',
        texto: 'Ctrl+K busca cualquier pantalla o ficha, Ctrl+B pliega el menú y «?» enseña todos los atajos. Mientras escribes en un campo, los de una sola tecla no se disparan.',
      },
      {
        donde: anclaje('manual-fin'),
        titulo: '¿Falta algo?',
        texto: 'Si algo no cuadra con lo que ves en pantalla, díselo al equipo: el manual cambia con el CRM. «Volver al inicio» te sube arriba del todo.',
      },
      {
        titulo: 'Y listo',
        texto: FINAL,
      },
    ],
  },

  // ─── WhatsApp › Cómo se usa ────────────────────────────────────────────────
  'whatsapp-ayuda': {
    id: 'whatsapp-ayuda',
    rutas: ['/whatsapp/ayuda'],
    titulo: 'Cómo se usa el WhatsApp',
    // De todos, como en el menú: la guía es para quien vaya a usarlo.
    pantalla: ['modules/whatsapp/pages/AyudaPage.tsx'],
    pasos: [
      {
        titulo: 'La guía del WhatsApp',
        texto: 'Lo que hay que saber para escribir a los prospectos desde el CRM sin que bloqueen tu número. «Ver el recorrido por el chat», arriba, te enseña el chat sobre la pantalla de verdad. Son {pasos} pasos.',
      },
      {
        donde: anclaje('whatsapp-ayuda-enlazar'),
        titulo: 'Enlazar tu número',
        texto: 'Se hace una vez, con el móvil en la mano: en Conexión, marca el aviso, elige qué traerte («Empezar de cero» casi siempre) y escanea el código desde Dispositivos vinculados.',
      },
      {
        donde: anclaje('whatsapp-ayuda-desconecta'),
        titulo: 'Si se desconecta',
        texto: 'Cómo se nota y qué hacer: volver a enlazar en Conexión. Lo guardado no se pierde; lo que llegó mientras estaba desconectado no vuelve a entrar.',
      },
      {
        donde: anclaje('whatsapp-ayuda-dia'),
        titulo: 'El día a día',
        texto: 'Escribir a un prospecto, responder a un mensaje concreto, mandar archivos y notas de voz, y qué hacer con un mensaje que no salió. Debajo, las plantillas y tu cola de prospectos.',
      },
      {
        donde: anclaje('whatsapp-ayuda-llamadas'),
        titulo: 'Llamadas',
        texto: 'Se cogen y se hacen en el móvil, no aquí. El CRM avisa mientras suena y apunta las perdidas en el chat y en la ficha del prospecto.',
      },
      {
        donde: anclaje('whatsapp-ayuda-bloqueo'),
        titulo: 'Que no bloqueen tu número',
        texto: 'Lo que lleva a que te reporten y los topes que pone el CRM: 6 mensajes por minuto, 60 por hora y 300 al día por número. Si sale «vas muy rápido», espera.',
      },
      {
        donde: anclaje('whatsapp-ayuda-privacidad'),
        titulo: 'Quién ve tus conversaciones',
        texto: 'Tus compañeros no; la administración de tus campus sí, y la pantalla dice siempre de quién es lo que se ve. Puedes desvincular el número cuando quieras.',
      },
      {
        titulo: 'Y listo',
        texto: FINAL,
      },
    ],
  },

  // ─── Análisis › Pregunta a tus datos (apagada: `VITE_PANTALLAS_IA`) ─────────
  preguntar: {
    id: 'preguntar',
    rutas: ['/informes/preguntar'],
    titulo: 'Pregunta a tus datos',
    // Como el menú y el servidor (`POST /ia-analisis/preguntar`).
    permiso: 'reports_ia.generar',
    pantalla: ['modules/ia-analisis/pages/PreguntarPage.tsx'],
    pasos: [
      {
        titulo: 'Preguntar con IA',
        texto: 'Le preguntas en castellano y contesta con los datos del campus o la empresa elegidos arriba, enseñando de dónde sale cada cifra. Son {pasos} pasos.',
      },
      {
        donde: anclaje('preguntar-caja'),
        titulo: 'Tu pregunta',
        texto: 'Escríbela aquí, de 3 a 500 caracteres. «Preguntar» o Ctrl+Enter la manda.',
      },
      {
        donde: anclaje('preguntar-ejemplos'),
        titulo: 'Ejemplos',
        texto: 'Pulsa uno para ponerlo en la caja y cámbialo a tu gusto antes de mandarlo.',
      },
      {
        donde: anclaje('preguntar-respuesta'),
        titulo: 'La respuesta',
        texto: 'Si cada cifra sale de los datos, lo dice en verde; si alguna no, te dice cuál para que la compruebes. Si te acercas al tope de gasto en IA del mes, también avisa.',
      },
      {
        donde: anclaje('preguntar-desglose'),
        titulo: 'De dónde sale',
        texto: 'Cada consulta que se hizo a la base, con sus parámetros y sus filas. Ábrela para comprobar la respuesta a mano.',
      },
      {
        titulo: 'Y listo',
        texto: FINAL,
      },
    ],
  },

  // ─── Análisis › Chat IA (apagada: `VITE_PANTALLAS_IA`) ──────────────────────
  'chat-ia': {
    id: 'chat-ia',
    rutas: ['/chat-ia'],
    titulo: 'Preguntar a la IA',
    // Como el servidor (`/claude/*`); el menú, además, solo a admin y super admin.
    permiso: 'chat_ia.usar',
    pantalla: ['modules/ai-chat/pages/AIChatPage.tsx'],
    pasos: [
      {
        titulo: 'Un chat con tus datos',
        texto: 'Le preguntas en castellano por los datos de un campus, sus prospectos y sus ventas, y contesta Claude. Si algo no lo sabe, lo dice en vez de inventarlo. Son {pasos} pasos.',
      },
      {
        donde: anclaje('chat-ia-campus'),
        titulo: 'De qué campus',
        texto: 'Las respuestas salen de un solo campus. Con «Todos» o una empresa arriba, elígelo aquí.',
      },
      {
        donde: anclaje('chat-ia-aviso'),
        titulo: 'Por qué no se puede escribir',
        texto: 'Si falta algo (la clave de IA, el tope del mes o el límite por hora), lo dice aquí, y la caja se queda gris hasta que se arregle.',
      },
      {
        donde: anclaje('chat-ia-sugerencias'),
        titulo: 'Para empezar',
        texto: 'Pulsa una de estas preguntas y se manda tal cual.',
      },
      {
        donde: anclaje('chat-ia-caja'),
        titulo: 'Tu pregunta',
        texto: 'Enter la manda; Mayús+Enter salta de línea. Mientras contesta, «Parar» la corta.',
      },
      {
        donde: anclaje('chat-ia-anteriores'),
        titulo: 'Conversaciones anteriores',
        texto: 'Se guardan solas. Pulsa una para volver a ella.',
      },
      {
        donde: anclaje('chat-ia-acciones'),
        titulo: 'Gasto, PDF y Nueva',
        texto: 'Lo gastado en IA este mes frente al tope, la conversación entera en PDF (cuando hay algo que bajar) y «Nueva» para empezar otra.',
      },
      {
        titulo: 'Y listo',
        texto: FINAL,
      },
    ],
  },

  // ─── Análisis › Análisis IA (solo en el 360; apagada: `VITE_PANTALLAS_IA`) ──
  'analisis-ia': {
    id: 'analisis-ia',
    rutas: ['/informes/ia'],
    titulo: 'Análisis IA',
    // Como el menú y el servidor (`GET /reports-ia/*`).
    permiso: 'reports_ia.view',
    pantalla: ['modules/reports-ia/pages/ReportsIAPage.tsx', 'modules/reports-ia/components/ReportsIAView.tsx'],
    pasos: [
      {
        titulo: 'El informe del mes',
        texto: 'Claude lee los prospectos, las ventas y los UTM de un campus y escribe un informe del mes. Aquí se piden y se guardan. Son {pasos} pasos.',
      },
      {
        donde: anclaje('analisis-ia-generar'),
        // Como el servidor (`POST /reports-ia/:id/generate`).
        permiso: 'reports_ia.generar',
        titulo: 'Generar ahora',
        texto: 'Pide el informe del mes; tarda de 10 a 30 segundos. Con «Todos» o una empresa arriba, elige antes el campus: cada informe es de uno.',
      },
      {
        donde: anclaje('analisis-ia-historial'),
        titulo: 'Historial',
        texto: 'Los informes ya hechos, con su mes y quién lo pidió. Pulsa uno para leerlo.',
      },
      {
        donde: anclaje('analisis-ia-informe'),
        titulo: 'El informe',
        texto: 'El informe elegido: el mes, cuántos prospectos y ventas se leyeron, quién lo pidió y el texto de Claude.',
      },
      {
        donde: anclaje('analisis-ia-pdf'),
        // Como el servidor (`POST /reports-ia/:id/export-pdf`).
        permiso: 'reports_ia.generar',
        titulo: 'Exportar PDF',
        texto: 'Bájalo en PDF para llevarlo a una reunión o mandarlo por correo.',
      },
      {
        titulo: 'Y listo',
        texto: FINAL,
      },
    ],
  },
};
