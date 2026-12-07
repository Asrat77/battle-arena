// npm run policy:export -- <checkpoint.bin> [--hidden 128] [--layers 2] [--note text] [--out file]
// npm run policy:export -- --dummy [--hidden 16] [--layers 2] [--seed s] [--out file]
// Writes the integer policy file (default engine/bots/policies/gebeta-expert.json) and prints its policyId.
import { readFileSync, writeFileSync } from "node:fs";
import { dummyCheckpoint, parseCheckpoint, toPolicyFile } from "./policyExport";
import { policyId } from "./policyNet";

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  return args.splice(i, 2)[1];
};
const isDummy = args.includes("--dummy");
if (isDummy) args.splice(args.indexOf("--dummy"), 1);
const hidden = Number(flag("--hidden") ?? (isDummy ? 16 : 128));
const layers = Number(flag("--layers") ?? 2);
const out = flag("--out") ?? new URL("./policies/gebeta-expert.json", import.meta.url).pathname;
const seed = flag("--seed") ?? "v1";
const note = flag("--note") ?? (isDummy ? `random dummy net, seed ${seed}` : "");
const [ckpt] = args;
if (!isDummy && !ckpt) {
  console.error("usage: policy:export <checkpoint.bin> [--hidden 128] [--layers 2] [--note text] [--out file]\n       policy:export --dummy [--hidden 16] [--layers 2] [--seed s] [--out file]");
  process.exit(1);
}
const buf = isDummy ? dummyCheckpoint(hidden, layers, seed) : readFileSync(ckpt);
const file = toPolicyFile(parseCheckpoint(buf, hidden, layers), note, isDummy);
writeFileSync(out, JSON.stringify(file));
console.log(`wrote ${out}\npolicyId ${policyId(file)}${isDummy ? "  (DUMMY, do not ship)" : ""}`);
