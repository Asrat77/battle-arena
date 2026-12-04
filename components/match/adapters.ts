// The game adapters MatchFrame knows about, keyed by game id. A game without
// an entry here falls back to the page's plain rendering.

import { ctcAdapter } from "@/components/ctc/adapter";
import { GebetaAdapter } from "@/components/gebeta/adapter";
import { ticTacToeAdapter } from "@/components/tictactoe/adapter";
import { dotsAdapter } from "@/components/dots/adapter";
import { bingoAdapter } from "@/components/bingo/adapter";
import { battleshipAdapter } from "@/components/battleship/adapter";
import { ludoAdapter } from "@/components/ludo/adapter";
import type { GameAdapter, GameId } from "./adapter";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const adapters: Partial<Record<GameId, GameAdapter<any, any, any>>> = {
  "crack-the-code": ctcAdapter,
  gebeta: GebetaAdapter,
  "tic-tac-toe": ticTacToeAdapter,
  "dots-and-boxes": dotsAdapter,
  bingo: bingoAdapter,
  battleship: battleshipAdapter,
  ludo: ludoAdapter,
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function adapterFor(gameId: string): GameAdapter<any, any, any> | undefined {
  return adapters[gameId as GameId];
}
