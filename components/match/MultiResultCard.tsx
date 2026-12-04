"use client";

// The result card for a match with more than two seats: the same header as ResultCard, then the
// finishing order (place, avatar, name, colour dot, pawns home) in place of the two-sided score.

import { PlayerLink } from "@/components/profile/PlayerSheet";
import { Avatar3D } from "@/components/ui/Avatar3D";
import { ButtonLink } from "@/components/ui/Button";
import { RecordChip } from "@/components/ui/Chip";
import { Icon3D } from "@/components/ui/Icon3D";
import type { AnySeat } from "@/engine/types";
import { MultiEndActions } from "./EndActions";
import { useRewardToasts, useRoomCode, type ResultSeat } from "./ResultCard";
import { ordinal, type ResultSummary } from "./result";

export interface PlacedSeat extends ResultSeat {
  /** Seat colour as a CSS value. */
  colour?: string;
  /** Pawns home at the end. */
  home?: number;
  out?: boolean;
}

export function MultiResultCard({
  matchId,
  gameId,
  result,
  seats,
  viewer,
  ledgerIndex,
}: {
  matchId: string;
  gameId: string;
  result: ResultSummary;
  /** Every seat, by seat number. */
  seats: PlacedSeat[];
  viewer: AnySeat | "spectator";
  ledgerIndex: number | null;
}) {
  const spectating = viewer === "spectator";
  const won = result.kind === "win";
  useRewardToasts(matchId);
  const room = useRoomCode(matchId, !spectating);
  const order = result.placings ?? [];
  return (
    <section aria-labelledby="result-title" className="relative mx-auto flex w-full max-w-[520px] flex-col gap-2.5 pb-2 lg:max-w-[640px] lg:gap-4" data-testid="match-end">
      <div className="dither h-[260px] lg:h-[300px]" aria-hidden />
      <header className="relative flex flex-col items-center gap-2 px-5 pb-2 pt-4 text-center">
        <Icon3D name={result.icon} size={104} className="animate-pop drop-shadow-[0_16px_24px_rgba(0,0,0,.45)]" />
        <span className={`eyebrow ${won ? "!text-accent" : ""}`}>{result.eyebrow}</span>
        <h2 id="result-title" className="text-[34px] font-semibold leading-[1.02] tracking-[-.045em] md:text-h1">
          {result.headline}
        </h2>
        <span className="text-ink-2">{result.detail}</span>
      </header>

      {order.length > 0 && (
        <ol className="relative flex flex-col gap-1.5" aria-label="Final places" data-testid="placings">
          {order.map((s, i) => {
            const p = seats[s];
            if (!p) return null;
            return (
              <li key={s} className={`flex items-center gap-3 rounded-card px-3.5 py-2.5 ${s === viewer ? "bg-sf-2" : "bg-sf"}`}>
                <span className="mono w-9 flex-none text-[15px] font-semibold text-ink-3">{ordinal(i + 1)}</span>
                <PlayerLink id={p.id} bot={p.bot} className="flex min-w-0 flex-1 items-center gap-2.5" label={`Open ${p.name}`}>
                  <span className="block flex-none rounded-[13px] p-[2px]" style={{ boxShadow: p.colour ? `0 0 0 2px ${p.colour}` : undefined }}>
                    <Avatar3D id={p.id} bot={p.bot} size="sm" />
                  </span>
                  {p.colour && <i className="block h-2.5 w-2.5 flex-none rounded-full" style={{ background: p.colour }} aria-hidden />}
                  <b className="min-w-0 truncate font-semibold">{p.label}</b>
                </PlayerLink>
                <span className="flex-none text-small text-ink-2">{p.out ? "Left" : `${p.home ?? 0} home`}</span>
              </li>
            );
          })}
        </ol>
      )}

      <div className="card relative flex items-center gap-3 px-3.5 py-3">
        <Icon3D name="blockchain" size={36} />
        <span className="flex min-w-0 flex-1 flex-col">
          <b className="text-small font-semibold">Ledger record</b>
          <span className="text-small text-ink-2 max-sm:hidden">Gameplay never waits for this</span>
        </span>
        <span aria-live="polite" className="flex-none" data-testid="record-chip">
          <RecordChip state={ledgerIndex === null ? "pending" : "recorded"} block={ledgerIndex} long />
        </span>
      </div>

      <ButtonLink href={`/replay/${matchId}`} variant="act" icon="verified" block className="relative">
        Replay &amp; verify
      </ButtonLink>
      <MultiEndActions gameId={gameId} seats={seats.length} room={room} spectating={spectating} />
    </section>
  );
}
