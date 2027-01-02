import { instagramActivo } from '../shared/config/soloEnPruebas.js';
import { vuelta } from '../modules/instagram/instagram.service.js';
import { vigilar } from './latido.js';

/**
 * Instagram (épica #464), cada 5 minutos: procesa los avisos que se quedaron
 * guardados tras un reinicio y lee los comentarios nuevos de las cuentas
 * encendidas (Meta no avisa de ellos hasta que aprueba la app).
 */
const CADA_MS = 5 * 60 * 1000;

export function startInstagramScheduler() {
  vigilar('instagram', 'Instagram: comentarios nuevos y avisos pendientes', () => vuelta(), CADA_MS,
    { modulo: { clave: 'INSTAGRAM_EN_PRODUCCION', encendido: instagramActivo, siFalla: false } });
}
