// How a game plugs into MatchFrame. Each game exports one adapter; the match
// page picks `adapters[view.game]` and renders it inside the frame.

import type { FC } from "react";
import type { AnySeat, AnyViewer, LogEntry, Seat, Viewer } from "@/engine/types";
import type { Icon3DName } from "@/components/ui/Icon3D";

import type { GameId } from "@/lib/gameCatalog";
export type { GameId } from "@/lib/gameCatalog";

export interface TurnClock {
  /** Epoch ms when the current turn times out. Left out when the view does
   *  not carry it; the frame then uses the server's match deadline. */
  deadline?: number;
  /** Full length of the turn in ms, for the progress bar. */
  total: number;
  /** Whose clock is running. */
  owner: AnySeat | "both";
}

/** A game with more than two seats sets `Wide`: its board gets any number of names, players and seats. */
export type SeatNames<Wide extends boolean = false> = Wide extends true ? readonly string[] : [string, string];
export type SeatPlayers<Wide extends boolean = false> = Wide extends true ? readonly AdapterPlayer[] : [AdapterPlayer, AdapterPlayer];
export type SeatOf<Wide extends boolean = false> = Wide extends true ? AnySeat : Seat;
export type ViewerOf<Wide extends boolean = false> = Wide extends true ? AnyViewer : Viewer;

export interface AdapterPlayer {
  id: string;
  name: string;
  bot?: boolean;
}

/** The commit block for a match's hidden data, once it is sealed. */
export interface MatchCommit {
  commitments: Record<string, string>;
  ledgerIndex: number;
}

/** A move the server refused. `n` counts refusals, so a repeat is a new value. */
export interface MoveError {
  reason: string;
  n: number;
}

/** What a replay renderer gets: the whole log, how many entries are applied
 *  so far, and the seed to replay them with the game's own rules. */
export interface ReplayStepProps<Wide extends boolean = false> {
  log: LogEntry[];
  step: number;
  seed: string;
  names: SeatNames<Wide>;
  /** Ids and bot flags by seat, for avatars. */
  players?: SeatPlayers<Wide>;
}

export interface GameAdapter<View, Move, Wide extends boolean = false> {
  id: GameId;
  icon: Icon3DName;
  /** `names` are the players' display names by seat; `players` adds ids and bot flags.
   *  `commit` arrives live when the commit block is sealed; `error` is the last refused move. */
  Board: FC<{
    view: View;
    seat: ViewerOf<Wide>;
    onMove(m: Move): void;
    disabled: boolean;
    names: SeatNames<Wide>;
    players?: SeatPlayers<Wide>;
    commit?: MatchCommit | null;
    error?: MoveError | null;
    /** Server deadline, also used for between-board countdowns. */
    deadline?: number | null;
  }>;
  /** One plain sentence for the aria-live status line, e.g. "Your turn". */
  status(view: View, seat: ViewerOf<Wide>, names: SeatNames<Wide>): string;
  /** Optional short seat label under a player's name, e.g. "Locked". */
  seatState?(view: View, seat: SeatOf<Wide>): string;
  timer(view: View): TurnClock;
  ReplayStep: FC<ReplayStepProps<Wide>>;
  /** One line for a player's move in the replay timeline, e.g. "guesses 1234". */
  describeMove?(move: Move): string;
  /** Name for a bot at a seat when several can share a board, e.g. "Green bot". Left out: "Bot". */
  /** Seats whose player has left the match, read from a view. Only for games with more than two seats. */
  outSeats?(view: View): SeatOf<Wide>[];
  /** A CSS colour for a seat, for the chip strip of multi-seat matches. */
  seatColour?(seat: SeatOf<Wide>, seats: number): string;
  botName?(seat: SeatOf<Wide>, seats: number): string;
  /** Rules text for a seat count, when it differs from `rules.lines`. */
  rulesFor?(seats: number): string[];
  rules: { title: string; lines: string[]; art: Icon3DName };
  /** False for Gebeta, so there is no commit notice. */
  hasHiddenInfo: boolean;
  /** True when the Board shows refused moves itself, so the page does not. */
  showsErrors?: boolean;
}
