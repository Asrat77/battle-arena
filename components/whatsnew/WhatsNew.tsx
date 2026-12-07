"use client";

// Shows the current "What's new" card once per signed-in profile, on this device. It is marked
// as seen the moment it opens, so a reload or a second tab never brings it back.
// To announce something new later, change ID and the card.

import { useEffect, useState } from "react";
import { WhatsNewCard } from "./WhatsNewCard";

const ID = "bot-levels-2026-12";

export const seenKey = (profileId: string) => `whatsNew:${ID}:${profileId}`;

export function WhatsNew({ profileId }: { profileId: string }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(seenKey(profileId))) return;
    } catch {
      return; // storage blocked: skip rather than show it on every visit
    }
    // A beat after the home screen settles, so it doesn't flash in during the first paint.
    // Marked as seen when it opens (not on mount, which can run twice in development).
    const t = setTimeout(() => {
      try {
        localStorage.setItem(seenKey(profileId), new Date().toISOString());
      } catch {
        return;
      }
      setOpen(true);
    }, 600);
    return () => clearTimeout(t);
  }, [profileId]);

  if (!open) return null;
  return (
    <WhatsNewCard
      onClose={() => setOpen(false)}
      onHard={() => {
        setOpen(false);
        // Preselect Hard in every game's bot picker (the queue screen reads botLevel:<game>).
        // Loaded on click so the home bundle doesn't carry every game engine.
        void import("@/engine/registry").then(({ listGames }) => {
          try {
            for (const g of listGames()) if (g.botLevels?.levels.includes("hard")) localStorage.setItem(`botLevel:${g.id}`, "hard");
          } catch {
            /* storage blocked: the picker keeps its default */
          }
        });
      }}
    />
  );
}
