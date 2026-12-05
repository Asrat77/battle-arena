# Gebeta parity files

Golden transitions from `engine/games/gebeta.ts`, for checking another implementation (the C/PufferLib environment) rule for rule.

## Format

JSON Lines, UTF-8, one move per line, keys always in this order:

```json
{"board":[4,4,4,4,4,4,0,4,4,4,4,4,4,0],"seat":0,"pit":2,"after":[4,4,0,5,5,5,1,4,4,4,4,4,4,0],"turn":0,"over":false,"extraTurn":true,"captured":0,"src":"random"}
```

| Key | Meaning |
| --- | --- |
| `board` | Board before the move, 14 slots: `0..5` seat 0 pits left to right, `6` seat 0 store, `7..12` seat 1 pits, `13` seat 1 store. Sowing runs in increasing index order, wrapping at 14. |
| `seat` | Who moves, 0 or 1. |
| `pit` | 0..5, counted from the mover's own left: slot `pit` for seat 0, slot `7 + pit` for seat 1. Always non-empty. |
| `after` | Board after the move, **including the end-of-game sweep** when `over` is true. |
| `turn` | Whose turn is next. Equals `seat` after an extra turn. When `over` is true it is the other seat (ignore it). |
| `over` | The game ended on this move (a side is empty; each seat sweeps its own pits into its store). |
| `extraTurn` | The last seed landed in the mover's own store. May be true on the final move; then `over` wins and `turn` is the other seat. |
| `captured` | Seeds moved to the store by a capture (0 if none). Capture needs the last seed in an empty pit on the mover's side **and** a non-empty opposite pit (`opposite(i) = 12 - i`). |
| `src` | `random`, `edge:<name>` or `match:<matchId>`. |
| `timeout` | Only present (true) for a move played by the turn timer: the leftmost non-empty pit. |

Always 48 seeds on the board. The mover's opponent store is skipped while sowing (a pit with 13+ seeds laps the board).

## What a C test should do

For each line: put `board` in the C state, play `pit` for `seat` with the C `sow`/`play`, and compare the board, next turn, over, extraTurn and captured. Fail on the first mismatch and print the line number. Validation of the file itself: `npm run parity:validate -- file.jsonl` (re-runs every line through `gebeta.ts`).

## Commands

```
npm run parity:generate -- --games 100000 --seed 1 --out gebeta-golden.jsonl   # ~4.4M lines, ~730 MB, ~15 s
npm run parity:validate -- gebeta-golden.jsonl
DATABASE_URL=<read-only url> npm run parity:matches -- --out gebeta-matches.jsonl
```

The file starts with 19 hand-written edge cases (`src` starts `edge:`): 13+ seed laps skipping the opponent's store, a lap ending in the own store, capture and no-capture cases, a capture that empties a side, and extra turns on the final move. Then the random games.

Same `--seed` and `--games` always give the same bytes. `sample.jsonl` (19 edge cases + 25 games, 186 KB) is committed; a test regenerates it and fails if `gebeta.ts` changes behaviour, so regenerate it deliberately: `npm run parity:generate -- --games 25 --seed 1 --out engine/parity/sample.jsonl`. Full files are never committed.

## Real matches

`parity:matches` reads the `matches` document from the `kv` table in **one read-only transaction** (nothing is written) and exports every `gebeta` match log. Timeout entries become `timeout: true` lines; `forfeit` and `abandon` entries change no board and are skipped. Use a read-only database role if you can.

## CI

`.github/workflows/gebeta-parity.yml` runs when `engine/games/gebeta*.ts` or `engine/parity/**` change: it generates 100,000 games and validates them.
