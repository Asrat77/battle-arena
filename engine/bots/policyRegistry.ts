// Which trained nets are loaded, by game and level. Empty until an entry point
// imports engine/bots/policies/register.ts.
import { policyId, type PolicyFile } from "./policyNet";

const nets = new Map<string, { file: PolicyFile; id: string }>();
const key = (game: string, level: string) => `${game}:${level}`;

export function registerPolicy(game: string, level: string, file: PolicyFile): void {
  nets.set(key(game, level), { file, id: policyId(file, `${game}-${level}`) });
}
export const getPolicy = (game: string, level: string) => nets.get(key(game, level))?.file;
/** `name:hash` of the net behind a level, or undefined for a search level or an unloaded net. */
export const getPolicyId = (game: string, level: string) => nets.get(key(game, level))?.id;
