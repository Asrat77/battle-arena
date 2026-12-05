// Usage: DATABASE_URL=... npx tsx engine/parity/exportMatches.ts [--out gebeta-matches.jsonl]
// Exports every finished Gebeta match from the database as golden transitions (same format
// as generate.ts). READ ONLY: a single SELECT inside a read-only transaction; nothing is written.
// The `matches` document lives in the `kv` table, so one row holds all matches.
import { writeFileSync } from "node:fs";
import { Client } from "pg";
import type { MatchRecord } from "../types";
import { transitionsFromLog } from "./gebetaParity";

const i = process.argv.indexOf("--out");
const out = i > 0 && process.argv[i + 1] ? process.argv[i + 1] : "gebeta-matches.jsonl";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("set DATABASE_URL (read-only use only)");
  const db = new Client({ connectionString: url });
  await db.connect();
  let value: Record<string, { record: MatchRecord }> = {};
  try {
    await db.query("begin transaction read only");
    const r = await db.query("select value from kv where key = 'matches'");
    await db.query("rollback");
    value = (r.rows[0]?.value ?? {}) as typeof value;
  } finally {
    await db.end();
  }
  const lines: string[] = [];
  let matches = 0;
  for (const m of Object.values(value)) {
    if (m.record.gameId !== "gebeta") continue;
    matches++;
    for (const t of transitionsFromLog(m.record.matchId, m.record.log)) lines.push(JSON.stringify(t));
  }
  writeFileSync(out, lines.length ? lines.join("\n") + "\n" : "");
  console.log(`wrote ${out}: ${lines.length} transitions from ${matches} gebeta matches`);
}
void main();
