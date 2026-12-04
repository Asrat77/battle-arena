"use client";

// The 4-seat part of a private room (Ludo, behind LUDO_4P): four seat slots in
// seat colours with members, ready state and "Invite a friend" in the empty
// ones, the host's "Start now" when 2 or 3 are ready, and the 3-2-1 / starting
// screens. RoomScreen keeps everything shared (header, code, chat, leave).

import { PlayerLink } from "@/components/profile/PlayerSheet";
import { useEffect, useState } from "react";
import { EmptySeat, SeatAvatar } from "@/components/ludo/SeatAvatar";
import { colourAt } from "@/components/ludo/seats";
import { PAINT } from "@/components/ludo/sprites";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Icon3D } from "@/components/ui/Icon3D";
import type { RoomState } from "@/lib/api";

type Member = RoomState["members"][number];

export function FourSeats({
  room,
  me,
  busy,
  onReady,
  onStart,
  onInvite,
}: {
  room: RoomState;
  me: string;
  busy: boolean;
  onReady: (ready: boolean) => void;
  onStart: () => void;
  onInvite: () => void;
}) {
  const seats = room.seats ?? 4;
  const you = room.members.find((m) => m.profileId === me);
  const isHost = room.host === me;
  const empty = seats - room.members.length;
  const allReady = room.members.length > 0 && room.members.every((m) => m.ready);
  const alone = room.members.length < 2;
  return (
    <>
      <ul className="flex flex-col gap-2.5" aria-label="Seats">
        {Array.from({ length: seats }, (_, i) => {
          const m = room.members[i];
          const colour = colourAt(seats, i);
          if (!m) return <OpenSeat key={i} colour={colour} onInvite={onInvite} />;
          const mine = m.profileId === me;
          return (
            <li
              key={m.profileId}
              className={`flex items-center gap-3 rounded-card p-3.5 transition-colors ${
                m.ready ? "bg-recorded-soft" : "bg-sf [.light_&]:shadow-[0_0_0_1px_rgb(var(--ln))]"
              }`}
            >
              <PlayerLink id={mine ? null : m.profileId} label={`Open ${m.name ?? "player"}`} className="flex-none">
                <SeatAvatar colour={colour} id={m.profileId} className={m.online ? "" : "opacity-60"} />
              </PlayerLink>
              <div className="min-w-0 flex-1">
                <PlayerLink id={mine ? null : m.profileId} className="block max-w-full truncate">
                  <b className="font-semibold">{m.name ?? "Player"}</b>
                </PlayerLink>
                <div className="text-small text-ink-2">{note(m, me, room.host)}</div>
              </div>
              {mine && !alone ? (
                <Button
                  size="sm"
                  variant={m.ready ? "sec" : "act"}
                  icon={m.ready ? "check" : undefined}
                  loading={busy}
                  aria-pressed={m.ready}
                  onClick={() => onReady(!m.ready)}
                >
                  {m.ready ? "Ready" : "I’m ready"}
                </Button>
              ) : (
                <Chip tone={m.ready ? "rec" : "neutral"}>{m.ready ? "Ready" : "Not ready"}</Chip>
              )}
            </li>
          );
        })}
      </ul>

      {isHost && room.canStart && (
        <div className="flex flex-col gap-1.5 rounded-card bg-sf p-3.5 [.light_&]:shadow-[0_0_0_1px_rgb(var(--ln))]">
          <Button variant="act" block icon="lightning" onClick={onStart}>
            Start now
          </Button>
          <span className="text-center text-small text-ink-2">
            Empty seats get bots{empty > 0 ? ` (${empty})` : ""}.
          </span>
        </div>
      )}

      {you && (
        <p
          aria-live="polite"
          className={`flex items-center gap-2.5 rounded-2xl px-3.5 py-3 text-small font-semibold ${
            allReady ? "bg-pending-soft text-pending" : "bg-sf-2 text-ink-2"
          }`}
        >
          <Icon3D name="hourglass" size={22} />
          {status(room, isHost, alone, allReady, empty)}
        </p>
      )}
    </>
  );
}

function note(m: Member, me: string, host: string) {
  if (m.profileId === me) return m.profileId === host ? "Host · you" : "You";
  return `${m.profileId === host ? "Host · " : ""}${m.online ? "Online" : "Offline"}`;
}

function status(room: RoomState, isHost: boolean, alone: boolean, allReady: boolean, empty: number) {
  if (alone) return "Waiting for at least one more player";
  if (empty === 0) return allReady ? "Everyone is ready" : "The match starts once all four are ready";
  if (!allReady) return "Everyone needs to tap I’m ready";
  return isHost ? "Start now, or wait for more players" : `Waiting for the host. ${empty} ${empty === 1 ? "seat is" : "seats are"} open.`;
}

function OpenSeat({ colour, onInvite }: { colour: ReturnType<typeof colourAt>; onInvite: () => void }) {
  return (
    <li className="flex items-center gap-3 rounded-card border-2 border-dashed p-3.5" style={{ borderColor: `${PAINT[colour].mid}99` }}>
      <EmptySeat colour={colour} />
      <div className="min-w-0 flex-1">
        <b className="font-semibold">Open seat</b>
        <div className="text-small text-ink-2">Anyone with the link can sit here</div>
      </div>
      <Button size="sm" icon="handshake" onClick={onInvite}>
        Invite a friend
      </Button>
    </li>
  );
}

/** The 3-2-1 (or, once the match exists, a plain "Starting") for a 4-seat room. */
export function GatherFour({
  room,
  me,
  starting,
  busy,
  onStop,
}: {
  room: RoomState;
  me: string;
  starting: boolean;
  busy: boolean;
  onStop: () => void;
}) {
  const seats = room.seats ?? 4;
  const secs = useSecondsLeft(room.countdownMs);
  const bots = seats - room.members.length;
  return (
    <div className="relative flex flex-1 flex-col items-center justify-center gap-[18px] p-6 text-center">
      <div className="dither" />
      <span className="eyebrow relative">Private room · {room.gameName} · {seats} players</span>
      <ul className="relative grid grid-cols-2 gap-x-6 gap-y-3" aria-label="Players">
        {Array.from({ length: seats }, (_, i) => {
          const m = room.members[i];
          const colour = colourAt(seats, i);
          return (
            <li key={i} className="flex w-[110px] flex-col items-center gap-1.5">
              {m ? <SeatAvatar colour={colour} id={m.profileId} size="lg" /> : <SeatAvatar colour={colour} id="bot" bot size="lg" />}
              <b className="max-w-full truncate font-semibold">{m ? (m.profileId === me ? "You" : (m.name ?? "Player")) : "Bot"}</b>
            </li>
          );
        })}
      </ul>
      {starting ? (
        <span className="relative text-h2" role="status">Starting…</span>
      ) : (
        <>
          <span
            key={secs}
            role="timer"
            aria-live="assertive"
            aria-label={`Starting in ${secs}`}
            className="mono relative animate-callout text-[110px] font-semibold leading-none tracking-[-.06em] text-accent [text-shadow:0_20px_50px_rgb(243_181_66/.35)] motion-reduce:animate-none"
          >
            {secs}
          </span>
          <span className="relative text-small text-ink-2">
            {bots > 0 ? `${bots} ${bots === 1 ? "bot takes" : "bots take"} the empty ${bots === 1 ? "seat" : "seats"}. ` : ""}Anyone can still un-ready to stop it.
          </span>
          <Button variant="sec" className="relative" loading={busy} onClick={onStop}>
            Not ready
          </Button>
        </>
      )}
    </div>
  );
}

function useSecondsLeft(ms: number | null): number {
  const [left, setLeft] = useState(ms ?? 0);
  useEffect(() => {
    if (ms == null) return;
    const end = Date.now() + ms;
    setLeft(ms);
    const t = setInterval(() => setLeft(Math.max(0, end - Date.now())), 100);
    return () => clearInterval(t);
  }, [ms]);
  return Math.max(1, Math.ceil(left / 1000));
}
