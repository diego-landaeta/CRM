import { query, getClient } from '../../shared/config/db.js';

export async function obtenerConfiguraciones() {
  const resultado = await query(`
    SELECT clave, valor, actualizado_por, actualizado_en
    FROM correos_configuracion
    ORDER BY clave
  `);

  return resultado.rows;
}

export async function obtenerConfiguracion(clave) {
  const resultado = await query(
    `SELECT clave, valor, actualizado_por, actualizado_en
     FROM correos_configuracion
     WHERE clave = $1
     LIMIT 1`,
    [clave],
  );

  return resultado.rows[0] ?? null;
}

export async function guardarConfiguracion({
  clave,
  valor,
  usuarioId,
}) {
  const db = await getClient();

  try {
    await db.query('BEGIN');

    const anterior = await db.query(
      `SELECT valor
       FROM correos_configuracion
       WHERE clave = $1
       FOR UPDATE`,
      [clave],
    );

    const valorAnterior = anterior.rows[0]?.valor ?? null;

    const resultado = await db.query(
      `INSERT INTO correos_configuracion (
         clave, valor, actualizado_por, actualizado_en
       )
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (clave)
       DO UPDATE SET
         valor = EXCLUDED.valor,
         actualizado_por = EXCLUDED.actualizado_por,
         actualizado_en = NOW()
       RETURNING clave, valor, actualizado_por, actualizado_en`,
      [clave, valor, usuarioId],
    );

    await db.query(
      `INSERT INTO correos_configuracion_auditoria (
         clave, valor_anterior, valor_nuevo, usuario_id
       )
       VALUES ($1, $2, $3, $4)`,
      [clave, valorAnterior, valor, usuarioId],
    );

    await db.query('COMMIT');

    return resultado.rows[0];
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    db.release();
  }
}

/**
 * «Quitar» de la pantalla: vuelve a mandar el `.env` (o nada, si tampoco hay
 * nada ahí). Si no había nada guardado, no hace nada ni deja rastro.
 */
export async function borrarConfiguracion(clave, usuarioId) {
  const db = await getClient();

  try {
    await db.query('BEGIN');

    const anterior = await db.query(
      `SELECT valor
       FROM correos_configuracion
       WHERE clave = $1
       FOR UPDATE`,
      [clave],
    );

    if (anterior.rows[0]) {
      await db.query(`DELETE FROM correos_configuracion WHERE clave = $1`, [clave]);

      await db.query(
        `INSERT INTO correos_configuracion_auditoria (
           clave, valor_anterior, valor_nuevo, usuario_id
         )
         VALUES ($1, $2, NULL, $3)`,
        [clave, anterior.rows[0].valor, usuarioId],
      );
    }

    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    db.release();
  }
}