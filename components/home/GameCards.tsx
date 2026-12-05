"use client";

// The game cards on Home. Quick match goes to the queue screen, the key
// opens a private room, and Rules opens the How to play sheet. Queue and live
// counts poll /api/games; the cards render straight away and the counts fill in.

import { useCallback, useEffect, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Icon3D } from "@/components/ui/Icon3D";
import { GAME_CATALOG, type GameId } from "@/lib/gameCatalog";
import { api, type GameSummary } from "@/lib/api";
import { offersFour, useSeatChoice } from "@/lib/seatChoice";
import { RulesSheet } from "./RulesSheet";

const POLL_MS = 5000;

const GAMES = GAME_CATALOG;

export function GameCards() {
  const [counts, setCounts] = useState<Record<string, GameSummary> | null>(null);
  const [failed, setFailed] = useState(false);
  const [rules, setRules] = useState<GameId | null>(null);
  const [ludoSeats, setLudoSeats] = useSeatChoice("ludo");
  const ludoOpen = offersFour(counts?.ludo);
  const closeRules = useCallback(() => setRules(null), []);

  const load = useCallback(
    () =>
      api.games().then(
        (games) => {
          setCounts(Object.fromEntries(games.map((g) => [g.id, g])));
          setFailed(false);
        },
        () => setFailed(true),
      ),
    [],
  );

  useEffect(() => {
    load();
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  return (
    <div className="flex flex-col gap-3.5 md:gap-[22px] lg:min-h-0 lg:flex-1">
      <div
        tabIndex={0}
        aria-label="Games"
        className="grid grid-cols-[repeat(auto-fit,minmax(min(320px,100%),1fr))] gap-3.5 md:gap-4 lg:min-h-0 lg:flex-1 lg:content-start lg:overflow-y-auto lg:overscroll-contain lg:pb-3 lg:pr-1 lg:[scrollbar-width:thin]"
      >
        {GAMES.map((g) => (
          <GameCard
            key={g.id}
            game={g}
            count={counts?.[g.id]}
            onRules={() => setRules(g.id)}
            seats={g.id === "ludo" && ludoOpen ? ludoSeats : 2}
            onSeats={g.id === "ludo" && ludoOpen ? setLudoSeats : undefined}
          />
        ))}
      </div>
      {failed && (
        <div role="alert" className="flex animate-slide items-center gap-3 rounded-[20px] bg-sf-2 p-3 shadow-edge">
          <Icon3D name="satellite" size={40} />
          <div className="flex flex-1 flex-col">
            <b className="text-small font-semibold">Can’t load games right now</b>
            <span className="text-small text-ink-2">Your profile is safe. Retrying in {POLL_MS / 1000} s.</span>
          </div>
          <Button size="sm" onClick={load}>
            Retry
          </Button>
        </div>
      )}
      <RulesSheet game={rules} seats={ludoOpen ? ludoSeats : 2} onClose={closeRules} />
    </div>
  );
}

function GameCard({
  game,
  count,
  onRules,
  seats,
  onSeats,
}: {
  game: (typeof GAMES)[number];
  count?: GameSummary;
  onRules: () => void;
  /** The 2 or 4 picked for this card; only a card with `onSeats` shows the picker. */
  seats: 2 | 4;
  onSeats?: (n: 2 | 4) => void;
}) {
  const q = seats === 4 ? "?seats=4" : "";
  return (
    <section
      aria-labelledby={`game-${game.id}`}
      className="relative flex flex-col gap-3 overflow-hidden rounded-game bg-sf p-4 md:min-h-[300px] md:gap-3.5 md:rounded-[32px] md:p-[22px] [.light_&]:shadow-[0_0_0_1px_rgb(var(--ln))]"
    >
      <Icon3D
        name={game.art}
        size={210}
        className="pointer-events-none absolute -right-3.5 -top-2.5 h-[150px] w-[150px] drop-shadow-[0_16px_24px_rgba(0,0,0,.5)] md:-right-5 md:-top-4 md:h-[210px] md:w-[210px] lg:h-[180px] lg:w-[180px] 2xl:h-[210px] 2xl:w-[210px]"
      />
      <div className="relative flex flex-col gap-1 pr-[120px] md:gap-1.5 md:pr-[150px] lg:pr-[130px] 2xl:pr-[150px]">
        <span className="eyebrow">{onSeats && seats === 4 ? game.kicker.replace(/1v1$/, "4 players") : game.kicker}</span>
        <h2 id={`game-${game.id}`} className="text-[24px] font-semibold leading-[1.05] tracking-[-.04em] md:text-[32px] md:leading-none lg:text-[28px] 2xl:text-[32px]">
          {game.name}
        </h2>
        <span className="text-small text-ink-2 md:text-base">{game.blurb}</span>
      </div>
      <div className="hidden flex-1 md:block" />
      <div className="relative flex items-center gap-2.5 text-small text-ink-2" aria-live="polite">
        <span className="flex items-center gap-[5px]">
          <i className="block h-[7px] w-[7px] rounded-full bg-recorded" aria-hidden />
          <span className="font-mono tabular-nums">{count ? count.queue : "–"}</span> in queue
        </span>
        <span aria-hidden>·</span>
        <span>
          <span className="font-mono tabular-nums">{count ? count.live : "–"}</span> live
        </span>
        <span className="flex-1" />
        <button type="button" className="chip" onClick={onRules} aria-haspopup="dialog">
          <Icon3D name="manual" size={18} />
          Rules
        </button>
      </div>
      {onSeats && (
        <div role="radiogroup" aria-label="Players" className="relative flex gap-1 rounded-[14px] bg-sf-2 p-1">
          {([2, 4] as const).map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={seats === n}
              onClick={() => onSeats(n)}
              className={`mono min-h-[36px] flex-1 rounded-[10px] text-small font-semibold transition-colors ${
                seats === n ? "bg-sf text-ink shadow-edge" : "text-ink-2"
              }`}
            >
              {n} players
            </button>
          ))}
        </div>
      )}
      <div className="relative flex gap-2 [container-type:inline-size]">
        <ButtonLink href={`/queue/${game.id}${q}`} variant="act" icon="lightning" className="flex-1">
          Quick match
        </ButtonLink>
        <ButtonLink href={`/r/new?game=${game.id}${onSeats ? `&seats=${seats}` : ""}`} icon="key" aria-label="Private room" className="px-4 md:px-5">
          <span className="hidden md:[@container(min-width:340px)]:inline">Private room</span>
        </ButtonLink>
      </div>
    </section>
  );
}
