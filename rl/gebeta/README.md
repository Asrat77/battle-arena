# Gebeta in C (PufferLib env)

Task P1 of the PufferLib plan. The rules are written a second time in C, and proven identical to `engine/games/gebeta.ts` on recorded games.

| File | What |
| --- | --- |
| `gebeta_core.h` | The rules (sowing, capture, extra turn, end sweep). Plain C99, no dependencies. |
| `parity.c` | Replays golden JSON Lines through the core. Fails on the first mismatch, printing file and line. |
| `selftest.c` | Seeds conserved, games terminate, end sweep complete. |
| `gebeta.h`, `gebeta.ini` | The PufferLib Ocean env and default config. |
| `gebeta_search.h`, `search_test.c`, `fixtures/search.txt`, `genSearchFixture.ts` | C port of the alpha-beta bot (`easy` level is a training opponent). Root scores match the TypeScript bot on 1,342 positions. |
| `env_smoke.c`, `sync.sh` | Copy the env into a PufferLib checkout and run masked random agents through scripted and self-play modes (no GPU). |
| `run.sh`, `RUN.md` | One-command training kit for a GPU machine (check / smoke / full) and the plain-language guide for the person running it. |
| `PUFFERLIB_VERSION` | The pinned PufferLib commit. |

## Parity

```
cd rl/gebeta && make test                      # sample.jsonl (1,124 moves) + selftest
npm run parity:generate -- --games 100000 --seed 1 --out /tmp/golden.jsonl
rl/gebeta/parity /tmp/golden.jsonl             # 4,398,529 moves in ~3 s
```

CI (`gebeta-parity.yml`) does both on every change to the C code or the TypeScript rules.

## Env shape

- `[env] num_agents = 1` (default): one learning agent, in-env scripted opponent drawn **per game** from `p_random : p_greedy : p_easy` (default 1:2:2). `easy` is the C port of the alpha-beta bot (depth 2, 20% random moves). The agent's seat is random per game.
- `num_agents = 2`: **self-play**. Two agent slots share policy 0. Only the slot whose seat is to move has legal pits in its mask; the other slot may only choose pit 0 and its action is ignored. Both slots get reward and terminal at game end (zero-sum). Logged `perf` is slot 0's result, so it hovers near 0.5; judge self-play with `run.sh`'s scoring, not the training log.
- Observation: 15 floats from the mover's view (own pits, own store, opponent pits, opponent store, all /48, plus an extra-turn flag). Action: pit 0..5.
- Reward +1 / -1 / 0 at game end only. Extra turns are just another step. Same-step auto reset.
- **Action mask:** checked in PufferLib `ea7f989`: the trainer allocates a mask buffer for every agent (all ones), points `agents[i].action_mask` at it after `puf_init`, and the sampler applies it (`src/pufferl.cu`). The env rewrites it every step, so illegal pits are never sampled. `invalids` in the log should stay 0.

## Training

`./run.sh check | smoke | full [--hours N] [--selfplay]` (see `RUN.md`). It pins PufferLib, runs the CPU env smoke test, builds with CUDA (sets `NVCC_ARCH` from `nvidia-smi`, adds `/usr/lib/wsl/lib` for WSL2), trains with a time cap, saves a checkpoint every 50 epochs, then scores the newest checkpoint against random / greedy / easy with `./puffer eval`. Output goes to `~/gebeta-rl/out/<mode>-<time>/` (+ `.tar.gz`). `full` sizes `total_timesteps` from the steps/sec measured by the last run on that machine. Ctrl-C stops training and still scores. Test hooks: `GEBETA_SKIP_GPU=1`, `GEBETA_SECS`, `PUFFERLIB_DIR`, `GEBETA_WORK`.

Not verified (no GPU in the cloud): the CUDA build, WSL2, and the real `./puffer train` output. The orchestration was tested with a fake trainer.

## PufferLib

Targets `PufferAI/PufferLib` master at commit `ea7f989` (the C-first 5.x code base: `./build.sh <env>`, `./puffer train`). Connect4 and Backgammon use the same pattern: one agent, the env plays the opponent, `puf_init` reads kwargs from the `[env]` section. `./build.sh gebeta --cpu` compiles the env cleanly there; only the optional standalone viewer link needs `-lGL`, which does not matter for training. I could not check the CUDA build in the cloud (no GPU).
