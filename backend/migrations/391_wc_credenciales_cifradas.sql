-- #1212 (gemela de CRM-ISEIE#844): los secretos de WooCommerce guardados en
-- claro (`consumer_secret`, `wp_app_password`) pasan a cifrado AES-256-GCM,
-- igual que ya hace `api_credentials` (credentials.model.js). No hay migración
-- de datos aparte: `wc.model.js` cifra la fila la primera vez que la lee
-- ("se cura sola", mismo patrón de CRM-ISEIE#844) y vacía la columna vieja.
--
-- Sin riesgo: solo añade columnas, nada se borra. Para deshacerlo:
--   ALTER TABLE wc_credentials
--     DROP COLUMN consumer_secret_encrypted, DROP COLUMN consumer_secret_iv, DROP COLUMN consumer_secret_auth_tag,
--     DROP COLUMN wp_app_password_encrypted, DROP COLUMN wp_app_password_iv, DROP COLUMN wp_app_password_auth_tag;
BEGIN;

ALTER TABLE wc_credentials ADD COLUMN IF NOT EXISTS consumer_secret_encrypted TEXT;
ALTER TABLE wc_credentials ADD COLUMN IF NOT EXISTS consumer_secret_iv VARCHAR(32);
ALTER TABLE wc_credentials ADD COLUMN IF NOT EXISTS consumer_secret_auth_tag VARCHAR(32);
ALTER TABLE wc_credentials ADD COLUMN IF NOT EXISTS wp_app_password_encrypted TEXT;
ALTER TABLE wc_credentials ADD COLUMN IF NOT EXISTS wp_app_password_iv VARCHAR(32);
ALTER TABLE wc_credentials ADD COLUMN IF NOT EXISTS wp_app_password_auth_tag VARCHAR(32);

COMMENT ON COLUMN wc_credentials.consumer_secret IS 'Obsoleta (#1212): se guarda cifrada en consumer_secret_encrypted/_iv/_auth_tag. Queda vacía tras la primera lectura de una fila antigua.';
COMMENT ON COLUMN wc_credentials.wp_app_password IS 'Obsoleta (#1212): se guarda cifrada en wp_app_password_encrypted/_iv/_auth_tag. Queda vacía tras la primera lectura de una fila antigua.';

COMMIT;

