// 2 or 4 players for games that offer both (Ludo, once the server opens 4). The pick is
// remembered on this device; it only ever applies when the server lists 4 for the game.

import { useCallback, useEffect, useState } from "react";
import type { GameSummary } from "./api";

const KEY = "ba.seats.";

/** Whether the server currently offers more than two players for this game. */
export const offersFour = (g: Pick<GameSummary, "seats"> | undefined | null): boolean => Boolean(g?.seats?.includes(4));

/** `?seats=` from a link: 4 or 2, anything else means 2. */
export const seatsFromParam = (raw: string | null | undefined): 2 | 4 => (raw === "4" ? 4 : 2);

export function useSeatChoice(gameId: string): [2 | 4, (n: 2 | 4) => void] {
  const [seats, setSeats] = useState<2 | 4>(2);
  useEffect(() => {
    try {
      setSeats(seatsFromParam(localStorage.getItem(KEY + gameId)));
    } catch {
      /* storage blocked: stay on 2 */
    }
  }, [gameId]);
  const choose = useCallback(
    (n: 2 | 4) => {
      setSeats(n);
      try {
        localStorage.setItem(KEY + gameId, String(n));
      } catch {
        /* the pick just won't be remembered */
      }
    },
    [gameId],
  );
  return [seats, choose];
}
