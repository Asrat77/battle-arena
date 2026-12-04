// Who plays which colour. Two seats are blue and red, facing each other; four seats are blue, green, red
// and yellow clockwise from the top-left. Kept apart from the art so status wording can use it in Node.

import type { AnySeat } from "@/engine/types";

export type LudoColour = "blue" | "green" | "red" | "yellow";

const TWO: readonly LudoColour[] = ["blue", "red"];
const FOUR: readonly LudoColour[] = ["blue", "green", "red", "yellow"];

export const colourOf = (seats: number, seat: AnySeat): LudoColour => (seats > 2 ? FOUR : TWO)[seat]!;

/** `colourOf` for a seat index you only have as a plain number (a loop, a list position). */
export const colourAt = (seats: number, index: number): LudoColour => colourOf(seats, index as AnySeat);

export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** "Green bot": how a bot is named when several can sit at one board. */
export const botName = (seats: number, seat: AnySeat) => `${cap(colourOf(seats, seat))} bot`;
