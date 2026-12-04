"use client";

// The seats of a match with more than two players: one compact chip each, in turn order, with the
// colour dot, the seat on turn lit and carrying the turn bar, and the offline / "Out" states.
// Two-seat matches keep PlayerSeat; this takes its place in the header only when MatchFrame gets `others`.

import { PlayerLink } from "@/components/profile/PlayerSheet";
import { Avatar3D } from "@/components/ui/Avatar3D";
import { TurnBar } from "./TurnTimer";
import type { FrameSeat } from "./MatchFrame";

export function SeatStrip({ seats, deadline, total }: { seats: FrameSeat[]; deadline: number | null; total: number }) {
  return (
    <ul className="grid grid-cols-4 gap-1.5 lg:grid-cols-2 lg:gap-2" aria-label="Players">
      {seats.map((s) => {
        const state = s.out ? "Out" : s.offline ? "Offline" : s.state;
        const lit = Boolean(s.turn) && !s.out;
        return (
          <li
            key={s.id + s.name + (s.colour ?? "")}
            aria-current={lit ? "true" : undefined}
            className={`relative flex min-w-0 flex-col items-center gap-1 overflow-hidden rounded-[14px] px-1 pb-2 pt-2 lg:flex-row lg:gap-2 lg:px-2 lg:pb-2.5 lg:text-left ${
              lit ? "bg-sf-2" : "bg-sf"
            } ${s.out || s.offline ? "opacity-55" : ""}`}
            style={lit && s.colour ? { boxShadow: `inset 0 0 0 2px ${s.colour}` } : undefined}
          >
            <PlayerLink id={s.id} bot={s.bot} className="flex-none" label={`Open ${s.name}`}>
              <span className="block rounded-[13px] p-[2px]" style={{ boxShadow: s.colour ? `0 0 0 2px ${s.colour}` : undefined }}>
                <Avatar3D id={s.id} bot={s.bot} size="sm" />
              </span>
            </PlayerLink>
            <span className="flex min-w-0 max-w-full flex-col items-center lg:items-start">
              <b className="flex max-w-full items-center gap-1 text-[12.5px] font-semibold leading-tight">
                {s.colour && <i className="block h-2 w-2 flex-none rounded-full" style={{ background: s.colour }} aria-hidden />}
                <span className="truncate">{s.you ? "You" : s.name}</span>
              </b>
              {state && (
                <span className={`max-w-full truncate text-[11px] font-semibold leading-tight ${s.out ? "text-mismatch" : "text-ink-3"}`}>{state}</span>
              )}
            </span>
            {lit && (
              <span className="absolute inset-x-0 bottom-0">
                <TurnBar deadline={deadline} total={total} />
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
