export const TABLES = ["members", "plots", "machines", "crops", "materials", "sites", "record_types", "records", "record_members", "record_plots", "photos", "record_revisions"];

export async function dumpAllTables(db) {
  const tables = {};
  for (const t of TABLES) {
    const { results } = await db.prepare(`SELECT * FROM ${t}`).all();
    tables[t] = results;
  }
  return { exported_at: new Date().toISOString(), tables };
}
