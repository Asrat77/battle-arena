"use client";

import { useMemo } from "react";
import type { GameAdapter, ReplayStepProps } from "@/components/match/adapter";
import { ludo, rules, TOKENS, TURN_MS, type LudoMove, type LudoState, type LudoView } from "@/engine/games/ludo";
import { replay } from "@/engine/replay";
import type { Seat } from "@/engine/types";
import { GAME_ICONS } from "@/lib/gameCatalog";
import { LudoBoard } from "./LudoBoard";
import { homeCount, ludoStatus } from "./status";

const LiveBoard: GameAdapter<LudoView, LudoMove>["Board"] = ({ view, seat, names, players, onMove, disabled, error }) => (
  <LudoBoard view={view} seat={seat} names={names} players={players} disabled={disabled} onMove={onMove} error={error} />
);

function ReplayStep({ log, step, seed, names, players }: ReplayStepProps) {
  const result = useMemo(() => {
    try { return { state: replay(ludo, seed, log.slice(0, step)).state as LudoState, error: null }; }
    catch (err) { return { state: null, error: (err as Error).message }; }
  }, [log, step, seed]);
  return <div data-testid="replay-step" className="flex flex-col gap-3">
    {result.state && <LudoBoard view={ludo.view(result.state, "spectator")} seat="spectator" names={names} players={players} disabled />}
    {result.error && <p role="alert" className="text-small text-mismatch">The log stops replaying here: {result.error}</p>}
  </div>;
}

export const ludoAdapter: GameAdapter<LudoView, LudoMove> = {
  id: "ludo", icon: GAME_ICONS.ludo, Board: LiveBoard, ReplayStep,
  status: ludoStatus,
  seatState: (view, seat) => `${homeCount(view, seat)} of ${TOKENS} home`,
  timer: (view) => ({ total: TURN_MS, owner: view.turn as Seat }),
  describeMove: (m) => (m.type === "roll" ? "rolls the die" : `moves pawn ${m.token + 1}`),
  rules: { title: "Ludo", art: GAME_ICONS.ludo, lines: rules },
  hasHiddenInfo: false,
};
