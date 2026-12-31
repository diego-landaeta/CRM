import { describe, it, expect } from 'vitest';
import { armarNuevo, armarExistente, ENLACE_RETIRADO } from '../src/modules/matricula-moodle/matricula-moodle.correo.js';
import { correoAlAlumno } from '../src/modules/impagos/impagos.service.js';
import { idiomaDelCampus, correo } from '../src/shared/services/email-plantilla.service.js';

/**
 * CRM#1174 · El campus de ICTESS United States está solo en inglés: a su alumno, la
 * bienvenida le llega entera en inglés. A los demás campus no les cambia nada.
 */
const US = { id: 13, nombre: 'ICTESS US', slug: 'ictess-us' };
const ES = { id: 8, nombre: 'ISECD', slug: 'isecd' };
const CAMPUS = 'https://campus.ejemplo.test';
const ENLACE = `${CAMPUS}/local/crm/bienvenida.php?t=SECRETO&u=1`;
const cursos = [{ curso_moodle_id: 2, curso_nombre: 'Community Solar Training Course' }];
const datos = (proyecto, extra = {}) => ({
  alumno: 'John Test', proyecto, campusUrl: CAMPUS, cursos, enlace: ENLACE, caduca: new Date('2027-01-11T12:00:00Z'), ...extra,
});
// Palabras que delatan un resto en español (el nombre del campus y del curso no las llevan).
const ESPANOL = /[áéíóúñ¡¿]|\b(hola|tu|tus|el|la|los|curso|cursos|contraseña|enlace|correo|para|entrar|enero|de)\b/i;

describe('la bienvenida en un campus en inglés', () => {
  it.each([[1], [2]])('cuenta nueva, con %i curso(s): sin un solo resto en español', (n) => {
    const c = armarNuevo(datos(US, { cursos: Array.from({ length: n }, () => cursos[0]) }));
    expect(c.asunto).toBe('ICTESS US · your campus access');
    expect(c.htmlContent).toContain('<html lang="en">');
    expect(c.textContent).toMatch(/Hi John,/);
    expect(c.textContent).toContain(n > 1 ? 'these courses' : 'this course');
    expect(c.textContent).toContain('January 11');
    expect(`${c.asunto}\n${c.textContent}`.replace(/\(https?:[^)]*\)/g, '')).not.toMatch(ESPANOL);
  });

  it('lleva el enlace para poner la contraseña, y la copia guardada no', () => {
    const c = armarNuevo(datos(US));
    expect(c.htmlContent).toContain('t=SECRETO');
    expect(c.guardado).not.toContain('SECRETO');
    expect(c.guardado).toContain(ENLACE_RETIRADO);
  });

  it('cuenta que ya existía, y curso sin nombre: también en inglés', () => {
    const c = armarExistente(datos(US, { cursos: [{ curso_moodle_id: 2 }] }));
    expect(c.textContent).toContain('Your course');
    expect(c.htmlContent).toContain('/login/forgot_password.php');
    expect(`${c.asunto}\n${c.textContent}`.replace(/\(https?:[^)]*\)/g, '')).not.toMatch(ESPANOL);
  });
});

describe('los demás campus, igual que siempre', () => {
  it('en español, con campus o sin él', () => {
    expect(idiomaDelCampus('ictess')).toBe('es');
    expect(idiomaDelCampus(undefined)).toBe('es');
    const c = armarNuevo(datos(ES));
    expect(c.asunto).toBe('ISECD · tu acceso al campus');
    expect(c.htmlContent).toContain('<html lang="es">');
    expect(c.textContent).toMatch(/Hola John,/);
    expect(armarNuevo(datos(null)).asunto).toBe('tu acceso al campus');
    expect(correo({ titulo: 'x', saludo: 'Ana' }).htmlContent).toContain('Hola Ana,');
  });
});

describe('el correo de impago al alumno', () => {
  const con = (p) => ({ ...p, correo_facturacion: 'billing@ejemplo.test' });
  it.each([[false, 'Your campus access is temporarily suspended'], [true, 'Your campus access is active again']])('campus en inglés (reactivado: %s): sin un solo resto en español', (reactivado, asunto) => {
    const c = correoAlAlumno(con(US), { alumno: 'John Test', reactivado });
    expect(c.asunto).toBe(asunto);
    expect(c.htmlContent).toContain('<html lang="en">');
    expect(c.textContent).toMatch(/Hi John,/);
    if (!reactivado) expect(c.textContent).toContain('billing@ejemplo.test');
    expect(`${c.asunto}\n${c.textContent}`.replace(/\(?mailto:[^)\s]*\)?|\S+@\S+/g, '')).not.toMatch(ESPANOL);
  });

  it('los demás campus, en español como siempre', () => {
    expect(correoAlAlumno(con(ES), { alumno: 'Ana' }).asunto).toBe('Tu acceso al campus está suspendido temporalmente');
  });
});
