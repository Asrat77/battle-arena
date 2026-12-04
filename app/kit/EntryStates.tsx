"use client";

// 4-player Ludo entry states for the kit: the queue (2 of 4, bot offer), the
// matched grid, and a room with open seats, Start now and the 3-2-1.

import { useState } from "react";
import { BotOffer } from "@/components/queue/BotOffer";
import { Searching } from "@/components/queue/Searching";
import { VersusGrid } from "@/components/queue/Versus";
import { FourSeats, GatherFour } from "@/components/room/RoomFour";
import type { RoomState } from "@/lib/api";

const room = (names: [string, boolean][], extra: Partial<RoomState> = {}): RoomState => ({
  code: "K7MQX",
  link: "/r/K7MQX",
  gameId: "ludo",
  gameName: "Ludo",
  host: "kit-0",
  seats: 4,
  members: names.map(([name, ready], i) => ({ profileId: `kit-${i}`, name, ready, online: true })),
  state: "ready-check",
  matchId: null,
  countdownMs: null,
  canStart: names.length > 1 && names.every(([, r]) => r),
  ...extra,
});

export function EntryStates() {
  const [docked, setDocked] = useState(false);
  const noop = () => {};
  return (
    <div className="flex flex-col gap-8">
      <div className="grid gap-8 md:grid-cols-2">
        <Searching profileId="kit-0" gameName="Ludo" elapsed={7} queued={null} seats={4} waiting={2} />
        <div className="mx-auto w-full max-w-[440px]">
          <BotOffer bots={2} docked={docked} busy={false} onAccept={noop} onDock={() => setDocked((d) => !d)} />
        </div>
      </div>
      <div className="relative flex h-[420px] overflow-hidden rounded-sheet">
        <VersusGrid
          gameName="Ludo"
          me="kit-0"
          sides={[
            { seat: 0, id: "kit-0", name: "Abebe" },
            { seat: 1, id: "kit-1", name: "Hana" },
            { seat: 2, id: "bot", name: "Red bot", bot: true },
            { seat: 3, id: "bot", name: "Yellow bot", bot: true },
          ]}
        />
      </div>
      <div className="grid gap-8 md:grid-cols-2">
        <div className="flex flex-col gap-2.5">
          <FourSeats room={room([["Abebe", true], ["Hana", true]])} me="kit-0" busy={false} onReady={noop} onStart={noop} onInvite={noop} />
        </div>
        <div className="relative flex h-[420px] overflow-hidden rounded-sheet">
          <GatherFour room={room([["Abebe", true], ["Hana", true], ["Sol", true]], { state: "countdown", countdownMs: 3000 })} me="kit-0" starting={false} busy={false} onStop={noop} />
        </div>
      </div>
    </div>
  );
}
