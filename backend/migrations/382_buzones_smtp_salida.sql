-- Migración 382: SMTP de salida y copia en «Enviados» por buzón, desde el panel (CRM#1274).
--
-- Hasta aquí `correo_buzones` (#1032) solo servía para LEER (SOLO LEER, Diego
-- CRM#1058): el envío seguía por Brevo y, para un único buzón, por el SMTP_*
-- del .env (correo-buzon.service.js) — documentado así en la migración 328.
--
-- Esto añade, por buzón: su propia conexión SMTP de salida (cifrada igual que
-- la de lectura, AES-256-GCM, misma ENCRYPTION_KEY) y si se guarda copia en
-- «Enviados» al mandar por él. Sin ninguna de las dos, un buzón se comporta
-- exactamente como hasta ahora: no manda nada propio.
--
-- `copiar_en_enviados` NO depende de tener SMTP propio: la copia se guarda por
-- IMAP (APPEND a la carpeta de Enviados) con la MISMA conexión que ya lee el
-- buzón — vale igual si el correo salió por este SMTP o por Brevo con esta
-- dirección de remitente.
--
-- Reaplicable: todo con IF NOT EXISTS.

BEGIN;

ALTER TABLE correo_buzones
  ADD COLUMN IF NOT EXISTS smtp_cifrado TEXT,
  ADD COLUMN IF NOT EXISTS smtp_iv VARCHAR(64),
  ADD COLUMN IF NOT EXISTS smtp_auth_tag VARCHAR(64),
  ADD COLUMN IF NOT EXISTS smtp_misma_clave BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS copiar_en_enviados BOOLEAN;

COMMENT ON COLUMN correo_buzones.smtp_cifrado IS
  'JSON {host, puerto, usuario, clave} del servidor de SALIDA, cifrado con ENCRYPTION_KEY. NULL: este buzón no manda, sigue por Brevo/.env. Nunca sale por la API.';
COMMENT ON COLUMN correo_buzones.smtp_misma_clave IS
  'Si el SMTP reusa la contraseña del IMAP (checkbox «misma clave»): al cambiar la del IMAP, el SMTP se refresca con ella (CRM#1575, revisión molinangel 28/12).';
COMMENT ON COLUMN correo_buzones.copiar_en_enviados IS
  'Si se guarda copia en la carpeta Enviados al mandar por este buzón. NULL: sin decidir todavía, se comporta como antes de esta tarea (el .env). true/false: decisión explícita.';
  
COMMIT;