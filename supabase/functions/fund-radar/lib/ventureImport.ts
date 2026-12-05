// Bulk upsert for the Venture Terminal tables. The merge of outside lists and SEC history is
// done by scripts/venture-terminal/build.py; this endpoint only writes its output in batches.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

const TABLES = {
  venture_firms: 'firm_key',
  venture_firm_sources: 'source,source_key',
  venture_funds: 'cik',
} as const;

export type VentureTable = keyof typeof TABLES;
export const MAX_IMPORT_ROWS = 2000;

export function isVentureTable(t: unknown): t is VentureTable {
  return typeof t === 'string' && t in TABLES;
}

export async function importVentureRows(db: SupabaseClient, table: VentureTable, rows: Record<string, unknown>[]) {
  if (!Array.isArray(rows) || rows.length === 0) return { status: 'ok', table, upserted: 0 };
  if (rows.length > MAX_IMPORT_ROWS) return { status: 'error', error: `at most ${MAX_IMPORT_ROWS} rows per call` };
  const stamped = rows.map((r) => ({ ...r, ...(table === 'venture_firm_sources' ? { fetched_at: new Date().toISOString() } : { updated_at: new Date().toISOString() }) }));
  const { error } = await db.from(table).upsert(stamped, { onConflict: TABLES[table] });
  if (error) return { status: 'error', table, error: error.message };
  return { status: 'ok', table, upserted: rows.length };
}
