/** One writer per service. Coalesce feed imports, preserving newer edits during I/O. */
export function writeQueue(write) {
  const pending = new Map();
  let active;
  async function flush() {
    while (pending.size) {
      if (!active) {
        const batch = Array.from(pending.values()).slice(0, 100);
        active = Promise.resolve().then(() => write(batch)).then(() => {
          for (const row of batch)
            if (pending.get(row.id) === row) pending.delete(row.id);
        }).finally(() => { active = undefined; });
      }
      await active;
    }
  }
  return {
    put(id, data) { pending.set(id, { id, data }); },
    flush
  };
}

export async function connectCloud(url, restore) {
  const { neon } = await import("@neondatabase/serverless");
  const sql = neon(url);
  await sql`CREATE TABLE IF NOT EXISTS dellivery_records
    (id TEXT PRIMARY KEY, data TEXT NOT NULL)`;
  let cursor = "";
  for (;;) {
    const rows = await sql`SELECT id, data FROM dellivery_records
      WHERE id > ${cursor} ORDER BY id LIMIT 100`;
    for (const row of rows) restore(row.id, row.data);
    if (rows.length < 100) break;
    cursor = rows.at(-1).id;
  }
  return writeQueue(async batch => {
    await sql`INSERT INTO dellivery_records (id, data)
      SELECT id, data FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb)
      AS incoming(id text, data text)
      ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`;
  });
}
