-- 371 · Novedades: tambien se pueden mandar a las gestoras y lideres (CRM#1400 / CRM-ISEIE#1007)
--
-- Diego, 04/12: «Lo nuevo del CRM esta semana» a las gestoras se mando con un
-- guion en el servidor. Debe poder hacerse desde el CRM (norma del 27/11:
-- todo desde el frontal). Es un alcance nuevo en la misma tabla de la 181, no
-- una tabla aparte: sigue siendo un envio de Novedades, solo que a un grupo
-- mas chico y elegido a mano, y se puede repetir con gente distinta cada vez
-- — por eso NO lleva el indice unico por version que tiene 'equipo'.

BEGIN;

ALTER TABLE novedades_envios DROP CONSTRAINT IF EXISTS novedades_envios_alcance_check;
ALTER TABLE novedades_envios ADD CONSTRAINT novedades_envios_alcance_check
  CHECK (alcance IN ('prueba', 'equipo', 'gestoras'));

COMMIT;