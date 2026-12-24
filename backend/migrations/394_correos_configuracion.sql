
BEGIN;

-- Configuración de correos automáticos administrada desde el CRM (#1203).
CREATE TABLE IF NOT EXISTS correos_configuracion (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL,
  actualizado_por INTEGER REFERENCES users(id) ON DELETE SET NULL,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Historial de quién modificó cada configuración y cuándo.
CREATE TABLE IF NOT EXISTS correos_configuracion_auditoria (
  id BIGSERIAL PRIMARY KEY,
  clave TEXT NOT NULL,
  valor_anterior TEXT,
  valor_nuevo TEXT,
  usuario_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_correos_config_auditoria_clave
  ON correos_configuracion_auditoria (clave);

CREATE INDEX IF NOT EXISTS idx_correos_config_auditoria_fecha
  ON correos_configuracion_auditoria (creado_en DESC);

-- Dar permisos únicamente si los roles existen.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'crm_user') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE
      ON correos_configuracion TO crm_user;

    GRANT SELECT, INSERT
      ON correos_configuracion_auditoria TO crm_user;

    GRANT USAGE, SELECT
      ON SEQUENCE correos_configuracion_auditoria_id_seq TO crm_user;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'crm_iseie_user') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE
      ON correos_configuracion TO crm_iseie_user;

    GRANT SELECT, INSERT
      ON correos_configuracion_auditoria TO crm_iseie_user;

    GRANT USAGE, SELECT
      ON SEQUENCE correos_configuracion_auditoria_id_seq TO crm_iseie_user;
  END IF;
END $$;

COMMIT;
