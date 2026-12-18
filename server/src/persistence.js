import pg from "pg";

const DDL = `
CREATE TABLE IF NOT EXISTS asistencia_state (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  payload jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
`;

export function createPostgresPersistence(connectionString) {
  const pool = new pg.Pool({
    connectionString,
    max: 4,
    connectionTimeoutMillis: 8_000,
    idleTimeoutMillis: 30_000,
    ssl: connectionString.includes("localhost")
      ? undefined
      : { rejectUnauthorized: false },
  });
  let ready = false;

  async function ensure() {
    if (ready) return;
    await pool.query(DDL);
    ready = true;
  }

  return {
    kind: "postgres",
    async load() {
      await ensure();
      const r = await pool.query("SELECT payload FROM asistencia_state WHERE id = 1");
      if (!r.rows.length) return null;
      return r.rows[0].payload;
    },
    async save(state) {
      await ensure();
      await pool.query(
        `INSERT INTO asistencia_state (id, payload, updated_at)
         VALUES (1, $1::jsonb, now())
         ON CONFLICT (id) DO UPDATE
         SET payload = EXCLUDED.payload, updated_at = now()`,
        [state]
      );
    },
  };
}