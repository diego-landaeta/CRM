-- 403 · Instagram: palabras clave y las tres frases del recorrido (épica #464; #466, #467, #468, #473)
--
-- La primera versión contesta SIN IA: quien comenta o escribe una palabra clave
-- («INFO») recibe su mensaje por privado; se le pregunta qué busca y, cuando
-- responde, entra como prospecto y lo sigue una persona. La IA (#468, #469)
-- queda para después y usará las mismas tablas.
--
-- QUÉ CREA
--   · `ig_keyword_rules`: por cuenta, la palabra, dónde vale y qué se contesta.
--   · `ig_bot_config.welcome_message`: a quien escribe sin palabra clave. Solo se
--     manda con `welcome_enabled`, que nace apagado: por privado también escriben
--     alumnos con sus dudas.
--     (`handoff_message`, que ya existía, es lo que se dice al pasarlo al equipo.)
--   · `ig_conversations.step`: por dónde va la conversación, y `started_with`, con qué palabra empezó.
--   · `ig_conversations.reply_due_at` y `handled_up_to`: los mensajes seguidos se
--     contestan juntos (`debounce_seconds`) y un reinicio no los pierde.
--   · `ig_conversations.lead_attempts` y `lead_error`: el alta que falla se reintenta.
--   · `ig_accounts.activated_at`: no se contesta a comentarios anteriores.
--   · `ig_accounts.webhook_error`: qué dijo Meta si no dejó suscribir los avisos.
--
-- Solo crea y añade. Se puede pasar dos veces.
-- Para deshacerlo: DROP TABLE ig_keyword_rules; y quitar las columnas.

BEGIN;

CREATE TABLE IF NOT EXISTS ig_keyword_rules (
    id               SERIAL        PRIMARY KEY,
    ig_account_id    INTEGER       NOT NULL REFERENCES ig_accounts(id) ON DELETE CASCADE,
    -- En minúsculas y sin tildes: así se compara.
    keyword          VARCHAR(60)   NOT NULL,
    applies_to       VARCHAR(10)   NOT NULL DEFAULT 'both',
    private_message  TEXT          NOT NULL,
    -- NULL = no se contesta en público.
    public_reply     TEXT,
    active           BOOLEAN       NOT NULL DEFAULT true,
    updated_by       INTEGER       REFERENCES users(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_ig_keyword_rules UNIQUE (ig_account_id, keyword),
    CONSTRAINT ig_keyword_rules_applies CHECK (applies_to IN ('comment', 'dm', 'both'))
);

COMMENT ON TABLE ig_keyword_rules IS
  'Palabras clave de cada cuenta de Instagram y lo que se contesta (#473).';

ALTER TABLE ig_bot_config ADD COLUMN IF NOT EXISTS welcome_message TEXT;
ALTER TABLE ig_bot_config ADD COLUMN IF NOT EXISTS welcome_enabled BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE ig_accounts   ADD COLUMN IF NOT EXISTS activated_at TIMESTAMPTZ;
ALTER TABLE ig_accounts   ADD COLUMN IF NOT EXISTS webhook_error TEXT;

-- 'nuevo': aún no se le ha dicho nada · 'preguntado': se le preguntó qué busca ·
-- 'entregado': ya es prospecto y lo lleva una persona.
ALTER TABLE ig_conversations ADD COLUMN IF NOT EXISTS step VARCHAR(12) NOT NULL DEFAULT 'nuevo';
ALTER TABLE ig_conversations DROP CONSTRAINT IF EXISTS ig_conversations_step;
ALTER TABLE ig_conversations ADD CONSTRAINT ig_conversations_step
  CHECK (step IN ('nuevo', 'preguntado', 'entregado'));

-- Cuándo toca atender lo que ha escrito (NULL = nada pendiente) y hasta qué mensaje se atendió.
ALTER TABLE ig_conversations ADD COLUMN IF NOT EXISTS reply_due_at TIMESTAMPTZ;
ALTER TABLE ig_conversations ADD COLUMN IF NOT EXISTS handled_up_to BIGINT NOT NULL DEFAULT 0;
ALTER TABLE ig_conversations ADD COLUMN IF NOT EXISTS lead_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ig_conversations ADD COLUMN IF NOT EXISTS lead_error TEXT;
-- La palabra con la que empezó esta vez (NULL = con la bienvenida): repetirla no dice qué busca.
ALTER TABLE ig_conversations ADD COLUMN IF NOT EXISTS started_with VARCHAR(60);
CREATE INDEX IF NOT EXISTS idx_ig_conversations_por_atender ON ig_conversations (reply_due_at)
    WHERE reply_due_at IS NOT NULL;

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['crm_user', 'crm_iseie_user'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ig_keyword_rules TO %I', r);
      EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE ig_keyword_rules_id_seq TO %I', r);
    END IF;
  END LOOP;
END $$;

COMMIT;
