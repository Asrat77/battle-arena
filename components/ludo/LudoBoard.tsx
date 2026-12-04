"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { AdapterPlayer } from "@/components/match/adapter";
import { Button } from "@/components/ui/Button";
import { HOME, TOKENS, YARD, type LudoMove, type LudoView } from "@/engine/games/ludo";
import type { AnySeat, AnyViewer } from "@/engine/types";
import { KEY_HINT_CLASS, useHotkeys } from "@/lib/useHotkeys";
import { pathBetween, rotation, spot, turnPt, yardCentre } from "./geometry";
import { colourOf } from "./seats";
import { homeCount, lastWords, who } from "./status";
import { BoardArt, BOARD, DieFace, Pawn, PAD, paintOf, U } from "./sprites";

const STEP_MS = 150;
const ROLL_MS = 720;

const seatsOf = (n: number) => Array.from({ length: n }, (_, i) => i as AnySeat);

/** Pawn positions as drawn: they walk square by square towards the view, captured pawns drop back last. */
function useShownTokens(tokens: LudoView["tokens"]) {
  const [shown, setShown] = useState<number[][]>(() => tokens.map((t) => t.slice()));
  const [moving, setMoving] = useState<{ seat: AnySeat; token: number; n: number } | null>(null);
  const current = useRef(shown);
  current.current = shown;
  const key = JSON.stringify(tokens);

  useEffect(() => {
    const from = current.current;
    const frames: { seat: AnySeat; token: number; value: number; walk: boolean }[] = [];
    const captured: typeof frames = [];
    for (const seat of seatsOf(tokens.length)) {
      for (let t = 0; t < TOKENS; t++) {
        const a = from[seat][t], b = tokens[seat][t];
        if (a === b) continue;
        if (b === YARD) captured.push({ seat, token: t, value: b, walk: false });
        else {
          const path = pathBetween(a, b);
          // A long jump, such as scrubbing a replay, goes straight there.
          (path.length > 8 ? [b] : path).forEach((value) => frames.push({ seat, token: t, value, walk: true }));
        }
      }
    }
    const queue = [...frames, ...captured];
    if (!queue.length) return;
    let i = 0, n = 0;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      const f = queue[i++];
      if (!f) { setMoving(null); return; }
      setShown((s) => {
        const copy = s.map((t) => t.slice());
        copy[f.seat][f.token] = f.value;
        return copy;
      });
      setMoving(f.walk ? { seat: f.seat, token: f.token, n: ++n } : null);
      timer = setTimeout(next, f.walk ? STEP_MS : STEP_MS * 2);
    };
    next();
    return () => {
      clearTimeout(timer);
      // A newer view arrived mid-walk: land on it now.
      setShown(tokens.map((t) => t.slice()));
      setMoving(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { shown, moving };
}

/** The face to show, and whether the die is tumbling. Not on first paint: a refresh should not replay a roll. */
function useDie(view: LudoView, sent: boolean) {
  const truth = view.dice ?? view.last?.die ?? null;
  const [tumble, setTumble] = useState(false);
  const [flick, setFlick] = useState(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setTumble(true);
    const t = setTimeout(() => setTumble(false), ROLL_MS);
    return () => clearTimeout(t);
  }, [view.rolls]);
  const rolling = tumble || sent;
  useEffect(() => {
    if (!rolling) return;
    const t = setInterval(() => setFlick(1 + Math.floor(Math.random() * 6)), 85);
    return () => clearInterval(t);
  }, [rolling]);
  return { face: rolling ? flick : truth, rolling };
}

export function LudoBoard({ view, seat, names, disabled = false, onMove, error }: {
  view: LudoView;
  seat: AnyViewer;
  names: readonly string[];
  /** Accepted for parity with other boards; the match frame already shows the players. */
  players?: readonly AdapterPlayer[];
  disabled?: boolean;
  onMove?(m: LudoMove): void;
  error?: unknown;
}) {
  const seats = view.seats;
  const four = seats > 2;
  const seatList = useMemo(() => seatsOf(seats), [seats]);
  const turns = rotation(seat, seats);
  const { shown, moving } = useShownTokens(view.tokens);
  // A tap on Roll shows the tumble at once; it stops when the server's answer arrives or refuses.
  const [sent, setSent] = useState<{ rolls: number; error: unknown } | null>(null);
  const pendingRoll = sent !== null && sent.rolls === view.rolls && sent.error === error;
  const { face, rolling } = useDie(view, pendingRoll);

  const mine = seat !== "spectator" && view.turn === seat && view.phase !== "over" && !disabled && Boolean(onMove);
  const canRoll = mine && view.phase === "roll" && !pendingRoll;
  const picking = mine && view.phase === "move";
  const legal = picking ? view.legal : [];
  const roll = () => { setSent({ rolls: view.rolls, error }); onMove?.({ type: "roll" }); };
  const pick = (token: number) => { if (legal.includes(token)) onMove?.({ type: "move", token }); };

  useHotkeys((e) => {
    if ((e.key === " " || e.key === "Enter") && canRoll) { roll(); return true; }
    const n = Number(e.key);
    if (picking && Number.isInteger(n) && n >= 1 && n <= TOKENS && legal.includes(n - 1)) { pick(n - 1); return true; }
    return false;
  }, mine);

  // Pawns that share a square (a pair or more of one colour, or both colours on a star) sit side by side.
  const crowd = useMemo(() => {
    const at = new Map<string, number>();
    for (const s of seatList) for (let t = 0; t < TOKENS; t++) {
      if (shown[s][t] === YARD || shown[s][t] === HOME) continue;
      const p = spot(s, t, shown[s][t], seats, turns);
      const k = `${p.c},${p.r}`;
      at.set(k, (at.get(k) ?? 0) + 1);
    }
    return at;
  }, [shown, seats, turns, seatList]);
  const slot = new Map<string, number>();

  const spectating = seat === "spectator";
  const left: AnySeat = spectating ? 0 : seat;
  // Two seats list the viewer first; four list everyone in turn order.
  const homeRows: AnySeat[] = four ? seatList : [left, left === 0 ? 1 : 0];
  const again = view.phase === "roll" && view.last && view.last.seat === view.turn && view.last.skipped === null;
  const words = lastWords(view.last, seat, names);
  const turnName = who(view.turn, seat, names);
  const turnColour = paintOf(seats, view.turn);

  const pawns = seatList.flatMap((s) => Array.from({ length: TOKENS }, (_, t) => ({ s, t })));
  return (
    <section className="mx-auto flex w-full max-w-[460px] flex-col gap-3 lg:max-w-none lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-5" aria-label="Ludo board">
      <div className="mx-auto w-full max-w-[560px] lg:max-w-[600px]">
        <div className="relative aspect-square w-full select-none" role="group" aria-label={`Ludo board. ${seatList.map((s) => `${names[s]} plays ${colourOf(seats, s)}`).join(", ")}.`}>
          <BoardArt seats={seats} turns={turns} />
          {pawns.map(({ s, t }) => {
            const progress = shown[s][t];
            // A player who is out has no pawns on the board; any that got home stay there.
            if (view.out.includes(s) && progress !== HOME) return null;
            const p = spot(s, t, progress, seats, turns);
            const key = `${p.c},${p.r}`;
            const shared = crowd.get(key) ?? 1;
            let dx = 0, scale = 1;
            if (progress === HOME) scale = 0.75;
            else if (progress !== YARD && shared > 1) {
              const i = slot.get(key) ?? 0;
              slot.set(key, i + 1);
              scale = shared === 2 ? 0.84 : shared === 3 ? 0.7 : 0.58;
              dx = (i - (shared - 1) / 2) * (shared === 2 ? 0.4 : 0.9 / (shared - 1)) * U;
            }
            const selectable = s === seat && legal.includes(t);
            const walking = moving?.seat === s && moving.token === t;
            const style: CSSProperties = {
              left: `${((PAD + p.c * U + dx) / BOARD) * 100}%`,
              top: `${((PAD + p.r * U) / BOARD) * 100}%`,
              width: `${((U * 1.3 * scale) / BOARD) * 100}%`,
              zIndex: walking ? 30 : selectable ? 20 : 10 + Math.round(p.r),
            };
            const label = `${s === seat ? "Your" : `${names[s]}’s`} ${colourOf(seats, s)} pawn ${t + 1}, ${
              progress === YARD ? "in the yard" : progress === HOME ? "home" : progress > 50 ? "on the home lane" : "on the board"}`;
            const inner = <div key={walking ? moving.n : "still"} className={`h-full w-full ${walking ? "ludo-hop" : ""} ${selectable ? "ludo-ready" : ""}`}><Pawn colour={colourOf(seats, s)} ring={selectable} /></div>;
            return selectable ? (
              <button key={`${s}${t}`} type="button" className="ludo-pawn absolute cursor-pointer rounded-full outline-offset-2" style={style}
                aria-label={`Move ${label}`} onClick={() => pick(t)}>{inner}</button>
            ) : (
              <div key={`${s}${t}`} className="ludo-pawn pointer-events-none absolute" style={style} role="img" aria-label={label}>{inner}</div>
            );
          })}
          {view.out.map((s) => {
            const c = turnPt(yardCentre(seats, s), turns);
            return (
              <span key={`out${s}`} className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-chip bg-sf-2/90 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-ink-2 shadow-float"
                style={{ left: `${((PAD + c.c * U) / BOARD) * 100}%`, top: `${((PAD + c.r * U) / BOARD) * 100}%` }}>Out</span>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <div className={`card flex items-center gap-4 !p-3 sm:!p-4 ${mine ? "shadow-[0_0_0_2px_rgb(var(--acc)),0_0_28px_rgb(var(--acc)/.22)]" : ""}`}>
          <button type="button" onClick={roll} disabled={!canRoll} aria-label={canRoll ? "Roll the die" : face ? `The die shows ${face}` : "The die"}
            className={`relative h-[72px] w-[72px] flex-none rounded-2xl outline-offset-2 ${canRoll ? "cursor-pointer ludo-ready" : "cursor-default"}`}>
            <DieFace face={face} className={`h-full w-full ${rolling ? "ludo-tumble" : ""}`} />
          </button>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className="eyebrow flex items-center gap-1.5">
              {four && view.phase !== "over" && <i className="block h-2.5 w-2.5 flex-none rounded-full" style={{ background: turnColour.mid }} aria-hidden />}
              {view.phase === "over" ? "Final roll" : mine ? "Your turn" : `${turnName === "You" ? "Your" : `${turnName}’s`} turn`}
            </span>
            {canRoll ? (
              <Button variant="act" onClick={roll} icon="controller" className="self-start">Roll the die <span className={`${KEY_HINT_CLASS} ml-1`}>Space</span></Button>
            ) : (
              <p className="text-small text-ink-2" aria-live="off">
                {picking ? "Tap a glowing pawn to move it" : pendingRoll ? "Rolling…" : words ?? "Waiting for the first roll"}
              </p>
            )}
            {again && !rolling && <span className="chip self-start !bg-accent/15 !text-accent">Rolls again</span>}
            {picking && <span className={`${KEY_HINT_CLASS}`}>or press {legal.map((t) => t + 1).join(" / ")}</span>}
          </div>
        </div>

        <div className="card flex flex-col gap-2 !p-3 text-small">
          <span className="eyebrow">Pawns home</span>
          {homeRows.map((s) => (
            <div key={s} className={`flex items-center justify-between gap-2 ${view.out.includes(s) ? "opacity-55" : ""}`}>
              <b className={`flex min-w-0 items-center gap-1.5 font-semibold ${four ? "" : s === left ? "text-you" : "text-opp"}`}>
                {four && <i className="block h-2.5 w-2.5 flex-none rounded-full" style={{ background: paintOf(seats, s).mid }} aria-hidden />}
                <span className="truncate">{s === seat ? "You" : names[s]}</span>
                {view.out.includes(s) && <span className="chip flex-none !px-1.5 !py-0 text-[10px]">Out</span>}
              </b>
              <span className="flex flex-none items-center gap-2" role="img" aria-label={`${homeCount(view, s)} of ${TOKENS} pawns home`}>
                {Array.from({ length: TOKENS }, (_, t) => (
                  <span key={t} className={`block h-6 w-6 ${view.tokens[s][t] === HOME ? "" : "opacity-40"}`}><Pawn colour={colourOf(seats, s)} /></span>
                ))}
              </span>
            </div>
          ))}
        </div>
        {words && !picking && !canRoll && <p className="sr-only" aria-live="polite">{words}</p>}
      </div>
    </section>
  );
}
