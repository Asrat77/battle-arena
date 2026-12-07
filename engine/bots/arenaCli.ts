// npm run bots:arena -- <game> <a> <b> [N] [--seed s] [--seats k]
// a and b are bot levels (e.g. easy, hard) or "idle" (the timeout move, a weak baseline).
import { getGame, listGames } from "../registry";
import "./policies/register";
import { formatResult, runArena, IDLE } from "./arena";

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const [, v] = args.splice(i, 2);
  return v;
};
const seed = flag("--seed") ?? "arena";
const seats = Number(flag("--seats") ?? 2);
const [gameId, a, b, nStr] = args;

function usage(msg: string): never {
  console.error(`${msg}\nusage: npm run bots:arena -- <game> <a> <b> [N=100] [--seed s] [--seats k]`);
  console.error(`games: ${listGames().map((g) => g.id).join(", ")}   levels: per game botLevels, or "${IDLE}"`);
  process.exit(1);
}

if (!gameId || !a || !b) usage("missing arguments");
const game = getGame(gameId);
if (!game) usage(`unknown game "${gameId}"`);
const n = nStr ? Number(nStr) : 100;
if (!Number.isInteger(n) || n < 1) usage(`bad N "${nStr}"`);
if (!(game.seats ?? [2]).includes(seats)) usage(`${game.id} does not allow ${seats} seats`);
const known = new Set<string>([IDLE, ...(game.botLevels?.levels ?? []), ...(game.hiddenBotLevels ?? [])]);
for (const l of [a, b]) {
  if (game.botLevels && !known.has(l)) usage(`unknown level "${l}" for ${game.id}`);
}
console.log(formatResult(runArena(game, [a, b], n, seed, seats)));
