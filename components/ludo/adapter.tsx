"use client";

import { useMemo } from "react";
import type { GameAdapter, ReplayStepProps } from "@/components/match/adapter";
import { ludo, rules, rulesFor, TOKENS, TURN_MS, type LudoMove, type LudoState, type LudoView } from "@/engine/games/ludo";
import { replay } from "@/engine/replay";
import { GAME_ICONS } from "@/lib/gameCatalog";
import { LudoBoard } from "./LudoBoard";
import { botName } from "./seats";
import { paintOf } from "./sprites";
import { homeCount, ludoStatus } from "./status";

const LiveBoard: GameAdapter<LudoView, LudoMove, true>["Board"] = ({ view, seat, names, players, onMove, disabled, error }) => (
  <LudoBoard view={view} seat={seat} names={names} players={players} disabled={disabled} onMove={onMove} error={error} />
);

function ReplayStep({ log, step, seed, names, players }: ReplayStepProps<true>) {
  const result = useMemo(() => {
    try { return { state: replay(ludo, seed, log.slice(0, step), names.length).state as LudoState, error: null }; }
    catch (err) { return { state: null, error: (err as Error).message }; }
  }, [log, step, seed, names.length]);
  return <div data-testid="replay-step" className="flex flex-col gap-3">
    {result.state && <LudoBoard view={ludo.view(result.state, "spectator")} seat="spectator" names={names} players={players} disabled />}
    {result.error && <p role="alert" className="text-small text-mismatch">The log stops replaying here: {result.error}</p>}
  </div>;
}

export const ludoAdapter: GameAdapter<LudoView, LudoMove, true> = {
  id: "ludo", icon: GAME_ICONS.ludo, Board: LiveBoard, ReplayStep,
  status: ludoStatus,
  seatState: (view, seat) => `${homeCount(view, seat)} of ${TOKENS} home`,
  timer: (view) => ({ total: TURN_MS, owner: view.turn }),
  outSeats: (view) => view.out,
  seatColour: (seat, seats) => paintOf(seats, seat).mid,
  botName: (seat, seats) => botName(seats, seat),
  describeMove: (m) => (m.type === "roll" ? "rolls the die" : `moves pawn ${m.token + 1}`),
  rulesFor: (seats) => [...rulesFor(seats)],
  rules: { title: "Ludo", art: GAME_ICONS.ludo, lines: [...rules] },
  hasHiddenInfo: false,
};
