// Gebeta (Kalah 6,4) as a PufferLib Ocean env. Rules live in gebeta_core.h and
// are proven against the TypeScript engine by parity.c.
//
// One learning agent against an in-env opponent. The agent's seat is random
// each game, and observations are always from the mover's point of view, so a
// single net plays both seats. Extra turns just give the agent another step.
//
// Observation (15 floats, seeds scaled by 1/48):
//   0..5 own pits left to right, 6 own store, 7..12 opponent pits (same order
//   as the opponent sees them), 13 opponent store, 14 = 1 when this is an
//   extra turn after the agent's own last move.
// Action: pit 0..5 (6 choices). action_mask marks non-empty pits.
// Reward: +1 win, -1 loss, 0 draw, at the end of the game only.
#include <stdlib.h>
#include <math.h>
typedef float obs_t;
#include "pufferenv.h"
#include "gebeta_core.h"

#define ACT_SIZES {6}
#define OBS_SIZE 15
#define NUM_ATNS 1

#define OPP_RANDOM 0
#define OPP_GREEDY 1  // best immediate store gain, extra turn preferred, lowest pit on ties

struct Log {
    float perf;            // win rate (draw = 0.5)
    float score;           // mean result in -1..1
    float episode_return;
    float episode_length;  // agent moves per game
    float invalids;
    float n;
};

struct Env {
    Log log;
    Agent agents[1];
    int tag;
    int boundary_reached;
    int num_agents;
    unsigned int rng;

    GbBoard board;
    int seat;          // agent's seat this game
    int turn;          // who moves now
    int extra;         // agent is playing an extra turn
    int moves;         // agent moves this game
    int opponent;      // OPP_*
    float random_prob; // chance an OPP_GREEDY opponent plays a random move
};
typedef Env Gebeta;

static int gebeta_opponent_move(Gebeta* env, int seat) {
    int mask = gb_legal_mask(&env->board, seat);
    int opts[GB_PITS], k = 0;
    for (int p = 0; p < GB_PITS; p++) {
        if ((mask >> p) & 1) opts[k++] = p;
    }
    if (env->opponent == OPP_RANDOM || (float)(rand_r(&env->rng) % 10000) / 10000.0f < env->random_prob) {
        return opts[rand_r(&env->rng) % k];
    }
    int best = opts[0], best_score = -1000000;
    for (int j = 0; j < k; j++) {
        GbBoard t = env->board;
        GbResult r = gb_play(&t, seat, opts[j]);
        int score = (int)t.b[gb_store(seat)] * 4 + (r.extra_turn && !r.over ? 100 : 0);
        if (score > best_score) {
            best_score = score;
            best = opts[j];
        }
    }
    return best;
}

static void gebeta_observe(Gebeta* env) {
    obs_t* o = env->agents[0].observations;
    int s = env->seat;
    for (int p = 0; p < GB_PITS; p++) {
        o[p] = (float)env->board.b[gb_pit_index(s, p)] / GB_TOTAL;
        o[7 + p] = (float)env->board.b[gb_pit_index(1 - s, p)] / GB_TOTAL;
    }
    o[6] = (float)env->board.b[gb_store(s)] / GB_TOTAL;
    o[13] = (float)env->board.b[gb_store(1 - s)] / GB_TOTAL;
    o[14] = env->extra ? 1.0f : 0.0f;
    unsigned char* m = env->agents[0].action_mask;
    if (m != NULL) {
        int mask = gb_legal_mask(&env->board, s);
        for (int p = 0; p < GB_PITS; p++) m[p] = (mask >> p) & 1;
    }
}

// Opponent moves until it is the agent's turn or the game ends. Returns over.
static int gebeta_run_opponent(Gebeta* env) {
    while (env->turn != env->seat) {
        GbResult r = gb_play(&env->board, env->turn, gebeta_opponent_move(env, env->turn));
        if (r.over) return 1;
        env->turn = r.next_turn;
    }
    return 0;
}

static void gebeta_start(Gebeta* env) {
    gb_setup(&env->board);
    env->seat = rand_r(&env->rng) & 1;
    env->turn = 0;
    env->extra = 0;
    env->moves = 0;
    gebeta_run_opponent(env);  // seat 1 waits for the opener; cannot end the game
    gebeta_observe(env);
}

static void gebeta_finish(Gebeta* env, float reward, int invalid) {
    env->agents[0].rewards[0] = reward;
    env->agents[0].terminals[0] = 1;
    env->log.perf += reward > 0 ? 1.0f : (reward == 0 ? 0.5f : 0.0f);
    env->log.score += reward;
    env->log.episode_return += reward;
    env->log.episode_length += env->moves;
    env->log.invalids += (float)invalid;
    env->log.n += 1;
    gebeta_start(env);  // same-step auto-reset: the next obs belongs to the new game
}

void puf_init(Env* env, Dict* kwargs) {
    env->num_agents = 1;
    env->opponent = (int)dict_get(kwargs, "opponent");
    env->random_prob = dict_get(kwargs, "random_prob");
    env->agents[0].policy = 0;
    // The trainer points action_mask at a buffer before the first reset when
    // the policy uses masks; NULL keeps it optional.
    env->agents[0].action_mask = NULL;
}

void puf_log(Log* log, Dict* out) {
    dict_set(out, "perf", log->perf);
    dict_set(out, "score", log->score);
    dict_set(out, "episode_return", log->episode_return);
    dict_set(out, "episode_length", log->episode_length);
    dict_set(out, "invalids", log->invalids);
    dict_set(out, "n", log->n);
}

void puf_reset(Env* env) {
    env->agents[0].rewards[0] = 0;
    env->agents[0].terminals[0] = 0;
    gebeta_start(env);
}

void puf_step(Env* env) {
    env->agents[0].rewards[0] = 0;
    env->agents[0].terminals[0] = 0;
    int pit = (int)env->agents[0].actions[0];
    env->moves += 1;
    if (!gb_legal(&env->board, env->seat, pit)) {
        gebeta_finish(env, -1.0f, 1);  // masked policies never get here
        return;
    }
    GbResult r = gb_play(&env->board, env->seat, pit);
    if (!r.over && r.extra_turn) {
        env->extra = 1;
        gebeta_observe(env);
        return;
    }
    env->extra = 0;
    if (!r.over) {
        env->turn = 1 - env->seat;
        r.over = gebeta_run_opponent(env);
    }
    if (r.over) {
        int m = gb_margin(&env->board, env->seat);
        gebeta_finish(env, m > 0 ? 1.0f : (m < 0 ? -1.0f : 0.0f), 0);
        return;
    }
    gebeta_observe(env);
}

// No window yet: training does not need one. Kept so the env links everywhere.
void puf_render(Env* env) {
    (void)env;
}

void puf_close(Env* env) {
    (void)env;
}
