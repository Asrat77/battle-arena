"use client";

// "What's new" pop-up for bot difficulty levels: a wide card on desktop, a floating bottom
// sheet on phones. Presentational only; WhatsNew.tsx decides when it shows.

import { useEffect, useId, useRef } from "react";
import { Button } from "@/components/ui/Button";
import { Icon3D, type Icon3DName } from "@/components/ui/Icon3D";

const GAMES: { icon: Icon3DName; name: string }[] = [
  { icon: "connect_the_dots", name: "Dots and Boxes" },
  { icon: "battleship", name: "Battleship" },
  { icon: "tic tac toe", name: "Tic-tac-toe" },
  { icon: "ludo", name: "Ludo" },
];

const LEVELS = [
  { name: "Easy", h: "30%" },
  { name: "Medium", h: "60%" },
  { name: "Hard", h: "100%" },
];

// Local keyframes; the global prefers-reduced-motion rule in globals.css stills them.
const CSS = `
@keyframes wn-rise { from { opacity: 0; transform: translateY(10px) } }
@keyframes wn-grow { from { transform: scaleY(0) } }
@keyframes wn-glow { 0%,100% { box-shadow: 0 0 0 0 rgb(var(--opp) / 0), 0 0 18px rgb(var(--opp) / .35) } 50% { box-shadow: 0 0 0 3px rgb(var(--opp) / .25), 0 0 34px rgb(var(--opp) / .6) } }
@keyframes wn-flick { 0%,100% { transform: translateY(0) rotate(-4deg) scale(1) } 50% { transform: translateY(-3px) rotate(4deg) scale(1.08) } }
@keyframes wn-in { from { opacity: 0; transform: translateY(6px) scale(.6) } }
.wn-rise { animation: wn-rise .45s cubic-bezier(.2,.8,.2,1) both }
.wn-bar { transform-origin: bottom; animation: wn-grow .5s cubic-bezier(.34,1.56,.64,1) both }
.wn-hard { transform-origin: bottom; animation: wn-grow .55s cubic-bezier(.34,1.56,.64,1) .5s both, wn-glow 2.2s ease-in-out 1.1s infinite }
.wn-flame { animation: wn-in .4s cubic-bezier(.34,1.56,.64,1) .95s both, wn-flick 1.6s ease-in-out 1.4s infinite }
`;

export function WhatsNewCard({ onHard, onClose }: { onHard: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus();
    };
  }, []);

  return (
    <>
      <style>{CSS}</style>
      <button type="button" aria-label="Close" tabIndex={-1} className="fixed inset-0 z-40 cursor-default" style={{ background: "var(--scrim)" }} onClick={onClose} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="fixed inset-x-2 bottom-2 z-50 mx-auto flex max-h-[92dvh] max-w-[440px] animate-slide flex-col gap-4 overflow-y-auto rounded-sheet bg-sf p-4 shadow-float outline-none md:bottom-auto md:left-1/2 md:right-auto md:top-1/2 md:grid md:w-[800px] md:max-w-[calc(100vw-48px)] md:-translate-x-1/2 md:-translate-y-1/2 md:animate-pop md:grid-cols-[300px_1fr] md:gap-7 md:p-5 md:pr-7"
      >
        <Hero />
        <div className="flex flex-col gap-4 md:py-2">
          <div className="wn-rise flex flex-col gap-1.5" style={{ animationDelay: ".1s" }}>
            <p className="eyebrow">What&apos;s new</p>
            <h2 id={titleId} className="text-[26px] font-semibold leading-[1.08] tracking-[-.03em] md:text-[32px]">
              Hard bots are here.
              <br />
              <span className="text-opp">Think you can win?</span>
            </h2>
            <p className="text-small text-ink-2 md:text-body">
              Every bot game now has difficulty levels, up to Hard. Hard looks further ahead and punishes mistakes. Pick a level before your next bot match.
            </p>
          </div>
          <div>
            <p className="eyebrow mb-2">Biggest jump in</p>
            <ul className="grid grid-cols-4 gap-2">
              {GAMES.map((g, i) => (
                <li
                  key={g.name}
                  className="wn-rise flex flex-col items-center gap-1 rounded-[16px] bg-sf-2 px-1 pb-2 pt-2.5 text-center"
                  style={{ animationDelay: `${0.25 + i * 0.07}s` }}
                >
                  <Icon3D name={g.icon} size={44} className="transition-transform duration-200 ease-spring hover:scale-110" />
                  <span className="text-[12px] font-semibold leading-tight">{g.name}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="wn-rise mt-auto flex items-center gap-2 [&>*]:flex-1" style={{ animationDelay: ".55s" }}>
            <Button onClick={onClose}>Got it</Button>
            <Button variant="act" icon="flame" onClick={onHard}>
              Take on Hard
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}

/** Robot plus a three-step difficulty meter whose Hard bar glows. */
function Hero() {
  return (
    <div
      className="relative flex items-center gap-4 overflow-hidden rounded-[24px] px-4 py-4 md:flex-col md:justify-center md:gap-6 md:py-8"
      style={{ background: "radial-gradient(120% 90% at 70% 100%, rgb(var(--opp) / .22), transparent 60%), var(--plate)" }}
    >
      <Icon3D name="robot" size={120} className="h-[88px] w-[88px] animate-bob md:h-[132px] md:w-[132px]" />
      <div className="flex h-[124px] flex-1 items-stretch gap-2 md:h-[190px] md:w-full md:flex-none md:gap-3 md:px-3" aria-hidden>
        {LEVELS.map((l, i) => {
          const hard = l.name === "Hard";
          return (
            <div key={l.name} className="flex h-full flex-1 flex-col items-center gap-1.5">
              <div className="flex h-[30px] items-end">{hard && <Icon3D name="flame" size={30} className="wn-flame" />}</div>
              <div className="relative w-full flex-1">
                <div
                  className={`absolute inset-x-0 bottom-0 rounded-[10px] ${hard ? "wn-hard bg-opp" : "wn-bar bg-sf-3"}`}
                  style={{ height: l.h, animationDelay: hard ? undefined : `${0.15 + i * 0.15}s` }}
                />
              </div>
              <span className={`font-mono text-[11px] uppercase tracking-wide ${hard ? "font-semibold text-opp" : "text-ink-3"}`}>{l.name}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
