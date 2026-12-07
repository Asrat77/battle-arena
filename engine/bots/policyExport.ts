// Turns a PufferLib checkpoint (flat little-endian fp32, see rl/gebeta/POLICY.md)
// into the integer policy file engine/bots/policyNet.ts runs. Export-time code
// only: it may use floats and Math.exp; the runtime never does.
import { createRng } from "../rng";
import {
  ACTIONS, FRAC, OBS, ONE, POLICY_FORMAT, SIG_ENTRIES, SIG_RANGE, SIG_STEP_BITS,
  type Matrix, type PolicyFile,
} from "./policyNet";

export interface FloatNet {
  hidden: number;
  layers: number;
  enc: Float32Array; // hidden x 15
  dec: Float32Array; // 7 x hidden (rows 0..5 logits, row 6 value)
  mingru: Float32Array[]; // layers x (3*hidden x hidden); rows: hidden, gate, proj
}

/** Parameter tensors in the trainer's registration order: encoder, decoder, then MinGRU layers. */
function shapes(hidden: number, layers: number): number[] {
  return [hidden * OBS, (ACTIONS + 1) * hidden, ...Array.from({ length: layers }, () => 3 * hidden * hidden)];
}

/** Float count of a checkpoint; each tensor starts on a 16-byte (4 float) boundary like the trainer's allocator. */
export function checkpointFloats(hidden: number, layers: number): number {
  let n = 0;
  for (const s of shapes(hidden, layers)) n = Math.ceil(n / 4) * 4 + s;
  return n;
}

export function parseCheckpoint(buf: Uint8Array, hidden: number, layers: number): FloatNet {
  const want = checkpointFloats(hidden, layers);
  if (buf.byteLength !== want * 4) {
    throw new Error(`checkpoint is ${buf.byteLength} bytes; hidden=${hidden}, layers=${layers} needs ${want * 4}. Check hidden_size and num_layers in gebeta.ini.`);
  }
  const f = new Float32Array(want);
  new Uint8Array(f.buffer).set(buf); // fp32 little-endian on every platform we run on
  const parts: Float32Array[] = [];
  let off = 0;
  for (const s of shapes(hidden, layers)) {
    off = Math.ceil(off / 4) * 4;
    parts.push(f.slice(off, off + s));
    off += s;
  }
  for (const v of f) if (!Number.isFinite(v)) throw new Error("checkpoint contains NaN or Infinity");
  return { hidden, layers, enc: parts[0], dec: parts[1], mingru: parts.slice(2) };
}

/** A randomly initialised checkpoint (uniform +-sqrt(3/fan_in) scaled like the trainer's Kaiming init). */
export function dummyCheckpoint(hidden: number, layers: number, seed: string): Uint8Array {
  const rng = createRng(`dummy-policy:${seed}`);
  const out = new Float32Array(checkpointFloats(hidden, layers));
  let off = 0;
  const gains = [Math.SQRT2, 1, ...Array.from({ length: layers }, () => 1)];
  const fanIns = [OBS, hidden, ...Array.from({ length: layers }, () => hidden)];
  shapes(hidden, layers).forEach((n, t) => {
    off = Math.ceil(off / 4) * 4;
    const bound = gains[t] * Math.sqrt(3 / fanIns[t]);
    for (let i = 0; i < n; i++) out[off + i] = (rng.next() * 2 - 1) * bound;
    off += n;
  });
  return new Uint8Array(out.buffer);
}

function quantize(w: Float32Array): Matrix {
  let max = 0;
  for (const v of w) max = Math.max(max, Math.abs(v));
  let shift = 14;
  while (shift > 0 && max * 2 ** shift > 32767) shift--;
  if (max * 2 ** shift > 32767) throw new Error(`weight ${max} too large for int16`);
  return { shift, w: Array.from(w, (v) => Math.round(v * 2 ** shift)) };
}

export function sigmoidTable(): number[] {
  const t: number[] = [];
  for (let i = 0; i < SIG_ENTRIES; i++) {
    const x = -SIG_RANGE + (i << SIG_STEP_BITS) / ONE;
    t.push(Math.round(ONE / (1 + Math.exp(-x))));
  }
  return t;
}

export function toPolicyFile(net: FloatNet, note: string, dummy = false): PolicyFile {
  return {
    format: POLICY_FORMAT,
    note,
    ...(dummy ? { dummy: true } : {}),
    hidden: net.hidden,
    layers: net.layers,
    enc: quantize(net.enc),
    mingru: net.mingru.map(quantize),
    dec: quantize(net.dec),
    sigmoid: sigmoidTable(),
  };
}

const sigF = (x: number) => 1 / (1 + Math.exp(-x));

/** Float forward pass from zero state, the same maths as the trainer. Used only to check the integer net. */
export function floatForward(net: FloatNet, obs: readonly number[]): { logits: number[]; value: number } {
  const H = net.hidden;
  const mv = (w: Float32Array, rows: number, cols: number, x: number[]) =>
    Array.from({ length: rows }, (_, r) => {
      let a = 0;
      for (let c = 0; c < cols; c++) a += w[r * cols + c] * x[c];
      return a;
    });
  let x = mv(net.enc, H, OBS, [...obs]);
  for (const w of net.mingru) {
    const c = mv(w, 3 * H, H, x);
    x = x.map((xi, i) => {
      const z = sigF(c[H + i]);
      const ht = c[i] >= 0 ? c[i] + 0.5 : sigF(c[i]);
      const h = ht * z;
      const s = sigF(c[2 * H + i]);
      return s * h + (1 - s) * xi;
    });
  }
  const o = mv(net.dec, ACTIONS + 1, H, x);
  return { logits: o.slice(0, ACTIONS), value: o[ACTIONS] };
}

export { FRAC };
