// The bot offer at 10 s. It slides up as a card; "Keep waiting" docks it to a
// one-line bar so Play bot stays one tap away. You stay queued either way.

import { Button } from "@/components/ui/Button";
import { Icon3D } from "@/components/ui/Icon3D";
import { Segmented } from "@/components/ui/Segmented";

const LEVEL_HINT: Record<string, string> = {
  easy: "Makes the odd mistake. A relaxed game.",
  medium: "Plays carefully. A fair fight.",
  hard: "Looks far ahead. Hard to beat.",
};
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function BotOffer({
  docked,
  busy,
  bots,
  levels,
  level,
  onLevel,
  onAccept,
  onDock,
}: {
  /** In a 4-player queue: how many bots would fill the empty seats. Left out for a 1v1 bot. */
  bots?: number;
  /** Difficulty choices for a 1v1 bot, easiest first. Left out for games without levels. */
  levels?: readonly string[];
  level?: string;
  onLevel?: (level: string) => void;
  docked: boolean;
  busy: boolean;
  onAccept: () => void;
  onDock: () => void;
}) {
  const many = bots !== undefined;
  const botsLabel = `Start now with ${bots} ${bots === 1 ? "bot" : "bots"}`;
  if (docked)
    return (
      <div className="flex animate-slide items-center gap-2.5 rounded-[20px] bg-sf py-2 pl-3 pr-2 shadow-float">
        <Icon3D name="robot" size={34} />
        <span className="flex-1 text-small font-semibold">{many ? "Still waiting for players." : "Still waiting. A bot is ready."}</span>
        <Button variant="act" size="sm" loading={busy} onClick={onAccept}>
          {many ? "Start now" : level ? `Play ${level} bot` : "Play bot"}
        </Button>
      </div>
    );

  return (
    <section
      aria-labelledby="bot-offer-title"
      className="flex animate-slide flex-col gap-3 rounded-sheet bg-sf p-5 shadow-float [animation-duration:.36s]"
    >
      <div className="flex items-center gap-3.5">
        <div className="plate flex h-[72px] w-[72px] flex-none items-center justify-center rounded-[24px]">
          <Icon3D name="robot" size={54} />
        </div>
        <h2 id="bot-offer-title" className="text-[22px] font-semibold leading-[1.12] tracking-[-.03em]">
          {many ? (
            <>
              Not enough players yet.
              <br />
              Start with bots?
            </>
          ) : (
            <>
              No one’s around.
              <br />
              Play a bot now?
            </>
          )}
        </h2>
      </div>
      <p className="text-small text-ink-2">
        {many
          ? "Starts the match for everyone waiting. Bots take the empty seats. Matches with bots are recorded on the ledger, don’t change your rank, and give 1 point."
          : "Bot matches are recorded on the ledger, don’t change your rank, and give 1 point."}
      </p>
      {levels && level && onLevel && (
        <div className="flex flex-col gap-1.5">
          <Segmented label="Bot difficulty" options={levels.map((l) => ({ value: l, label: cap(l) }))} value={level} onChange={onLevel} />
          <p className="text-small text-ink-2" aria-live="polite">{LEVEL_HINT[level]}</p>
        </div>
      )}
      <Button variant="act" block loading={busy} onClick={onAccept}>
        {many ? botsLabel : "Play bot"}
      </Button>
      <Button variant="ghost" block onClick={onDock}>
        Keep waiting
      </Button>
    </section>
  );
}
