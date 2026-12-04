// An avatar ringed in its Ludo seat colour, for the queue, versus and room screens.
// An empty seat is a dashed circle; a bot gets the robot.

import { Avatar3D } from "@/components/ui/Avatar3D";
import { Icon3D } from "@/components/ui/Icon3D";
import { PAINT } from "./sprites";
import type { LudoColour } from "./seats";

const RADIUS = { sm: 11, md: 15, lg: 28, xl: 38 } as const;

export function SeatAvatar({
  colour,
  id,
  bot,
  size = "md",
  className = "",
}: {
  colour: LudoColour;
  id: string;
  bot?: boolean;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  return (
    <span
      className={`inline-flex ${className}`}
      style={{ boxShadow: `0 0 0 2px rgb(var(--bg)), 0 0 0 4px ${PAINT[colour].mid}`, borderRadius: RADIUS[size] }}
    >
      <Avatar3D id={id} bot={bot} size={size} />
    </span>
  );
}

/** A seat nobody has taken yet. */
export function EmptySeat({ colour, size = 44 }: { colour: LudoColour; size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-flex flex-none rounded-[15px] border-2 border-dashed"
      style={{ width: size, height: size, borderColor: PAINT[colour].mid, opacity: 0.7 }}
    />
  );
}

/** Someone is in this seat but the server doesn't say who yet (the queue only counts players). */
export function JoinedSeat({ colour, size = 44 }: { colour: LudoColour; size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-flex flex-none items-center justify-center rounded-[15px]"
      style={{ width: size, height: size, background: `${PAINT[colour].mid}33`, boxShadow: `0 0 0 2px ${PAINT[colour].mid}` }}
    >
      <Icon3D name="controller" size={Math.round(size * 0.62)} />
    </span>
  );
}
