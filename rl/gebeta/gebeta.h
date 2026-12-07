// Gebeta (Kalah 6,4) as a PufferLib Ocean env. Rules live in gebeta_core.h and
// are proven against the TypeScript engine by parity.c.
//
// Two modes, chosen by [env] num_agents:
//   1  one learning agent against an in-env scripted opponent, drawn per game
//      from random / greedy / easy alpha-beta by the p_* weights.
//   2  self-play: two agent slots share one policy and take turns. Only the
//      slot whose seat is to move has legal pits in its mask; the other slot
//      is limited to pit 0 and that action is ignored.
// The agent's seat is random each game, and observations are always from the
// mover's point of view, so a single net plays both seats. Extra turns just
// give the same agent another step.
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
#include "gebeta_search.h"

#define ACT_SIZES {6}
#define OBS_SIZE 15
#define NUM_ATNS 1

#define OPP_RANDOM 0
#define OPP_GREEDY 1  // best immediate store gain, extra turn preferred, lowest pit on ties
#define OPP_EASY 2    // the `easy` alpha-beta bot (depth 2, 20% random moves), as in engine/games/gebetaAI.ts
#define EASY_DEPTH 2
#define EASY_NODES 5000
#define EASY_BLUNDER 0.2f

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
    Agent agents[2];
    int tag;
    int boundary_reached;
    int num_agents;
    unsigned int rng;

    GbBoard board;
    int seat;          // agent's seat this game
    int turn;          // who moves now
    int extra;         // agent is playing an extra turn
    int moves;         // agent moves this game
    int opponent;      // OPP_* for this game
    float random_prob; // chance an OPP_GREEDY opponent plays a random move
    float p_random, p_greedy, p_easy;  // opponent mix weights (need not sum to 1)
    int slot_seat[2];  // self-play: seat each slot plays this game
};
typedef Env Gebeta;

static unsigned int gebeta_rnd(void* ctx) { return rand_r((unsigned int*)ctx); }

static int gebeta_opponent_move(Gebeta* env, int seat) {
    if (env->opponent == OPP_EASY) {
        return gbs_choose(&env->board, seat, EASY_DEPTH, EASY_NODES, EASY_BLUNDER, gebeta_rnd, &env->rng);
    }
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

static void gebeta_fill_obs(Gebeta* env, int slot, int seat) {
    obs_t* o = env->agents[slot].observations;
    for (int p = 0; p < GB_PITS; p++) {
        o[p] = (float)env->board.b[gb_pit_index(seat, p)] / GB_TOTAL;
        o[7 + p] = (float)env->board.b[gb_pit_index(1 - seat, p)] / GB_TOTAL;
    }
    o[6] = (float)env->board.b[gb_store(seat)] / GB_TOTAL;
    o[13] = (float)env->board.b[gb_store(1 - seat)] / GB_TOTAL;
    o[14] = (env->extra && env->turn == seat) ? 1.0f : 0.0f;
    // The trainer always supplies the mask buffer (all ones until written), and
    // it is read by the action sampler, so this is what keeps pits legal.
    unsigned char* m = env->agents[slot].action_mask;
    if (m != NULL) {
        int mask = (env->turn == seat) ? gb_legal_mask(&env->board, seat) : 1;  // idle slot: pit 0, ignored
        for (int p = 0; p < GB_PITS; p++) m[p] = (mask >> p) & 1;
    }
}

static void gebeta_observe(Gebeta* env) {
    if (env->num_agents == 2) {
        for (int s = 0; s < 2; s++) gebeta_fill_obs(env, s, env->slot_seat[s]);
    } else {
        gebeta_fill_obs(env, 0, env->seat);
    }
}

// Scripted opponent moves until it is the agent's turn or the game ends. Returns over.
static int gebeta_run_opponent(Gebeta* env) {
    while (env->turn != env->seat) {
        GbResult r = gb_play(&env->board, env->turn, gebeta_opponent_move(env, env->turn));
        if (r.over) return 1;
        env->turn = r.next_turn;
    }
    return 0;
}

static void gebeta_pick_opponent(Gebeta* env) {
    float total = env->p_random + env->p_greedy + env->p_easy;
    float u = total * (float)(rand_r(&env->rng) % 100000) / 100000.0f;
    env->opponent = u < env->p_random ? OPP_RANDOM : (u < env->p_random + env->p_greedy ? OPP_GREEDY : OPP_EASY);
}

static void gebeta_start(Gebeta* env) {
    gb_setup(&env->board);
    env->seat = rand_r(&env->rng) & 1;
    env->turn = 0;
    env->extra = 0;
    env->moves = 0;
    if (env->num_agents == 2) {
        env->slot_seat[0] = env->seat;
        env->slot_seat[1] = 1 - env->seat;
    } else {
        gebeta_pick_opponent(env);
        gebeta_run_opponent(env);  // seat 1 waits for the opener; cannot end the game
    }
    gebeta_observe(env);
}

static void gebeta_log_game(Gebeta* env, float reward, int invalid) {
    env->log.perf += reward > 0 ? 1.0f : (reward == 0 ? 0.5f : 0.0f);
    env->log.score += reward;
    env->log.episode_return += reward;
    env->log.episode_length += env->moves;
    env->log.invalids += (float)invalid;
    env->log.n += 1;
}

static void gebeta_finish(Gebeta* env, float reward, int invalid) {
    env->agents[0].rewards[0] = reward;
    env->agents[0].terminals[0] = 1;
    gebeta_log_game(env, reward, invalid);
    gebeta_start(env);  // same-step auto-reset: the next obs belongs to the new game
}

void puf_init(Env* env, Dict* kwargs) {
    env->num_agents = (int)dict_get(kwargs, "num_agents");
    env->p_random = dict_get(kwargs, "p_random");
    env->p_greedy = dict_get(kwargs, "p_greedy");
    env->p_easy = dict_get(kwargs, "p_easy");
    env->random_prob = dict_get(kwargs, "random_prob");
    if (env->num_agents != 2) env->num_agents = 1;
    if (env->p_random + env->p_greedy + env->p_easy <= 0) env->p_greedy = 1;
    for (int i = 0; i < 2; i++) env->agents[i].policy = 0;
    // The trainer points action_mask at its own buffer after puf_init and
    // before the first reset (src/pufferl.cu, vec setup). NULL keeps it optional.
    env->agents[0].action_mask = NULL;
    env->agents[1].action_mask = NULL;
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
    for (int s = 0; s < env->num_agents; s++) {
        env->agents[s].rewards[0] = 0;
        env->agents[s].terminals[0] = 0;
    }
    gebeta_start(env);
}

// Self-play step: the slot whose seat is to move acts, the other slot is idle.
static void gebeta_step_selfplay(Gebeta* env) {
    int active = env->slot_seat[0] == env->turn ? 0 : 1;
    int pit = (int)env->agents[active].actions[0];
    env->moves += 1;
    int over = 0;
    int invalid = !gb_legal(&env->board, env->turn, pit);
    GbResult r = {0, 0, 0, 0, 0};
    int mover = env->turn;
    if (!invalid) {
        r = gb_play(&env->board, mover, pit);
        over = r.over;
    }
    if (invalid || over) {
        int margin = invalid ? -1 : gb_margin(&env->board, mover);  // mover's result
        for (int s = 0; s < 2; s++) {
            float res = margin > 0 ? 1.0f : (margin < 0 ? -1.0f : 0.0f);
            if (env->slot_seat[s] != mover) res = -res;
            env->agents[s].rewards[0] = res;
            env->agents[s].terminals[0] = 1;
        }
        gebeta_log_game(env, env->agents[0].rewards[0], invalid);  // logged from slot 0's side
        gebeta_start(env);
        return;
    }
    env->extra = r.extra_turn;
    env->turn = r.next_turn;
    gebeta_observe(env);
}

void puf_step(Env* env) {
    for (int s = 0; s < env->num_agents; s++) {
        env->agents[s].rewards[0] = 0;
        env->agents[s].terminals[0] = 0;
    }
    if (env->num_agents == 2) {
        gebeta_step_selfplay(env);
        return;
    }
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
