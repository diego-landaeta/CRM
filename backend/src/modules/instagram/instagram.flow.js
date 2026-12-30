/**
 * QUÉ SE CONTESTA (épica #464). Solo decide: no toca la base ni llama a Meta,
 * así el chat de prueba de la pantalla y el de verdad hacen exactamente lo mismo.
 *
 * El recorrido, sin IA:
 *   nuevo       → palabra clave: su mensaje · otra cosa: la bienvenida
 *   preguntado  → lo que conteste es lo que busca: prospecto y paso al equipo
 *   entregado   → callado: lo lleva una persona
 */

export const TEXTOS_DE_SERIE = Object.freeze({
  welcome_message: '¡Hola! 😊 Soy el asistente automático. Cuéntame qué formación o tema te interesa y te paso con el equipo.',
  handoff_message: '¡Gracias! Se lo paso a una persona del equipo, que te contesta por aquí.',
});

/** Minúsculas, sin tildes ni signos, con un solo espacio. */
export function normalizar(texto) {
  return String(texto ?? '')
    .normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** La primera regla cuya palabra aparece ENTERA («info» sí, «informe» no). Gana la más larga. */
export function buscarRegla(reglas, texto, donde) {
  const t = ` ${normalizar(texto)} `;
  return [...(reglas || [])]
    .filter((r) => r.active !== false && (r.applies_to === 'both' || r.applies_to === donde))
    .sort((a, b) => b.keyword.length - a.keyword.length)
    .find((r) => {
      const k = normalizar(r.keyword);
      return k && t.includes(` ${k} `);
    }) || null;
}

/** Un mensaje privado. → { respuesta, paso, entregar } */
export function decidirMensaje({ paso, pausada = false, texto, reglas, config }) {
  const nada = { respuesta: null, paso, entregar: false };
  if (pausada || paso === 'entregado') return nada;

  const regla = buscarRegla(reglas, texto, 'dm');
  if (paso === 'preguntado') {
    // «INFO» otra vez no es una respuesta a «qué buscas»: se le repite la pregunta.
    if (regla && normalizar(texto) === normalizar(regla.keyword)) return { ...nada, respuesta: regla.private_message };
    return { respuesta: config?.handoff_message || TEXTOS_DE_SERIE.handoff_message, paso: 'entregado', entregar: true };
  }
  return {
    respuesta: regla?.private_message || config?.welcome_message || TEXTOS_DE_SERIE.welcome_message,
    paso: 'preguntado',
    entregar: false,
  };
}

const MAX_BYTES = 1000;

/** Meta admite 1.000 BYTES por mensaje (una tilde son 2; un emoji, 4). Corta por espacios. */
export function trocear(texto, max = MAX_BYTES) {
  const largo = (s) => Buffer.byteLength(s, 'utf8');
  const partes = [];
  let actual = '';
  for (const trozo of String(texto).split(/(\s+)/)) {
    if (largo(actual + trozo) <= max) { actual += trozo; continue; }
    if (actual.trim()) partes.push(actual.trim());
    actual = '';
    for (const c of trozo.trimStart()) {
      if (largo(actual + c) > max) { partes.push(actual); actual = ''; }
      actual += c;
    }
  }
  if (actual.trim()) partes.push(actual.trim());
  return partes;
}
