import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createRng } from "../rng";
import { gebeta } from "../games/gebeta";
import { legalPits, sow, storeOf } from "../games/gebeta";
import "./policies/register";
import { runArena } from "./arena";
import { checkpointFloats, dummyCheckpoint, floatForward, parseCheckpoint, toPolicyFile } from "./policyExport";
import { forward, observe, pickPit, policyId, type PolicyFile } from "./policyNet";
import { getPolicy, getPolicyId } from "./policyRegistry";
import committed from "./policies/gebeta-expert.json";

/** Random positions reached by random play, with the extra-turn flag the trainer would show. */
function positions(n: number, seed: string) {
  const rng = createRng(seed);
  const out: { board: number[]; seat: 0 | 1; extra: boolean }[] = [];
  while (out.length < n) {
    let board = gebeta.setup({ seed: "x", seats: 2 }).board;
    let seat: 0 | 1 = 0;
    let extra = false;
    for (let ply = 0; ply < 200 && out.length < n; ply++) {
      const legal = legalPits(board, seat);
      if (legal.length === 0) break;
      out.push({ board: [...board], seat, extra });
      const r = sow(board, seat, rng.pick(legal));
      board = r.board;
      extra = r.extraTurn;
      if (!r.extraTurn) seat = seat === 0 ? 1 : 0;
    }
  }
  return out;
}

const Q = 4096;
const toFloatObs = (o: number[]) => o.map((v) => v / Q);

describe("integer policy net", () => {
  test("checkpoint layout: size is checked, tensors come out in trainer order", () => {
    const H = 8;
    assert.equal(checkpointFloats(H, 2), 15 * H + 7 * H + 2 * 3 * H * H); // multiples of 4: no padding
    const buf = dummyCheckpoint(H, 2, "s");
    assert.equal(buf.byteLength, checkpointFloats(H, 2) * 4);
    const net = parseCheckpoint(buf, H, 2);
    assert.equal(net.enc.length, H * 15);
    assert.equal(net.dec.length, 7 * H);
    assert.equal(net.mingru.length, 2);
    assert.throws(() => parseCheckpoint(buf, 16, 2), /needs/);
    assert.throws(() => parseCheckpoint(buf.slice(4), H, 2), /needs/);
    const bad = new Uint8Array(buf);
    new DataView(bad.buffer).setUint32(0, 0x7fc00000, true);
    assert.throws(() => parseCheckpoint(bad, H, 2), /NaN/);
  });

  test("padding: a tensor whose size is not a multiple of 4 floats pushes the next one to a 16-byte boundary", () => {
    const H = 5; // enc 75 floats, dec 35, layer 75: every start is padded up to a multiple of 4
    const n = checkpointFloats(H, 1);
    assert.equal(n, 76 + 36 + 75); // enc at 0, dec at 76 (75 -> 76), layer at 112 (111 -> 112)
    const f = new Float32Array(n);
    f[75] = 99; // padding after enc, must be ignored
    f[76] = 1; // first dec weight
    f[112] = 2; // first layer weight
    const net = parseCheckpoint(new Uint8Array(f.buffer), H, 1);
    assert.equal(net.dec[0], 1);
    assert.equal(net.mingru[0][0], 2);
    assert.equal(net.enc[74], 0);
  });

  for (const [H, L] of [[16, 2], [128, 2]] as const) {
    test(`int net tracks the float reference (hidden ${H}, layers ${L})`, () => {
      const net = parseCheckpoint(dummyCheckpoint(H, L, `ref${H}`), H, L);
      const file = toPolicyFile(net, "test", true);
      let agree = 0;
      let counted = 0;
      let maxErr = 0;
      for (const p of positions(H === 128 ? 3000 : 10_000, `pos${H}`)) {
        const obs = observe(p.board, p.seat, p.extra);
        const i = forward(file, obs);
        const f = floatForward(net, toFloatObs(obs));
        for (let k = 0; k < 6; k++) maxErr = Math.max(maxErr, Math.abs(i.logits[k] / Q - f.logits[k]));
        maxErr = Math.max(maxErr, Math.abs(i.value / Q - f.value));
        const legal = legalPits(p.board, p.seat);
        const fl = [...legal].sort((a, b) => b - a).sort((a, b) => f.logits[b] - f.logits[a])[0];
        const top2 = [...legal].map((k) => f.logits[k]).sort((a, b) => b - a);
        // Only count positions where the float net is clearly decisive (a rounding tie is not a bug).
        if (top2.length < 2 || top2[0] - top2[1] > 0.01) {
          counted++;
          if (pickPit(i, legal) === fl) agree++;
        }
      }
      assert.ok(maxErr < 0.01, `max logit error ${maxErr}`);
      assert.ok(agree / counted > 0.999, `argmax agreement ${agree}/${counted}`);
    });
  }

  test("deterministic: same position, same answer; ties go to the lowest pit", () => {
    const board = gebeta.setup({ seed: "x", seats: 2 }).board;
    const a = forward(committed as PolicyFile, observe(board, 0, false));
    const b = forward(JSON.parse(JSON.stringify(committed)) as PolicyFile, observe(board, 0, false));
    assert.deepEqual(a, b);
    assert.equal(pickPit({ logits: [5, 9, 9, 1, 9, 0], value: 0 }, [0, 1, 2, 4]), 1);
    assert.equal(pickPit({ logits: [5, 9, 9, 1, 9, 0], value: 0 }, [4, 2]), 2);
    assert.throws(() => pickPit(a, []), /no legal/);
  });

  test("golden: the committed dummy net answers the opening exactly like this on every machine", () => {
    const board = gebeta.setup({ seed: "x", seats: 2 }).board;
    const out = forward(committed as PolicyFile, observe(board, 0, false));
    assert.deepEqual(out, GOLDEN_OPENING);
  });

  test("policyId changes with any weight and is registered under the level", () => {
    const f = committed as PolicyFile;
    const g: PolicyFile = JSON.parse(JSON.stringify(f));
    g.dec.w[0] += 1;
    assert.notEqual(policyId(f), policyId(g));
    assert.match(getPolicyId("gebeta", "expert")!, /^gebeta-expert:[0-9a-f]{16}$/);
    assert.equal(getPolicyId("gebeta", "hard"), undefined);
    assert.ok(getPolicy("gebeta", "expert"));
  });

  test("observation matches the trainer: own pits, own store, opponent, flag", () => {
    const board = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 0, 13];
    const o = observe(board, 1, true);
    assert.equal(o.length, 15);
    assert.deepEqual(o.slice(0, 7).map((v) => Math.round((v * 48) / Q)), [8, 9, 10, 11, 12, 0, 13]);
    assert.deepEqual(o.slice(7, 14).map((v) => Math.round((v * 48) / Q)), [1, 2, 3, 4, 5, 6, 7]);
    assert.equal(o[14], Q);
    assert.equal(storeOf(1), 13);
  });
});

describe("expert level in the game and arena", () => {
  test("hidden from players, accepted by the bot", () => {
    assert.ok(!gebeta.botLevels!.levels.includes("expert"));
    assert.deepEqual(gebeta.hiddenBotLevels, ["expert"]);
    assert.match(gebeta.botPolicyId!("expert")!, /^gebeta-expert:/);
    assert.equal(gebeta.botPolicyId!("hard"), undefined);
  });

  test("the dummy net plays whole legal games against easy, both seats", () => {
    const r = runArena(gebeta, ["expert", "easy"], 20, "policy-test");
    assert.equal(r.capped, 0);
    assert.equal(r.sides[0].wins + r.sides[1].wins + r.draws, 20);
  });

  test("same seed, same games", () => {
    const a = runArena(gebeta, ["expert", "medium"], 6, "same");
    const b = runArena(gebeta, ["expert", "medium"], 6, "same");
    assert.deepEqual(a.sides.map((s) => s.wins), b.sides.map((s) => s.wins));
  });
});

const GOLDEN_OPENING = { logits: [100, 98, 1282, -231, -344, -144], value: -281 };
