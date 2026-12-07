# Gebeta in C (PufferLib env)

Task P1 of the PufferLib plan. The rules are written a second time in C, and proven identical to `engine/games/gebeta.ts` on recorded games.

| File | What |
| --- | --- |
| `gebeta_core.h` | The rules (sowing, capture, extra turn, end sweep). Plain C99, no dependencies. |
| `parity.c` | Replays golden JSON Lines through the core. Fails on the first mismatch, printing file and line. |
| `selftest.c` | Seeds conserved, games terminate, end sweep complete. |
| `gebeta.h`, `gebeta.ini` | The PufferLib Ocean env and default config. |
| `env_smoke.c`, `sync.sh` | Copy the env into a PufferLib checkout and run a masked random agent through it (no GPU). |
| `PUFFERLIB_VERSION` | The pinned PufferLib commit. |

## Parity

```
cd rl/gebeta && make test                      # sample.jsonl (1,124 moves) + selftest
npm run parity:generate -- --games 100000 --seed 1 --out /tmp/golden.jsonl
rl/gebeta/parity /tmp/golden.jsonl             # 4,398,529 moves in ~3 s
```

CI (`gebeta-parity.yml`) does both on every change to the C code or the TypeScript rules.

## Env shape

- One learning agent, in-env opponent (`opponent=0` random, `1` greedy with `random_prob` chance of a random move). Agent seat is random per game.
- Observation: 15 floats from the mover's view (own pits, own store, opponent pits, opponent store, all /48, plus an extra-turn flag). Action: pit 0..5 with an action mask.
- Reward +1 / -1 / 0 at game end only. Extra turns are just another agent step. Same-step auto reset.
- Not in P1, left for P2: the self-play copy opponent and a port of the alpha-beta `easy` level.

## PufferLib

Targets `PufferAI/PufferLib` master at commit `ea7f989` (the C-first 5.x code base: `./build.sh <env>`, `./puffer train`). Connect4 and Backgammon use the same pattern: one agent, the env plays the opponent, `puf_init` reads kwargs from the `[env]` section. `./build.sh gebeta --cpu` compiles the env cleanly there; only the optional standalone viewer link needs `-lGL`, which does not matter for training. I could not check the CUDA build in the cloud (no GPU).
