"use client";

import { use, useEffect, useState } from "react";
import type { AdapterPlayer, MatchCommit } from "@/components/match/adapter";
import { adapterFor } from "@/components/match/adapters";
import { MatchFrame, type FrameSeat, type StatusTone } from "@/components/match/MatchFrame";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ResultCard, type ResultSeat } from "@/components/match/ResultCard";
import { MultiResultCard } from "@/components/match/MultiResultCard";
import { multiResultSummary, ordinal, resultSummary } from "@/components/match/result";
import { HOME } from "@/engine/games/ludo";
import { getGame } from "@/engine/registry";
import { twoSeatOutcome, type AnySeat, type AnyViewer, type Seat, type Viewer } from "@/engine/types";
import { useSession } from "@/lib/session";
import { useMatch, type MatchEnd, type MatchStart, type MatchViewMsg } from "@/lib/useMatch";
import { usePlayerNames } from "@/lib/usePlayerNames";

import { GAME_ICONS } from "@/lib/gameCatalog";

export default function MatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { profile, ready } = useSession();
  const { start, view, end, commit, ledger, error, missing, away, move, leave } = useMatch<unknown>(id);
  const names = usePlayerNames(start?.players);
  const fallbackTotal = useTurnLength(view?.deadline ?? null);

  if (ready && !profile)
    return (
      <EmptyState icon="idcard" title="Pick a name first" action={<ButtonLink href="/" variant="act">Sign up</ButtonLink>}>
        You need a profile to play or watch.
      </EmptyState>
    );
  if (missing)
    return (
      <EmptyState
        icon="magnifier"
        title="This match isn’t live"
        action={
          <ButtonLink href={`/replay/${id}`} variant="act" icon="verified">
            Open its replay
          </ButtonLink>
        }
      >
        It has ended, or the link is wrong.
      </EmptyState>
    );
  if (!start || !view)
    return (
      <div className="flex flex-1 items-center justify-center py-24" role="status">
        <span className="spin h-6 w-6 text-ink-2" aria-label="Connecting to the match" />
      </div>
    );

  const adapter = adapterFor(start.gameId);
  const seat = start.seat;
  const spectating = seat === "spectator";
  const count = start.players.length;
  const multi = count > 2;
  const botSeats: number[] = start.bots ?? (start.botSeat !== null && start.botSeat !== undefined ? [start.botSeat] : []);
  const isBot = (s: AnySeat) => botSeats.includes(s);
  // Seats whose player has left a multi-seat match (the game's own view says so).
  const outSeats: number[] = multi ? ((adapter?.outSeats?.(view.view) as number[] | undefined) ?? []) : [];
  const viewerOut = multi && seat !== "spectator" && outSeats.includes(seat);
  // Blue is the viewer; spectators see seat 0 on the left.
  const left: AnySeat = spectating ? 0 : seat;
  const right: Seat = left === 0 ? 1 : 0;
  const name = (s: AnySeat) => (multi && isBot(s) && adapter?.botName ? adapter.botName(s, count) : (names[start.players[s]] ?? "…"));
  const label = (s: AnySeat) => `${name(s)}${s === seat ? " (you)" : ""}`;
  const labels: [string, string] = [label(0), label(1)];
  const frameSeat = (s: AnySeat): FrameSeat => ({
    id: start.players[s],
    name: name(s),
    bot: isBot(s),
    state: end ? endState(s, end) : outSeats.includes(s) ? "Out" : (adapter?.seatState?.(view.view, s) ?? seatState(s, view)),
    offline: !end && !outSeats.includes(s) && (away[s] ?? null) !== null,
    out: outSeats.includes(s),
    turn: !end && view.activeSeats.includes(s),
    you: s === seat,
    colour: adapter?.seatColour?.(s, count),
  });
  // Everyone in turn order starting with the viewer (seat 0 for spectators).
  const around = multi ? Array.from({ length: count }, (_, i) => ((left + i) % count) as AnySeat) : [];

  const seatNames: string[] = start.players.map((_, s) => name(s as AnySeat));
  const players = start.players.map((id, s) => ({ id, name: name(s as AnySeat), bot: isBot(s as AnySeat) })) as AdapterPlayer[];
  const clock = adapter && !end ? adapter.timer(view.view) : null;
  const gameName = getGame(start.gameId)?.name ?? start.gameId;
  const { status, tone } =
    adapter && !end
      ? { status: adapter.status(view.view, seat, seatNames), tone: actTone(view, seat) }
      : plainStatus(view, end, seat, name, multi);

  return (
    <MatchFrame
      game={gameName}
      icon={adapter?.icon ?? GAME_ICONS[start.gameId as keyof typeof GAME_ICONS] ?? "controller"}
      matchId={id}
      you={frameSeat(left)}
      opp={frameSeat(multi ? around[1] : right)}
      others={multi ? around.map(frameSeat) : undefined}
      viewerOut={viewerOut}
      deadline={clock?.deadline ?? view.deadline}
      total={clock?.total ?? fallbackTotal}
      status={status}
      tone={tone}
      spectating={spectating}
      over={Boolean(end)}
      away={end ? null : awayOf(away, seat, name, outSeats)}
      rules={adapter && multi && adapter.rulesFor ? { ...adapter.rules, lines: adapter.rulesFor(count) } : adapter?.rules}
      result={
        end && multi ? (
          <MultiResultCard
            matchId={id}
            gameId={start.gameId}
            result={multiResultSummary({ gameName, outcome: end.outcome, seat, names: seatNames, out: outSeats })}
            viewer={seat}
            seats={players.map((p, s) => ({
              ...p,
              label: s === seat ? "You" : p.name,
              colour: adapter?.seatColour?.(s as AnySeat, count),
              home: homeOf(view.view, s),
              out: outSeats.includes(s),
            }))}
            ledgerIndex={ledger.state === "recorded" ? ledger.ledgerIndex : null}
          />
        ) : end && (
          <ResultCard
            matchId={id}
            result={resultSummary({
              gameId: start.gameId,
              gameName,
              outcome: twoSeatOutcome(end.outcome),
              reveal: end.reveal,
              view: view.view,
              seat: seat as Viewer,
              names: seatNames as [string, string],
              bots: [Boolean(players[0].bot), Boolean(players[1].bot)],
            })}
            left={left as Seat}
            right={right}
            seats={players.map((p, s) => ({ ...p, label: s === seat ? "You" : p.name })) as [ResultSeat, ResultSeat]}
            ledgerIndex={ledger.state === "recorded" ? ledger.ledgerIndex : null}
            spectating={spectating}
          />
        )
      }
      onForfeit={leave}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3 lg:justify-center">
        {adapter ? (
          <adapter.Board
            view={view.view}
            seat={seat}
            onMove={move}
            disabled={Boolean(end)}
            names={seatNames}
            players={players}
            commit={commit}
            error={error}
            deadline={view.deadline}
          />
        ) : (
          <pre className="card mono overflow-x-auto whitespace-pre-wrap p-4 text-[13px]">{JSON.stringify(view.view, null, 2)}</pre>
        )}
        {error && !adapter?.showsErrors && (
          <p role="alert" className="text-sm font-semibold text-mismatch">
            {error.reason}
          </p>
        )}

        <Commitments start={start} commit={commit} labels={labels} over={Boolean(end)} />
      </div>
    </MatchFrame>
  );
}

/** The player whose forfeit is counting down, for the header. Players only hear about their opponent. */
function awayOf(away: (number | null)[], seat: AnyViewer, name: (s: AnySeat) => string, out: number[]) {
  for (const [i, until] of away.entries()) if (until !== null && i !== seat && !out.includes(i)) return { name: name(i as AnySeat), until };
  return null;
}

/** Length of the current turn, measured from when its deadline first arrived. */
function useTurnLength(deadline: number | null): number {
  const [total, setTotal] = useState(0);
  useEffect(() => {
    if (deadline !== null) setTotal(Math.max(1, deadline - Date.now()));
  }, [deadline]);
  return total;
}

function endState(s: AnySeat, end: MatchEnd): string {
  const place = end.outcome.placings?.indexOf(s);
  if (place !== undefined && place >= 0) return ordinal(place + 1);
  return end.outcome.draw ? "Draw" : end.outcome.winner === s ? "Won" : "Lost";
}

/** Pawns home for a seat, read from a Ludo-shaped view (tokens by seat). Zero for other games. */
function homeOf(view: unknown, seat: number): number {
  const tokens = (view as { tokens?: number[][] } | null)?.tokens;
  return tokens?.[seat]?.filter((p) => p === HOME).length ?? 0;
}

function seatState(s: AnySeat, view: MatchViewMsg<unknown>): string {
  return view.activeSeats.includes(s) ? "Thinking" : "Waiting";
}

/** Saffron while the viewer still has to act, quiet otherwise. */
function actTone(view: MatchViewMsg<unknown>, seat: MatchStart["seat"]): StatusTone {
  return seat !== "spectator" && view.activeSeats.includes(seat) ? "mine" : "wait";
}

function plainStatus(
  view: MatchViewMsg<unknown>,
  end: MatchEnd | null,
  seat: MatchStart["seat"],
  name: (s: AnySeat) => string,
  multi: boolean,
): { status: string; tone: StatusTone } {
  if (end) {
    const { draw, winner, reason } = end.outcome;
    if (multi && winner !== null) return { status: `${winner === seat ? "You win" : `${name(winner)} wins`} · ${reason}`, tone: winner === seat ? "mine" : "wait" };
    if (draw) return { status: `Draw · ${reason}`, tone: "wait" };
    if (seat === "spectator") return { status: `${name(winner!)} wins · ${reason}`, tone: "wait" };
    return { status: `${winner === seat ? "You win" : `${name(winner!)} wins`} · ${reason}`, tone: winner === seat ? "mine" : "wait" };
  }
  if (seat === "spectator") return { status: "Watching live", tone: "wait" };
  if (view.activeSeats.includes(seat)) return { status: "Your move", tone: "mine" };
  if (multi) return { status: `Waiting for ${view.activeSeats.length ? name(view.activeSeats[0]) : "the next player"}`, tone: "wait" };
  const other: Seat = seat === 0 ? 1 : 0;
  return { status: `Waiting for ${name(other)}`, tone: "wait" };
}

function Commitments({
  start,
  commit,
  labels,
  over,
}: {
  start: MatchStart;
  commit: MatchCommit | null;
  labels: [string, string];
  over: boolean;
}) {
  const hashes = commit?.commitments ?? start.commitments;
  if (!Object.keys(hashes).length && start.gameId !== "crack-the-code") return null;
  return (
    <section className="card p-4 text-sm">
      <h2 className="eyebrow">Commitments</h2>
      {Object.keys(hashes).length ? (
        <ul className="mt-2 flex flex-col gap-1">
          {Object.entries(hashes).map(([s, hash]) => (
            <li key={s} className="min-w-0 break-all">
              {labels[Number(s) as Seat]}: <span className="mono text-ink-3">{hash}</span>
            </li>
          ))}
          {commit && <li className="text-xs text-ink-3">Published in block #{commit.ledgerIndex} before play started.</li>}
        </ul>
      ) : (
        <p className="mt-2 text-ink-3">
          {over ? "None. The match ended before both secrets were locked." : "Published once both secrets are locked."}
        </p>
      )}
    </section>
  );
}
