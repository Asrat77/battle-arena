"use client";

// /kit section for the match result card: win, loss vs bot, draw, forfeit and
// the spectator view, each from a sample outcome.

import { useState } from "react";
import { MultiResultCard, type PlacedSeat } from "@/components/match/MultiResultCard";
import { ResultCard, type ResultSeat } from "@/components/match/ResultCard";
import { multiResultSummary, resultSummary, type MultiResultInput, type ResultInput } from "@/components/match/result";
import { Segmented } from "@/components/ui/Segmented";
import type { CtcView } from "@/engine/games/crackTheCode";
import type { GebetaView } from "@/engine/games/gebeta";
import type { AnyViewer, Seat } from "@/engine/types";
import { ticTacToe } from "@/engine/games/ticTacToe";

const gebetaView: GebetaView = {
  pits: [
    [0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0],
  ],
  stores: [29, 19],
  turn: 0,
  moves: 31,
  last: null,
  over: true,
  you: 0,
};

const ctcView = (round: number, exact: number): CtcView => ({
  phase: "over",
  round,
  mySecret: "4719",
  submitted: [true, true],
  myPending: null,
  history: [{ round, guesses: [{ code: "3826", exact, present: 0 }, { code: "4719", exact: 4, present: 0 }] }],
  secrets: ["4719", "3825"],
});

const SAMPLES: Record<string, { input: ResultInput; ledger: number | null }> = {
  tic: {
    input: {
      gameId: "tic-tac-toe", gameName: "Tic-Tac-Toe", outcome: { winner: 0, draw: false, reason: "most boards won" },
      reveal: {}, view: { ...ticTacToe.setup({ seed: "kit", seats: 2 }), phase: "finished", round: 2, scores: [2, 0], history: [{}, {}] },
      seat: 0, names: ["Abebe", "Hana"], bots: [false, false],
    }, ledger: 91,
  },
  win: {
    input: {
      gameId: "gebeta",
      gameName: "Gebeta",
      outcome: { winner: 0, draw: false, reason: "most seeds 29-19" },
      reveal: {},
      view: gebetaView,
      seat: 0,
      names: ["Abebe", "Hana"],
      bots: [false, false],
    },
    ledger: null,
  },
  loss: {
    input: {
      gameId: "crack-the-code",
      gameName: "Crack the Code",
      outcome: { winner: 1, draw: false, reason: "cracked the code" },
      reveal: { secrets: ["4719", "3825"] },
      view: ctcView(9, 3),
      seat: 0,
      names: ["Abebe", "ArenaBot"],
      bots: [false, true],
    },
    ledger: 61,
  },
  draw: {
    input: {
      gameId: "crack-the-code",
      gameName: "Crack the Code",
      outcome: { winner: null, draw: true, reason: "both cracked the code" },
      reveal: { secrets: ["6142", "9357"] },
      view: ctcView(6, 4),
      seat: 0,
      names: ["Abebe", "Selam"],
      bots: [false, false],
    },
    ledger: 57,
  },
  forfeit: {
    input: {
      gameId: "gebeta",
      gameName: "Gebeta",
      outcome: { winner: 1, draw: false, reason: "forfeit" },
      reveal: {},
      view: { ...gebetaView, stores: [8, 12], moves: 9 },
      seat: 0,
      names: ["Abebe", "Hana"],
      bots: [false, false],
    },
    ledger: 80,
  },
  watch: {
    input: {
      gameId: "gebeta",
      gameName: "Gebeta",
      outcome: { winner: 1, draw: false, reason: "most seeds 27-21" },
      reveal: {},
      view: { ...gebetaView, stores: [21, 27], you: null },
      seat: "spectator",
      names: ["Hana", "Selam"],
      bots: [false, false],
    },
    ledger: 90,
  },
};

const IDS = ["abebe", "hana"] as const;

// Four-player Ludo: the winner is seat 2, the viewer sits at seat 0 unless the sample says otherwise.
const FOUR_NAMES = ["Abebe", "Green bot", "Hana", "Yellow bot"];
const FOUR_COLOURS = ["#2f6fdb", "#2f9e5b", "#d6402c", "#e0a81c"];
const FOUR_HOME = [3, 1, 4, 2];
const FOUR_OUTCOME = { winner: 2 as const, draw: false, reason: "all four pawns home", placings: [2, 0, 3, 1] as (0 | 1 | 2 | 3)[] };
const MULTI: Record<string, { input: MultiResultInput; viewer: AnyViewer; ledger: number | null }> = {
  p1: { input: { gameName: "Ludo", outcome: FOUR_OUTCOME, seat: 2, names: FOUR_NAMES }, viewer: 2, ledger: 120 },
  p2: { input: { gameName: "Ludo", outcome: FOUR_OUTCOME, seat: 0, names: FOUR_NAMES }, viewer: 0, ledger: 120 },
  left: { input: { gameName: "Ludo", outcome: FOUR_OUTCOME, seat: 1, names: FOUR_NAMES, out: [1] }, viewer: 1, ledger: null },
  gone: { input: { gameName: "Ludo", outcome: { winner: null, draw: true, reason: "abandoned" }, seat: 0, names: FOUR_NAMES }, viewer: 0, ledger: 121 },
  spec4: { input: { gameName: "Ludo", outcome: FOUR_OUTCOME, seat: "spectator", names: FOUR_NAMES }, viewer: "spectator", ledger: 120 },
};


export function ResultStates() {
  const [pick, setPick] = useState("win");
  if (pick in MULTI) {
    const { input, viewer, ledger } = MULTI[pick];
    const seats: PlacedSeat[] = FOUR_NAMES.map((name, s) => ({
      id: s % 2 ? "bot" : `${["abebe", "x", "hana"][s]}-${name}`,
      name,
      bot: s % 2 === 1,
      label: s === viewer ? "You" : name,
      colour: FOUR_COLOURS[s],
      home: FOUR_HOME[s],
      out: (input.out ?? []).includes(s),
    }));
    return (
      <div className="flex flex-col gap-4">
        <ResultPicker pick={pick} setPick={setPick} />
        <div className="relative mx-auto w-full max-w-[390px] overflow-hidden rounded-sheet bg-bg px-3.5">
          <MultiResultCard key={pick} matchId="m-kit4" gameId="ludo" result={multiResultSummary(input)} seats={seats} viewer={viewer} ledgerIndex={ledger} />
        </div>
      </div>
    );
  }
  const { input, ledger } = SAMPLES[pick];
  const left: Seat = input.seat === "spectator" ? 0 : input.seat;
  const right: Seat = left === 0 ? 1 : 0;
  const seats = ([0, 1] as const).map((s) => ({
    id: input.bots[s] ? "bot" : `${IDS[s]}-${input.names[s]}`,
    name: input.names[s],
    bot: input.bots[s],
    label: s === input.seat ? "You" : input.names[s],
  })) as [ResultSeat, ResultSeat];

  return (
    <div className="flex flex-col gap-4">
      <ResultPicker pick={pick} setPick={setPick} />
      <div className="relative mx-auto w-full max-w-[390px] overflow-hidden rounded-sheet bg-bg px-3.5">
        <ResultCard key={pick} matchId="m-kit" result={resultSummary(input)} left={left} right={right} seats={seats} ledgerIndex={ledger} />
      </div>
    </div>
  );
}

function ResultPicker({ pick, setPick }: { pick: string; setPick: (v: string) => void }) {
  return (
    <Segmented
      label="Result"
      value={pick}
      onChange={setPick}
      options={[
        { value: "win", label: "Win" },
        { value: "loss", label: "Loss" },
        { value: "draw", label: "Draw" },
        { value: "forfeit", label: "Forfeit" },
        { value: "watch", label: "Watching" },
        { value: "tic", label: "Tic-Tac-Toe" },
        { value: "p1", label: "4P · 1st" },
        { value: "p2", label: "4P · 2nd" },
        { value: "left", label: "4P · Left" },
        { value: "gone", label: "4P · Abandoned" },
        { value: "spec4", label: "4P · Watching" },
      ]}
    />
  );
}
