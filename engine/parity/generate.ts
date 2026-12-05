// Usage: npx tsx engine/parity/generate.ts [--games 100000] [--seed 1] [--out path.jsonl]
// Writes the edge cases first, then every step of N random games, one JSON object per line.
import { createWriteStream } from "node:fs";
import { once } from "node:events";
import { edgeCases, randomGames, type Transition } from "./gebetaParity";

const arg = (name: string, d: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d;
};
const games = Number(arg("games", "100000"));
const seed = Number(arg("seed", "1"));
const out = arg("out", `gebeta-golden-${games}.jsonl`);

async function main() {
  const ws = createWriteStream(out);
  let buf: string[] = [];
  const flush = async () => {
    if (!buf.length) return;
    const ok = ws.write(buf.join(""));
    buf = [];
    if (!ok) await once(ws, "drain");
  };
  const push = (t: Transition) => buf.push(JSON.stringify(t) + "\n");
  for (const t of edgeCases()) push(t);
  // randomGames is synchronous; flush in chunks via the buffer size check.
  const { moves } = randomGames(games, seed, (t) => {
    push(t);
    if (buf.length >= 50_000) {
      ws.write(buf.join(""));
      buf = [];
    }
  });
  await flush();
  ws.end();
  await once(ws, "finish");
  console.log(`wrote ${out}: ${edgeCases().length} edge cases + ${moves} random moves from ${games} games (seed ${seed})`);
}
void main();
