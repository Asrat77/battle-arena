// Depth-limited alpha-beta for Gebeta in C: a line-for-line port of
// engine/games/gebetaAI.ts + engine/bots/alphaBeta.ts. Same move ordering, same
// evaluation, same node budget, so root scores match the TypeScript bot exactly
// (search_test.c checks this against fixtures/search.txt). Used as the `easy`
// opponent while training.
#ifndef GEBETA_SEARCH_H
#define GEBETA_SEARCH_H

#include "gebeta_core.h"

#define GBS_WIN 10000
#define GBS_INF 1000000000

typedef struct {
    int me;
    long nodes;
    long budget;
} GbSearch;

typedef struct {
    int pit;
    GbBoard board;
    int turn;
    int over;
    int key;  // move ordering: store gain, +100 for an extra turn (not when the game ends)
} GbChild;

// Score from `me`'s point of view; higher is better for `me`.
static int gbs_eval(const GbBoard* g, int me, int over) {
    const int opp = 1 - me;
    const int diff = (int)g->b[gb_store(me)] - (int)g->b[gb_store(opp)];
    if (over) return diff > 0 ? GBS_WIN + diff : (diff < 0 ? -GBS_WIN + diff : 0);
    if ((int)g->b[gb_store(me)] * 2 > GB_TOTAL) return GBS_WIN + diff;
    if ((int)g->b[gb_store(opp)] * 2 > GB_TOTAL) return -GBS_WIN + diff;
    int mine = 0, theirs = 0;
    for (int p = 0; p < GB_PITS; p++) {
        mine += g->b[gb_pit_index(me, p)];
        theirs += g->b[gb_pit_index(opp, p)];
    }
    return diff * 4 + (mine - theirs);
}

// Children of (g, seat) ordered best first: higher key first, then higher pit.
static int gbs_children(const GbBoard* g, int seat, GbChild* out) {
    int n = 0;
    for (int pit = 0; pit < GB_PITS; pit++) {
        if (!gb_legal(g, seat, pit)) continue;
        GbChild c;
        c.pit = pit;
        c.board = *g;
        GbResult r = gb_play(&c.board, seat, pit);
        c.over = r.over;
        c.turn = r.over ? 1 - seat : r.next_turn;
        c.key = r.store_gain + (!r.over && r.extra_turn ? 100 : 0);
        int j = n++;
        while (j > 0 && (out[j - 1].key < c.key || (out[j - 1].key == c.key && out[j - 1].pit < c.pit))) {
            out[j] = out[j - 1];
            j--;
        }
        out[j] = c;
    }
    return n;
}

static int gbs_search(GbSearch* s, const GbBoard* g, int turn, int depth, int alpha, int beta) {
    s->nodes++;
    if (depth == 0 || s->nodes > s->budget) return gbs_eval(g, s->me, 0);
    const int maximizing = turn == s->me;
    int best = maximizing ? -GBS_INF : GBS_INF;
    GbChild kids[GB_PITS];
    const int n = gbs_children(g, turn, kids);
    for (int i = 0; i < n; i++) {
        int v = kids[i].over ? gbs_eval(&kids[i].board, s->me, 1)
                             : gbs_search(s, &kids[i].board, kids[i].turn, depth - 1, alpha, beta);
        if (maximizing) {
            if (v > best) best = v;
            if (best > alpha) alpha = best;
        } else {
            if (v < best) best = v;
            if (best < beta) beta = best;
        }
        if (alpha >= beta) break;
    }
    return best;
}

// Scores every legal pit for `seat` (scores[pit]; illegal pits get -GBS_INF*2).
// Returns the legal mask. Same contract as scoreMoves(board, seat, depth, nodes).
static int gbs_score_moves(const GbBoard* g, int seat, int depth, long nodes, int scores[GB_PITS]) {
    GbSearch s = {seat, 0, nodes};
    GbChild kids[GB_PITS];
    const int n = gbs_children(g, seat, kids);
    int mask = 0, best = -GBS_INF;
    for (int p = 0; p < GB_PITS; p++) scores[p] = -2000000000;
    for (int i = 0; i < n; i++) {
        int v = kids[i].over ? gbs_eval(&kids[i].board, seat, 1)
                             : gbs_search(&s, &kids[i].board, kids[i].turn, depth - 1, best - 1, GBS_INF);
        scores[kids[i].pit] = v;
        mask |= 1 << kids[i].pit;
        if (v > best) best = v;
    }
    return mask;
}

// The bot's choice, like chooseMove in engine/bots/bot.ts. `rnd` supplies uniform
// ints (the caller's rng). `blunder` is the chance of a random legal move.
typedef unsigned int (*gbs_rnd_fn)(void* ctx);
static int gbs_choose(const GbBoard* g, int seat, int depth, long nodes, float blunder, gbs_rnd_fn rnd, void* ctx) {
    int mask = gb_legal_mask(g, seat);
    int opts[GB_PITS], k = 0;
    for (int p = 0; p < GB_PITS; p++) {
        if ((mask >> p) & 1) opts[k++] = p;
    }
    if (k == 1) return opts[0];
    if (blunder > 0 && (float)(rnd(ctx) % 10000) / 10000.0f < blunder) return opts[rnd(ctx) % k];
    int scores[GB_PITS];
    gbs_score_moves(g, seat, depth, nodes, scores);
    int top = -2000000000, tied[GB_PITS], t = 0;
    for (int j = 0; j < k; j++) {
        if (scores[opts[j]] > top) {
            top = scores[opts[j]];
            t = 0;
        }
        if (scores[opts[j]] == top) tied[t++] = opts[j];
    }
    return tied[rnd(ctx) % t];
}

#endif
