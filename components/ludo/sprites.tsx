// Ludo art, "Habesha weave": a cotton-cream board edged with tilet bands in green,
// gold and red, enamel coin pawns with a crown cut-out, and a green die with cream
// pips. Pawn and seat colours are fixed hexes (the same in both themes); the board
// surface takes the --lu-* tokens at the end of app/globals.css.

import { useId } from "react";
import { isSafe } from "@/engine/games/ludo";
import type { AnySeat } from "@/engine/types";
import { LANE, LOOP_SQUARES, turnPt, YARD_SPOTS } from "./geometry";
import { colourOf, type LudoColour } from "./seats";

export const U = 26;
export const PAD = 14;
export const BOARD = U * 15 + PAD * 2;

export const PAINT: Record<LudoColour, { hi: string; mid: string; lo: string; yard: string; name: LudoColour }> = {
  blue: { hi: "#6aa6ff", mid: "#2457c9", lo: "#15337f", yard: "#dbe8ff", name: "blue" },
  red: { hi: "#ff8f76", mid: "#cf3d22", lo: "#7f1f10", yard: "#ffe0d8", name: "red" },
  green: { hi: "#72d69b", mid: "#1c9558", lo: "#0e5a33", yard: "#d7f3e2", name: "green" },
  yellow: { hi: "#ffdc6e", mid: "#e1a410", lo: "#8d5f00", yard: "#fff0c2", name: "yellow" },
};

/** The paint of a seat in a match with `seats` seats. */
export const paintOf = (seats: number, seat: AnySeat) => PAINT[colourOf(seats, seat)];

const BAND = ["#1f7a4c", "#e9a91e", "#cf3d22"];
const GOLD = "#e9a91e";

function Star({ cx, cy, r, fill }: { cx: number; cy: number; r: number; fill: string }) {
  let d = "";
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r;
    d += `${i ? "L" : "M"}${(cx + Math.cos(a) * rr).toFixed(2)} ${(cy + Math.sin(a) * rr).toFixed(2)}`;
  }
  return <path d={`${d}Z`} fill={fill} />;
}

/** Stripes of the tilet band along one edge of the board. */
function Band({ x, y, w, h, vertical }: { x: number; y: number; w: number; h: number; vertical: boolean }) {
  const n = Math.round((vertical ? h : w) / U * 2);
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <rect key={i} fill={BAND[i % 3]}
          x={vertical ? x : x + (i * w) / n} y={vertical ? y + (i * h) / n : y}
          width={vertical ? w : w / n} height={vertical ? h / n : h} />
      ))}
    </>
  );
}

/** The four yards, the loop, the home lanes, the stars and the centre, with the board turned `turns` quarters. No pawns. */
export function BoardArt({ seats = 2, turns = 0 }: { seats?: number; turns?: number }) {
  const W = U * 15;
  const mid = W / 2;
  const four = seats > 2;
  // Seat in each quarter of the board, clockwise from top-left; null for a quarter nobody uses.
  const seatAt = (q: number): AnySeat | null => (four ? (q as AnySeat) : q === 0 ? 0 : q === 2 ? 1 : null);
  const colourAt = (q: number) => { const s = seatAt(q); return s === null ? null : PAINT[colourOf(seats, s)]; };
  const spin = (q: number) => `rotate(${q * 90} ${mid} ${mid})`;
  const cell = (c: number, r: number, fill: string, key: string) => (
    <rect key={key} x={c * U + 1.5} y={r * U + 1.5} width={U - 3} height={U - 3} rx={5} fill={fill} stroke="var(--lu-edge)" strokeWidth={1.4} />
  );
  const yard = (q: number) => {
    const paint = colourAt(q);
    const x = 0, y = 0;
    return (
      <g key={`y${q}`} transform={spin(q)}>
        <rect x={x + 3} y={y + 3} width={6 * U - 6} height={6 * U - 6} rx={18} fill={paint ? paint.yard : "var(--lu-yard)"} stroke="var(--lu-edge)" strokeWidth={2} />
        <rect x={x + U * 1.05} y={y + U * 1.05} width={U * 3.9} height={U * 3.9} rx={U * 1.4} fill="#fff" opacity={0.55} />
        {paint === null ? (
          // An unused corner gets a small woven diamond instead of a blank pad.
          <g transform={`translate(${x + 3 * U},${y + 3 * U})`} opacity={0.5}>
            <path d="M0 -26 L26 0 L0 26 L-26 0Z" fill="none" stroke={BAND[0]} strokeWidth={3} />
            <path d="M0 -15 L15 0 L0 15 L-15 0Z" fill="none" stroke={GOLD} strokeWidth={3} />
            <circle r={4.5} fill={BAND[2]} />
          </g>
        ) : null}
      </g>
    );
  };
  const starts: Record<number, string> = {};
  for (let s = 0; s < seats; s++) starts[four ? s * 13 : s * 26] = PAINT[colourOf(seats, s as AnySeat)].hi;
  const cx = 6 * U, cy = 6 * U;
  return (
    <svg viewBox={`0 0 ${BOARD} ${BOARD}`} className="absolute inset-0 h-full w-full" aria-hidden>
      <defs>
        <filter id="lu-lift" x="-10%" y="-10%" width="120%" height="125%">
          <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#000" floodOpacity="0.3" />
        </filter>
      </defs>
      <g transform={`translate(${PAD},${PAD})`}>
        <rect x={-10} y={-10} width={W + 20} height={W + 20} rx={22} fill="var(--lu-frame)" filter="url(#lu-lift)" />
        <rect x={-5} y={-5} width={W + 10} height={W + 10} rx={18} fill="var(--lu-board)" />
        <Band x={-5} y={-5} w={W + 10} h={5} vertical={false} />
        <Band x={-5} y={W} w={W + 10} h={5} vertical={false} />
        <Band x={-5} y={-5} w={5} h={W + 10} vertical />
        <Band x={W} y={-5} w={5} h={W + 10} vertical />
        {/* Everything inside the frame is drawn for turn 0 and spun as one, so the viewer's corner lands bottom-left. */}
        <g transform={spin(turns)}>
          {[0, 1, 2, 3].map(yard)}
          {/* The dashed pawn rings stay upright, so their drop shadow offset points the same way for every seat. */}
          {LOOP_SQUARES.map((p, i) => cell(p.c, p.r, starts[i] ?? "var(--lu-cell)", `l${i}`))}
          {[0, 1, 2, 3].map((q) => { const paint = colourAt(q); return paint && LANE[q].map((p, i) => cell(p.c, p.r, paint.hi, `h${q}${i}`)); })}
          {LOOP_SQUARES.map((p, i) => isSafe(i) && (
            <Star key={`s${i}`} cx={p.c * U + U / 2} cy={p.r * U + U / 2} r={i in starts ? U * 0.3 : U * 0.34} fill={i in starts ? "#fff" : GOLD} />
          ))}
          {/* Centre: each seat's triangle, woven cream on the sides nobody uses. */}
          {[0, 1, 2, 3].map((q) => (
            <polygon key={`t${q}`} transform={spin(q)} points={`${cx},${cy} ${cx},${cy + 3 * U} ${cx + 1.5 * U},${cy + 1.5 * U}`} fill={colourAt(q)?.mid ?? "var(--lu-yard)"} />
          ))}
          <rect x={cx} y={cy} width={3 * U} height={3 * U} fill="none" stroke="var(--lu-edge)" strokeWidth={1.5} />
          <path d={`M${cx} ${cy}L${cx + 3 * U} ${cy + 3 * U}M${cx + 3 * U} ${cy}L${cx} ${cy + 3 * U}`} stroke="var(--lu-edge)" strokeWidth={1.2} opacity={0.6} />
          <Star cx={cx + 1.5 * U} cy={cy + 1.5 * U} r={U * 0.5} fill="#fff" />
          <Star cx={cx + 1.5 * U} cy={cy + 1.5 * U} r={U * 0.3} fill={GOLD} />
        </g>
        {[0, 1, 2, 3].map((q) => {
          const paint = colourAt(q);
          return paint && YARD_SPOTS[0].map((p0, t) => {
            const p = turnPt(p0, q + turns);
            return (
              <circle key={`${q}${t}`} cx={p.c * U} cy={p.r * U + 3} r={U * 0.62}
                fill={paint.mid} opacity={0.16} stroke={paint.mid} strokeOpacity={0.45} strokeWidth={1.6} strokeDasharray="3 3" />
            );
          });
        })}
      </g>
    </svg>
  );
}

/** An enamel coin pawn with a crown cut-out. Sized by its parent; it draws in a 24×28 box. */
export function Pawn({ colour, ring = false }: { colour: LudoColour; ring?: boolean }) {
  const { hi, mid, lo } = PAINT[colour];
  const id = useId().replace(/[^a-zA-Z0-9-]/g, "");
  return (
    <svg viewBox="-13 -12 26 28" className="block h-full w-full overflow-visible" aria-hidden>
      <defs>
        <radialGradient id={`${id}-g`} cx=".35" cy=".3" r=".8">
          <stop offset="0" stopColor="#fff" stopOpacity=".9" />
          <stop offset=".25" stopColor={hi} />
          <stop offset=".7" stopColor={mid} />
          <stop offset="1" stopColor={lo} />
        </radialGradient>
      </defs>
      {ring && <ellipse className="ludo-ring" cx="0" cy="6" rx="13" ry="6.5" fill="none" stroke="#fff" strokeWidth="2.4" />}
      <ellipse cx="0" cy="12" rx="9.5" ry="3.2" fill="#000" opacity=".28" />
      <ellipse cx="0" cy="9" rx="9.5" ry="4" fill={lo} />
      <rect x="-9.5" y="2" width="19" height="7" fill={mid} />
      <ellipse cx="0" cy="2" rx="9.5" ry="4" fill={`url(#${id}-g)`} />
      <path d="M-5 2 L-5 -3 L-2.5 0 L0 -5 L2.5 0 L5 -3 L5 2Z" fill="#fff" opacity=".92" />
      <ellipse cx="0" cy="2.6" rx="9.5" ry="1" fill={lo} opacity=".25" />
    </svg>
  );
}

const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};

/** The green die, cream pips. `face` 1..6, or null for a blank resting die. */
export function DieFace({ face, className = "" }: { face: number | null; className?: string }) {
  return (
    <svg viewBox="-26 -26 52 54" className={className} aria-hidden>
      <rect x="-20" y="-18" width="40" height="40" rx="7" fill="#000" opacity=".22" transform="translate(2,4)" />
      <rect x="-20" y="-20" width="40" height="40" rx="7" fill="#2e9a63" stroke="#1b6a43" strokeWidth="2.5" />
      <rect x="-17" y="-17" width="34" height="14" rx="6" fill="#fff" opacity=".22" />
      {face !== null && PIPS[face].map(([a, b], i) => <circle key={i} cx={a * 10} cy={b * 10} r="4.4" fill="#fff4d1" />)}
      {face === null && <path d="M-6 -2 L0 -9 L6 -2 L0 5Z" fill="#fff4d1" opacity=".55" />}
    </svg>
  );
}
