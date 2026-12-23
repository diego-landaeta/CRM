-- #1212 (gemela de CRM-ISEIE#844): lo que dejó la última «Probar conexión»
-- (botón nuevo en wc.controller.js), para mostrar el estado de la tienda de
-- un vistazo en la pantalla sin repetir la llamada.
--
-- Sin riesgo: tres columnas nuevas, todas opcionales. Para deshacerlo:
--   ALTER TABLE wc_credentials DROP COLUMN last_test_status, DROP COLUMN last_test_message, DROP COLUMN last_test_at;
BEGIN;

ALTER TABLE wc_credentials ADD COLUMN IF NOT EXISTS last_test_status VARCHAR(10);
ALTER TABLE wc_credentials ADD COLUMN IF NOT EXISTS last_test_message TEXT;
ALTER TABLE wc_credentials ADD COLUMN IF NOT EXISTS last_test_at TIMESTAMPTZ;

COMMIT;

