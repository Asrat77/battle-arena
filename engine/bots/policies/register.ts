// Side-effect import for entry points that may run the trained net (the arena
// today). Kept out of engine/games/gebeta.ts so the browser bundle never
// carries the weights, and so the server only plays the net once P5 adds
// this import (and the level) on purpose.
import gebetaExpert from "./gebeta-expert.json";
import { registerPolicy } from "../policyRegistry";
import type { PolicyFile } from "../policyNet";

registerPolicy("gebeta", "expert", gebetaExpert as PolicyFile);
