// Drives gebeta.h with a masked random agent, with no trainer or GPU. Build via sync.sh.
// Checks both modes: scripted opponents (random/greedy/easy) and self-play.
#include "gebeta.h"

static obs_t obs[2][15]; static float act[2], rew[2], term[2]; static unsigned char mask[2][6];

static void setup(Env* e, int agents, float pr, float pg, float pe) {
  memset(e, 0, sizeof *e);
  e->num_agents = agents; e->p_random = pr; e->p_greedy = pg; e->p_easy = pe; e->random_prob = 0.25f; e->rng = 7;
  for (int i = 0; i < agents; i++) {
    e->agents[i].observations = obs[i]; e->agents[i].actions = &act[i]; e->agents[i].rewards = &rew[i];
    e->agents[i].terminals = &term[i]; e->agents[i].action_mask = mask[i];
  }
  puf_reset(e);
}

// Masked random agent against one scripted opponent; returns mean result.
static double scripted(float pr, float pg, float pe, const char* name) {
  Env e; setup(&e, 1, pr, pg, pe);
  long games = 0; double tot = 0;
  for (int i = 0; i < 400000; i++) {
    int k = 0, opts[6]; for (int p = 0; p < 6; p++) if (mask[0][p]) opts[k++] = p;
    if (!k) { fprintf(stderr, "no legal pit at step %d\n", i); exit(1); }
    act[0] = (float)opts[rand_r(&e.rng) % k]; puf_step(&e);
    if (term[0]) { games++; tot += rew[0]; }
  }
  if (e.log.invalids != 0) { fprintf(stderr, "invalid moves in scripted mode\n"); exit(1); }
  printf("  random agent vs %-6s: %ld games, mean result %+.3f\n", name, games, tot / games);
  return tot / games;
}

int main(void) {
  printf("scripted opponents (a masked random agent should lose more the stronger they are):\n");
  double r = scripted(1, 0, 0, "random"), g = scripted(0, 1, 0, "greedy"), z = scripted(0, 0, 1, "easy");
  scripted(1, 2, 2, "mix");
  if (!(r > g && g > z - 0.05)) { fprintf(stderr, "opponent strengths look wrong\n"); return 1; }

  Env e; setup(&e, 2, 0, 0, 0);
  long games = 0, active_checks = 0; double slot0 = 0;
  for (int i = 0; i < 400000; i++) {
    // Exactly one slot may have more than pit 0 offered, and it is the one to move.
    int mover = e.slot_seat[0] == e.turn ? 0 : 1;
    for (int s = 0; s < 2; s++) {
      int n = 0; for (int p = 0; p < 6; p++) n += mask[s][p];
      if (s != mover && !(n == 1 && mask[s][0])) { fprintf(stderr, "idle slot mask wrong\n"); return 1; }
      if (s == mover && n == 0) { fprintf(stderr, "mover has no legal pit\n"); return 1; }
    }
    int k = 0, opts[6]; for (int p = 0; p < 6; p++) if (mask[mover][p]) opts[k++] = p;
    act[mover] = (float)opts[rand_r(&e.rng) % k]; act[1 - mover] = 5;  // idle action must be ignored
    puf_step(&e); active_checks++;
    if (term[0] != term[1]) { fprintf(stderr, "terminals differ\n"); return 1; }
    if (term[0]) {
      games++; slot0 += rew[0];
      if (rew[0] != -rew[1]) { fprintf(stderr, "self-play rewards not zero-sum\n"); return 1; }
    }
  }
  if (e.log.invalids != 0) { fprintf(stderr, "invalid moves in self-play\n"); return 1; }
  printf("self-play: %ld steps, %ld games, slot 0 mean result %+.3f (random vs random, expect near 0)\n", active_checks, games, slot0 / games);
  printf("env smoke OK\n");
  return 0;
}
