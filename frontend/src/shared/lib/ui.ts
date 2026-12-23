// Piezas de presentacion que estaban copiadas en varios modulos a la vez.
//
// Antes de tocar esto habia 5 copias de AVATAR_COLORS, 6 de getInitials y 14 de
// inputClass — con seis valores distintos entre ellas. Aqui hay UNA. El resto se
// va apuntando aqui segun se toca cada pantalla; no se migran todas de golpe
// porque cambiar 30 archivos a la vez no se puede revisar.

/**
 * La paleta de identidad: el color de un avatar.
 *
 * **Es la única excepción a «todo con tokens», y a propósito.** Los tokens
 * dicen qué significa algo —esto va bien, esto es un aviso—, y aquí no hay
 * significado: hacen falta ocho matices que se distingan entre sí para
 * reconocer a una persona o una marca de un vistazo. Un token semántico no
 * puede dar eso. Lo que sí se exige es que la paleta esté **en un solo sitio**,
 * y este es.
 *
 * Llevaba variante clara y nada más, así que en modo oscuro pintaba un fondo
 * claro con texto oscuro: legible, pero un parche blanco en una pantalla negra.
 * Ahora lleva las dos.
 */
export const AVATAR_COLORS: ReadonlyArray<string> = [
  'bg-info-soft text-info-soft-foreground',
  'bg-success-soft text-success-soft-foreground',
  'bg-warning-soft text-warning-soft-foreground',
  'bg-destructive-soft text-destructive-soft-foreground',
  'bg-indigo-soft text-indigo-soft-foreground',
  'bg-success-soft text-success-soft-foreground',
  'bg-warning-soft text-warning-soft-foreground',
  'bg-indigo-soft text-indigo-soft-foreground',
];

/** Color estable para un avatar: el mismo id siempre pinta el mismo color. */
export function avatarColorFor(id: number): string {
  return AVATAR_COLORS[Math.abs(id) % AVATAR_COLORS.length];
}

/**
 * Lo mismo, pero cuando lo que identifica es un nombre y no un número — las
 * marcas. El color sale del propio nombre, así que ISECD es verde hoy y verde
 * mañana: la memoria visual funciona porque el color no cambia.
 */
export function avatarColorForName(nombre = ''): string {
  let n = 0;
  for (const ch of String(nombre)) n = (n * 31 + ch.charCodeAt(0)) % 9973;
  return AVATAR_COLORS[n % AVATAR_COLORS.length];
}

export function getInitials(name: string | null | undefined): string {
  if (!name) return '??';
  // Solo palabras que empiezan por letra: «Anónimo (tel 600…)» daba «A(» (QA de CRM-ISEIE#994, 07/12).
  const letras = name.trim().split(/\s+/).filter((w) => /^\p{L}/u.test(w)).map((w) => w[0]);
  return (letras.join('').toUpperCase().slice(0, 2)) || '??';
}

// Rediseño #1441: la casilla de la propuesta, la misma del buscador de Cobros: 32 px,
// esquinas de 7, fondo de tarjeta, letra de 13 y un anillo fino al enfocar.
export const inputClass =
  'w-full h-8 px-2.5 rounded-md border border-border bg-card text-[13px] outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-ring/40 placeholder:text-tenue';

/**
 * Los colores con los que se distinguen los roles a medida (#31).
 *
 * **Segunda excepción a «todo con tokens», y por la misma razón que
 * `AVATAR_COLORS`:** quien crea un rol elige un color para reconocerlo de un
 * vistazo entre otros. No dice si el rol es bueno, peligroso ni informativo —
 * dice «este es el mío».
 *
 * Pasarlos a tokens semánticos es justo lo que NO hay que hacer, y lo intenté:
 * al migrar el bloque 7 del #34 convertí `rose` en `destructive` y `emerald` en
 * `success`, y entonces un rol llamado «rose» se leía como un aviso de peligro
 * y otro como algo que va bien. El color dejaba de significar «este» para
 * significar otra cosa.
 *
 * Viven aquí, en un solo sitio, que es lo que sí se exige.
 */
export const ROLE_COLORS = {
  rose: 'bg-destructive-soft text-destructive-soft-foreground',
  violet: 'bg-indigo-soft text-indigo-soft-foreground',
  sky: 'bg-info-soft text-info-soft-foreground',
  emerald: 'bg-success-soft text-success-soft-foreground',
  amber: 'bg-warning-soft text-warning-soft-foreground',
} as const;

export type RoleColor = keyof typeof ROLE_COLORS;

/**
 * Los colores con los que se distinguen las categorías de gasto.
 *
 * **Tercera excepción, y la misma de siempre:** la pantalla de Egresos existe
 * para ver de un vistazo en qué se va el dinero, y eso pide que alquiler,
 * salarios y publicidad se distingan entre sí. No dicen si un gasto es bueno o
 * malo — todos son gastos.
 *
 * Migrando el bloque 4 del #34 las pasé a tokens semánticos y colapsé ocho en
 * cuatro: salarios, servicios y comisiones de pasarela acabaron siendo el mismo
 * azul, y proveedores y mantenimiento el mismo ámbar. Tres categorías
 * indistinguibles en la pantalla cuyo trabajo es distinguirlas.
 *
 * Es la segunda vez que cometo este error —la primera fue con los roles— así
 * que hay una prueba que exige que estas paletas tengan todos sus valores
 * distintos. Ver `paletas-de-identidad.test.js`.
 */
export const EXPENSE_CATEGORY_COLORS = {
  salarios: 'bg-info-soft text-info-soft-foreground',
  alquiler: 'bg-indigo-soft text-indigo-soft-foreground',
  proveedores: 'bg-warning-soft text-warning-soft-foreground',
  software: 'bg-success-soft text-success-soft-foreground',
  publicidad: 'bg-pink-100 text-pink-800 dark:bg-pink-950/30 dark:text-pink-400',
  impuestos: 'bg-destructive-soft text-destructive-soft-foreground',
  servicios: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950/30 dark:text-cyan-400',
  mantenimiento: 'bg-warning-soft text-warning-soft-foreground',
  otros: 'bg-muted text-muted-foreground',
  comision_pasarela_pago: 'bg-indigo-soft text-indigo-soft-foreground',
  comision_gestor: 'bg-success-soft text-success-soft-foreground',
  nomina: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-300',
} as const;
