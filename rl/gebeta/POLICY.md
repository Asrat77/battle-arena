# From a trained checkpoint to the in-game bot

After a run, `run.sh` leaves `gebeta-latest.bin` (flat fp32) in the results folder.

```
npm run policy:export -- path/to/gebeta-latest.bin --hidden 128 --layers 2 --note "run <id>, commit <sha>"
npm run bots:arena -- gebeta expert hard 400
```

`--hidden` and `--layers` must equal `[policy]` in `gebeta.ini` (the exporter refuses a file of the wrong size). The export overwrites `engine/bots/policies/gebeta-expert.json`, prints the `policyId`, and `bots:arena` plays the net as level `expert`. Keep the old json (rename it by policyId) so matches stay explainable.

## What is in the checkpoint (PufferLib `ea7f989`)

Not a plain MLP: a **MinGRU**. Tensors in trainer order, each starting on a 16-byte boundary: encoder `[H,15]`, decoder `[7,H]` (6 pit logits, then the value), then each layer `[3H,H]` (rows: hidden, gate, proj). No biases. `engine/bots/policyNet.ts` has the formulas.

## Integer maths

Activations are Q12, each matrix has its own power-of-two scale, sigmoid is a 257-entry table in the file. All values are integers below 2^53, so results are identical everywhere. Ties go to the lowest legal pit; no randomness.

## Known gaps (check on the first real net)

- **Recurrent state.** The trainer carries the hidden state across a player's turns; a bot call has no memory, so it always starts from zero. Gebeta is a full-information game, so a good net should not need history, but if the arena shows the net playing worse than its training win rates, this is the first suspect. Fix would be a per-match state kept in the match (and replayable from the log).
- **Not checked against the trainer.** The int net is checked against a float re-implementation of the same maths (agreement on 10,000 positions). Nobody has compared it with real `./puffer eval` output yet because no trained net exists. First real net: run the same positions through both and compare.
- **Level is hidden.** `expert` is in `hiddenBotLevels`, so players cannot pick it; the server only plays it once an entry point imports `engine/bots/policies/register.ts` (P5).
- The committed json is a **random dummy** (`"dummy": true`, hidden 16). Do not ship it.
