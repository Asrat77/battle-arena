// The search moment: your avatar inside saffron ripples, the elapsed time and
// how many people are queued for this game.

import { Avatar3D } from "@/components/ui/Avatar3D";
import { EmptySeat, JoinedSeat, SeatAvatar } from "@/components/ludo/SeatAvatar";
import { colourAt } from "@/components/ludo/seats";

export function formatElapsed(s: number): string {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const RIPPLE_DELAYS = ["0s", ".8s", "1.6s"];

export function Searching({
  profileId,
  gameName,
  elapsed,
  queued,
  seats = 2,
  waiting = 1,
}: {
  /** 4 for a 4-player queue: the screen shows who is here so far ("2 of 4 players"). */
  seats?: number;
  /** Players waiting in that queue, you included. */
  waiting?: number;
  profileId: string;
  gameName: string;
  elapsed: number;
  /** Players in this game's queue, you included; null until loaded. */
  queued: number | null;
}) {
  return (
    <div className="flex flex-col items-center gap-6 text-center">
      <span className="eyebrow">Quick match · {gameName}{seats > 2 ? ` · ${seats} players` : ""}</span>
      <div className="relative flex h-[220px] w-[220px] items-center justify-center" aria-hidden>
        {RIPPLE_DELAYS.map((d) => (
          <i
            key={d}
            className="absolute inset-0 animate-ripple rounded-full border border-accent/50 opacity-0 [animation-duration:2.4s]"
            style={{ animationDelay: d }}
          />
        ))}
        <Avatar3D id={profileId} size="xl" />
      </div>
      <div className="flex flex-col items-center gap-1.5">
        <h1 className="text-h2">{seats > 2 ? "Looking for players" : "Looking for an opponent"}</h1>
        {seats > 2 && (
          <>
            <ul className="mt-1 flex items-center gap-3" aria-label={`${Math.min(waiting, seats)} of ${seats} players`}>
              {Array.from({ length: seats }, (_, i) => {
                const colour = colourAt(seats, i);
                return (
                  <li key={i} className="flex">
                    {i === 0 ? (
                      <SeatAvatar colour={colour} id={profileId} />
                    ) : i < waiting ? (
                      <JoinedSeat colour={colour} />
                    ) : (
                      <EmptySeat colour={colour} />
                    )}
                  </li>
                );
              })}
            </ul>
            <span className="mono text-small font-semibold">{Math.min(waiting, seats)} of {seats} players</span>
          </>
        )}
        <span className="mono text-[44px] font-semibold leading-none tracking-[-.04em]" role="timer" aria-label={`${elapsed} seconds`}>
          {formatElapsed(elapsed)}
        </span>
        {seats === 2 && queued !== null && (
          <span className="text-small text-ink-2">
            {queued <= 1 ? "Only you in the queue so far" : `${queued} players in the queue`}
          </span>
        )}
      </div>
    </div>
  );
}
