/**
 * QUÉ SE CONTESTA (épica #464). Solo decide: no toca la base ni llama a Meta,
 * así el chat de prueba de la pantalla y el de verdad hacen exactamente lo mismo.
 *
 * El recorrido, sin IA (una pregunta sin contestar caduca a los 7 días: `atender`):
 *   nuevo       → palabra clave: su mensaje · otra cosa: nada (o la bienvenida, si está encendida)
 *   preguntado  → lo que conteste es lo que busca: prospecto y paso al equipo
 *   entregado   → callado: lo lleva una persona. Pasada la pausa, la palabra clave lo empieza de nuevo
 */

export const TEXTOS_DE_SERIE = Object.freeze({
  welcome_message: '¡Hola! 👋 ¡Qué bien que nos escribas! Cuéntanos, ¿qué te ha gustado de nuestro perfil? Si hay algún tema o curso que te interese, dinos cuál y lo vemos contigo.',
  handoff_message: '¡Gracias por contárnoslo! Lo miramos y te escribimos por aquí en cuanto podamos.',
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

/** Lo que ha dicho de verdad: sin los mensajes que son solo la palabra clave. */
export function sinPalabraSola(textos, reglas) {
  const palabras = new Set((reglas || []).map((r) => normalizar(r.keyword)));
  return textos.filter((t) => !palabras.has(normalizar(t)));
}

/**
 * Lo que no dice qué busca es repetir la palabra con la que empezó: si empezó con «info»,
 * contestar «Máster» sí lo dice, aunque también sea una palabra clave. Si empezó con la
 * bienvenida, ninguna palabra sola lo dice.
 */
export const queNoCuenta = (reglas, empezo) => (empezo ? [{ keyword: empezo }] : reglas);

const palabraDe = (regla) => (regla ? normalizar(regla.keyword) : null);

/**
 * Los mensajes privados que ha escrito seguidos, juntos. → { respuesta, paso, entregar }
 * `respuesta: null` = no se le escribe nada. `avisar` = que lo mire su gestora.
 * `empezo`: la palabra con la que empezó esta vez; `palabra`, la que la empieza ahora.
 */
export function decidirMensaje({ paso, pausada = false, textos, reglas, config, empezo = null }) {
  const nada = { respuesta: null, paso, entregar: false, avisar: false };
  const activas = (reglas || []).filter((r) => r.active !== false);
  const delPrivado = activas.filter((r) => r.applies_to !== 'comment');
  const dicho = sinPalabraSola(textos, queNoCuenta(activas, empezo));

  // La lleva una persona: el bot no escribe. Pero si estaba diciendo qué busca, es un
  // prospecto igual, y se crea sin mandarle nada.
  if (pausada) return paso === 'preguntado' && dicho.length ? { respuesta: null, paso: 'entregado', entregar: true } : nada;

  const regla = buscarRegla(delPrivado, textos.join(' '), 'dm');
  if (paso === 'preguntado') {
    // «INFO» otra vez no es una respuesta a «qué buscas»: se le repite la pregunta.
    if (!dicho.length) {
      const suya = activas.find((r) => normalizar(r.keyword) === empezo) || regla || buscarRegla(activas, textos.join(' '), 'comment');
      return { ...nada, respuesta: suya?.private_message || null, palabra: empezo || palabraDe(suya) };
    }
    return { respuesta: config?.handoff_message || TEXTOS_DE_SERIE.handoff_message, paso: 'entregado', entregar: true };
  }
  if (paso === 'entregado') {
    // Vuelve a empezar solo si manda la palabra sola: «más info del pago» es de su charla con el equipo.
    const vuelve = regla && sinPalabraSola(textos, delPrivado).length < textos.length;
    return vuelve ? { respuesta: regla.private_message, paso: 'preguntado', entregar: false, palabra: palabraDe(regla) } : { ...nada, avisar: true };
  }
  const respuesta = regla?.private_message
    || (config?.welcome_enabled ? config.welcome_message || TEXTOS_DE_SERIE.welcome_message : null);
  return respuesta ? { respuesta, paso: 'preguntado', entregar: false, palabra: palabraDe(regla) } : nada;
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
