// Usage: npx tsx engine/parity/validate.ts file.jsonl
// Re-runs every line through gebeta.ts and exits 1 on the first mismatch.
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { checkLine } from "./gebetaParity";

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("usage: validate.ts file.jsonl");
  let n = 0;
  for await (const line of createInterface({ input: createReadStream(file) })) {
    if (!line.trim()) continue;
    n++;
    const err = checkLine(line, n);
    if (err) {
      console.error(`MISMATCH ${err}`);
      process.exit(1);
    }
  }
  console.log(`ok: ${n} transitions match gebeta.ts`);
}
void main();
