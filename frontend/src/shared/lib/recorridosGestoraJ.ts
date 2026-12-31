import type { RecorridoCobros } from '@/shared/lib/recorridosCobros';
import { FINAL_RECORRIDO as FINAL, anclaje } from '@/shared/lib/recorridosComun';

/**
 * LAS DEL MENÚ QUE SEGUÍAN SIN RECORRIDO, TERCERA PARTE (#941, tanda L; sigue
 * en #1173, gemela CRM-ISEIE#815). Tras la K quedaban estas, de las que se
 * tocan para dejar algo montado y no se recuerda cómo:
 *
 *  · Conexión entera: MCP, Moodle, Conectores, Webhooks y Asignación de leads.
 *  · Mis preferencias: lo que cada uno ajusta de su cuenta.
 *  · Claves y variables (solo en el 360): qué clave hay puesta y dónde.
 *
 * El mismo modelo que `recorridosCobros.ts`, que es donde se registran: allí se
 * suman a `RECORRIDOS_COBROS`, y así `VerRecorrido`, el botón «Recorrido» de la
 * cabecera (por sus `rutas`) y las pruebas de siempre (la de los anclajes y la
 * de 375 px) los ven sin tocar nada más. Ninguno se abre solo (#1012).
 *
 *  · Cada paso apunta a un `data-recorrido` de su pantalla; lo que no está en ese
 *    momento (un campus elegido o «Todos» en Moodle, ningún conector, nada que
 *    falle en Webhooks, ninguna clave que falte) se salta solo.
 *  · El permiso de cada recorrido es el de la pantalla en el menú y en el
 *    servidor; el de un paso, el del bloque o el botón que explica.
 *
 * Solo importa TIPOS de `recorridosCobros` (se borran al compilar): así no hay un
 * ciclo de módulos entre los dos ficheros.
 *
 * PARIDAD: mismos ids y anclajes que tendrá CRM-ISEIE en MCP, Moodle,
 * Conectores, Webhooks, Asignación de leads y Mis preferencias. Claves y
 * variables solo existe aquí.
 */

export type IdRecorridoGestoraJ =
  | 'mcp'
  | 'moodle'
  | 'conectores'
  | 'webhooks'
  | 'asignacion-leads'
  | 'preferencias'
  | 'claves';

type RecorridoGestoraJ = Omit<RecorridoCobros, 'id'> & { id: IdRecorridoGestoraJ };

/** Por el menú: Conexión, la cuenta de cada uno y Configuración. */
export const RECORRIDOS_GESTORA_J: Record<IdRecorridoGestoraJ, RecorridoGestoraJ> = {
  // ─── Conexión › MCP ────────────────────────────────────────────────────────
  mcp: {
    id: 'mcp',
    rutas: ['/conexion/mcp'],
    titulo: 'MCP de Claude',
    // Como el menú (`tieneAccesoMcp`) y el servidor (`puedeUsarMcp`).
    permiso: 'mcp.usar',
    pantalla: [
      'modules/mcp/pages/McpPage.tsx',
      'modules/mcp/components/ConexionesClaude.tsx',
      'modules/mcp/components/ActividadMcp.tsx',
    ],
    pasos: [
      {
        titulo: 'Claude y el CRM',
        texto: 'Aquí se conecta Claude al CRM para preguntarle por tus prospectos, ventas y facturas. Solo consulta: no puede crear, cambiar ni borrar nada. Son {pasos} pasos.',
      },
      {
        donde: anclaje('mcp-conexiones'),
        permiso: 'mcp.administrar',
        titulo: 'Conexiones de Claude',
        texto: 'Cada conexión dice para quién es: un campus, una empresa o todo lo tuyo, y Claude no ve más que eso. «Nueva conexión con Claude» crea una; «Sacar mi URL» te da la dirección para pegarla en tu Claude.',
      },
      {
        donde: anclaje('mcp-alcance'),
        titulo: 'Lo que verá Claude',
        texto: 'Qué podrá consultar y de qué campus. Nunca datos de otros campus, ni DNI, IBAN, datos fiscales o contraseñas.',
      },
      {
        donde: anclaje('mcp-urls'),
        titulo: 'Tu URL personal',
        texto: 'Ponle un nombre y pulsa «Crear mi URL personal». Se enseña una sola vez: cópiala en ese momento. Esa URL es tu llave, no la compartas; si la pierdes, «Revocar» y crea otra.',
      },
      {
        donde: anclaje('mcp-como-conectar'),
        titulo: 'Cómo conectarlo',
        texto: 'Los pasos para pegar la URL en Claude (Configuración › Conectores), sin OAuth, y la dirección general. Debajo, «Consultas disponibles»: lo que sabe preguntar Claude.',
      },
      {
        donde: anclaje('mcp-actividad'),
        permiso: 'mcp.administrar',
        titulo: 'Qué se ha consultado',
        texto: 'Cada consulta hecha desde Claude: quién, qué, cuándo, desde dónde y si salió bien. Filtra por persona, conexión, consulta, resultado o fechas.',
      },
      {
        donde: anclaje('mcp-acceso'),
        permiso: 'mcp.administrar',
        titulo: 'Quién tiene acceso',
        texto: 'Admin y super admin lo tienen por su rol; a los demás se lo das o se lo quitas con la casilla. Quitarlo pausa su URL, no la borra: si se lo devuelves, vuelve a funcionar.',
      },
      {
        titulo: 'Y listo',
        texto: FINAL,
      },
    ],
  },

  // ─── Conexión › Moodle (Moodle › Cursos y alumnos) ─────────────────────────
  moodle: {
    id: 'moodle',
    // Con «Todos» arriba, la lista de campus; con uno (o desde la lista), sus cursos.
    rutas: ['/conexion/moodle', '/conexion/moodle/:campusId'],
    titulo: 'Cursos y alumnos de Moodle',
    permiso: 'moodle.view',
    pantalla: ['modules/moodle/pages/MoodlePage.tsx', 'modules/moodle/pages/MoodleCampusPage.tsx'],
    pasos: [
      {
        titulo: 'El Moodle de cada campus',
        texto: 'Los cursos y los alumnos del Moodle de tus campus, sin entrar en él, y solo para mirar. Con «Todos» arriba ves la lista de campus; con uno, sus cursos. Son {pasos} pasos.',
      },
      {
        donde: anclaje('moodle-conectados'),
        titulo: 'Campus conectados',
        texto: 'Cada campus con su Moodle conectado, su estado y sus cursos. Pulsa uno para ver sus cursos.',
      },
      {
        donde: anclaje('moodle-pendientes'),
        titulo: 'Pendientes de conectar',
        texto: 'Los campus que aún no tienen su Moodle conectado. Se conecta en Alumnos y campus › Cursos de Moodle › Conexión del campus, con la dirección del campus y su clave; solo un super admin puede hacerlo.',
      },
      {
        donde: anclaje('moodle-estado'),
        titulo: 'Activos, próximos, terminados…',
        texto: 'Cuántos cursos hay en cada estado. Pulsa uno para ver solo esos; «Todos» los junta.',
      },
      {
        donde: anclaje('moodle-revisar'),
        titulo: 'Para revisar',
        texto: 'Los cursos activos que conviene mirar: sin alumnos, dormidos (nadie entra hace 30 días) o con alumnos que nunca han entrado. Pulsa una cifra para ver cuáles.',
      },
      {
        donde: anclaje('moodle-buscar'),
        titulo: 'Buscar un curso',
        texto: 'Por su nombre, o quédate con una categoría. «Limpiar» quita los filtros.',
      },
      {
        donde: anclaje('moodle-cursos'),
        titulo: 'Cada curso',
        texto: 'Pulsa la cabecera de una columna para ordenar. Pulsa un curso para abrir su ficha: sus alumnos, su contenido y sus recursos.',
      },
      {
        titulo: 'Y listo',
        texto: FINAL,
      },
    ],
  },

  // ─── Conexión › Conectores ─────────────────────────────────────────────────
  conectores: {
    id: 'conectores',
    rutas: ['/conexion/conectores'],
    titulo: 'Conectores',
    permiso: 'connectors.view',
    pantalla: ['modules/connectors/pages/ConnectorsPage.tsx'],
    pasos: [
      {
        titulo: 'Traer lo que ya está fuera',
        texto: 'Un conector va a buscar a otro sitio (un WordPress, una tienda, otro programa) lo que ya está escrito allí y lo trae al CRM cuando tú se lo pides. Son {pasos} pasos.',
      },
      {
        donde: anclaje('conectores-nuevo'),
        titulo: 'Nuevo conector',
        texto: 'De dónde trae los datos, a qué parte del CRM van y la dirección del sitio. Con una empresa arriba, puede valer para todos sus campus.',
      },
      {
        donde: anclaje('conectores-lista'),
        titulo: 'Cada conector',
        texto: 'Su nombre, de dónde trae y a dónde, para quién es y quién lo creó. El lápiz lo cambia; la papelera lo borra, pero lo ya importado se queda en el CRM.',
      },
      {
        donde: anclaje('conectores-estado'),
        titulo: 'La última vez',
        texto: 'En verde, cuántos trajo y cuándo; en ámbar, algunos fallaron; en rojo, falló. «Sin importar todavía»: aún no se ha usado.',
      },
      {
        donde: anclaje('conectores-mapear'),
        titulo: 'Probar y mapear',
        texto: 'Lee una muestra del sitio y te deja decir a qué campo del CRM va cada dato. Sin mapear, la importación no puede crear nada.',
      },
      {
        donde: anclaje('conectores-importar'),
        titulo: 'Importar',
        texto: 'Lo trae ahora. Va por detrás y puede tardar: el resultado sale en la tarjeta en cuanto termina.',
      },
      {
        donde: anclaje('conectores-otra-cosa'),
        titulo: 'Si buscabas otra cosa',
        texto: 'Para que te avisen cuando entra un prospecto, Webhooks; para consultar desde Claude, MCP; una tienda WooCommerce tiene su propia pantalla.',
      },
      {
        titulo: 'Y listo',
        texto: FINAL,
      },
    ],
  },

  // ─── Conexión › Webhooks (el resumen) ──────────────────────────────────────
  webhooks: {
    id: 'webhooks',
    // Solo el resumen: las pestañas de prospectos, Make y transferencias son otras pantallas.
    rutas: ['/conexion/webhooks'],
    titulo: 'Webhooks',
    // Como el menú (PERMISOS_WEBHOOKS): basta uno de los tres.
    permiso: ['webhooks.view', 'make.view', 'webhooks_salientes.view'],
    pantalla: ['modules/webhooks/pages/WebhooksResumenPage.tsx', 'modules/webhooks/pages/WebhooksLayout.tsx'],
    pasos: [
      {
        titulo: 'Todos los webhooks',
        texto: 'Los avisos que entran al CRM desde fuera y los que el CRM manda, juntos, del campus o la empresa elegidos arriba. Aquí se miran; cada uno se configura en su pantalla. Son {pasos} pasos.',
      },
      {
        donde: anclaje('webhooks-pestanas'),
        titulo: 'Las pestañas',
        texto: '«Resumen» es esta. Las demás son donde se configura cada tipo: los de prospectos, Make y transferencias. Solo ves las que puedes abrir.',
      },
      {
        donde: anclaje('webhooks-avisos'),
        titulo: 'Lo que falla',
        texto: '«Con fallos»: su último aviso falló. «Sin poder leer»: no se pudo preguntar por ellos, que no es lo mismo que fallar.',
      },
      {
        donde: anclaje('webhooks-grupos'),
        titulo: 'Por lo que hacen',
        texto: 'Agrupados por función: los que traen prospectos, los de admisión, los de pagos, los de mensajería y los avisos que salen del CRM.',
      },
      {
        donde: anclaje('webhooks-tarjeta'),
        titulo: 'Cada tipo',
        texto: 'Si entra o sale del CRM y cada webhook de ese tipo: su campus, si está activo y cuándo llegó el último aviso. Lo que falla va primero, en rojo. Pulsa uno para abrirlo.',
      },
      {
        donde: anclaje('webhooks-configurar'),
        titulo: 'Configurar',
        texto: '«Configurar» lleva a su pantalla. Con «Todos» o una empresa arriba, pulsa un webhook o elige antes un campus: se configuran de uno en uno.',
      },
      {
        donde: anclaje('webhooks-relacionados'),
        titulo: 'Relacionado',
        texto: 'Las pantallas que van con esto, si puedes abrirlas: Conectores, la revisión de duplicados y Asignación de leads.',
      },
      {
        titulo: 'Y listo',
        texto: FINAL,
      },
    ],
  },

  // ─── Conexión › Asignación de leads ────────────────────────────────────────
  'asignacion-leads': {
    id: 'asignacion-leads',
    rutas: ['/conexion/asignacion-leads'],
    titulo: 'Asignación de leads',
    permiso: 'webhooks_salientes.view',
    pantalla: ['modules/asignacion/pages/AsignacionLeadsPage.tsx'],
    pasos: [
      {
        titulo: 'A quién va cada formulario',
        texto: 'Si alguna gestora del campus ha trabajado en el CRM en los últimos minutos, el formulario que entra por Make va a ella (escenario 2). Si no hay ninguna, al de siempre (escenario 1). Son {pasos} pasos.',
      },
      {
        donde: anclaje('asignacion-como'),
        titulo: 'Cómo funciona',
        texto: 'Púlsalo para abrirlo: qué cuenta como «activa», cómo se elige entre varias y cómo se monta en Make, paso a paso. Léelo antes de crear la primera.',
      },
      {
        donde: anclaje('asignacion-nueva'),
        permiso: 'webhooks_salientes.edit',
        titulo: 'Nueva',
        texto: 'Para un campus o una empresa, con los destinos de Make de los escenarios 1 y 2. Al guardar sale su clave, una sola vez: cópiala para Make.',
      },
      {
        donde: anclaje('asignacion-config'),
        titulo: 'Cada configuración',
        texto: 'Encendida o apagada, cuántos minutos cuentan como «activa», sus dos destinos y cuándo entró el último formulario. Los envíos fallidos de 30 días salen en rojo.',
      },
      {
        donde: anclaje('asignacion-paises'),
        titulo: 'Otros países',
        texto: 'Si el campus tiene webs por país, cada país puede ir a su propio destino de Make. Y si el formulario no dice de qué web viene, en «Sedes» se une cada sede a su país.',
      },
      {
        donde: anclaje('asignacion-probar'),
        permiso: 'webhooks_salientes.edit',
        titulo: 'Probar y cambiar',
        texto: '«Probar escenario 1» y «2» mandan un formulario de prueba; míralo abajo. «Otra clave» anula la actual (hay que cambiarla en Make). «Borrar» deja de repartir.',
      },
      {
        donde: anclaje('asignacion-registro'),
        titulo: 'Registro de decisiones',
        texto: 'Cada formulario que entró: a qué escenario fue, a qué gestora y por qué, y si llegó. Filtra por campus, configuración, escenario o estado; uno fallido se puede «Reenviar».',
      },
      {
        titulo: 'Y listo',
        texto: FINAL,
      },
    ],
  },

  // ─── Mis preferencias ──────────────────────────────────────────────────────
  preferencias: {
    id: 'preferencias',
    rutas: ['/preferencias'],
    titulo: 'Mis preferencias',
    // De todos, como en el menú: cada uno ajusta su cuenta.
    pantalla: ['modules/preferences/pages/PreferencesPage.jsx', 'modules/preferences/components/MiVista.jsx'],
    pasos: [
      {
        titulo: 'Tus ajustes',
        texto: 'Cómo ves el CRM y qué te llega. Todo vale solo para tu cuenta: no le cambia nada a nadie más. Son {pasos} pasos.',
      },
      {
        donde: anclaje('preferencias-avisos'),
        titulo: 'Avisos por correo',
        texto: 'Los correos que te manda el CRM. Apaga los que no quieras recibir: se guarda al momento.',
      },
      {
        donde: anclaje('preferencias-equipos'),
        titulo: 'Tus equipos',
        texto: 'Los equipos del tablero de tareas en los que estás y tu cargo en cada uno. Debajo, el atajo para cambiar tu contraseña.',
      },
      {
        donde: anclaje('preferencias-densidad'),
        titulo: 'Densidad de tablas',
        texto: '«Cómodo» deja aire entre filas; «Compacto» mete más filas en la pantalla.',
      },
      {
        donde: anclaje('preferencias-tema'),
        titulo: 'Tema',
        texto: 'Claro, oscuro o «Auto», que sigue lo que tenga puesto tu equipo.',
      },
      {
        donde: anclaje('preferencias-menu'),
        titulo: 'Lo que no quieres en el menú',
        texto: 'Pulsa lo que prefieras no ver y sale de tu menú; púlsalo otra vez para recuperarlo. Lo que lleva candado lo esconde tu rol.',
      },
      {
        donde: anclaje('preferencias-bloques'),
        titulo: 'Bloques de tu dashboard',
        texto: 'De los bloques que trae tu rol, quédate con los que uses. Si los apagas todos, vuelven todos.',
      },
      {
        titulo: 'Y listo',
        texto: FINAL,
      },
    ],
  },

  // ─── Configuración › Claves y variables (solo en el 360) ───────────────────
  claves: {
    id: 'claves',
    rutas: ['/configuracion/claves'],
    titulo: 'Claves y variables',
    permiso: 'credentials.view',
    pantalla: ['modules/settings/pages/ClavesPage.tsx'],
    pasos: [
      {
        titulo: 'Las claves de cada proyecto',
        texto: 'Qué claves de servicios (Brevo, Stripe, Meta, Google…) hay puestas en cada proyecto, en producción y en pruebas, sin entrar al servidor. En la lista nunca sale el valor. Son {pasos} pasos.',
      },
      {
        donde: anclaje('claves-cifras'),
        titulo: 'De un vistazo',
        texto: 'Cuántas hay, cuántas faltan entre entornos, cuántas llevan 90 días sin usarse y cuántos proyectos tienen alguna.',
      },
      {
        donde: anclaje('claves-huecos'),
        titulo: 'Lo que falta',
        texto: 'Una clave que está en un entorno y no en el otro. Lo que la usa arranca y no hace nada, sin avisar: es lo primero que hay que mirar.',
      },
      {
        donde: anclaje('claves-filtros'),
        titulo: 'Entorno y búsqueda',
        texto: 'Producción, pruebas o los dos, y busca por servicio o por proyecto.',
      },
      {
        donde: anclaje('claves-lista'),
        titulo: 'Cada clave',
        texto: 'Su servicio, su proyecto, el entorno, los cuatro últimos caracteres, quién la puso y cuándo se usó por última vez. En ámbar, las que llevan 90 días sin usarse.',
      },
      {
        donde: anclaje('claves-ver'),
        permiso: 'credentials.revelar',
        titulo: 'Ver una clave',
        texto: '«Ver» enseña el valor entero y queda apuntado quién lo miró y cuándo. Ocúltala al terminar.',
      },
      {
        donde: anclaje('claves-acciones'),
        titulo: 'Registro y alta',
        texto: '«Registro» (un reloj en el móvil): quién vio, puso o borró cada clave. «Añadir clave» (un «+»), si te sale, guarda una nueva; el lápiz y la papelera de cada fila la cambian o la borran.',
      },
      {
        titulo: 'Y listo',
        texto: FINAL,
      },
    ],
  },
};
