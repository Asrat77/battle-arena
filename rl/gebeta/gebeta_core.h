// Gebeta (Kalah 6,4) rules in plain C99. No dependencies, so the parity runner
// and the PufferLib env share the exact same code.
//
// Mirrors engine/games/gebeta.ts rule for rule (see engine/parity/PARITY.md).
// Board: 14 slots. 0..5 seat 0 pits left to right, 6 seat 0 store,
// 7..12 seat 1 pits, 13 seat 1 store. Sowing runs in increasing index order
// and skips the opponent's store.
#ifndef GEBETA_CORE_H
#define GEBETA_CORE_H

#include <stdint.h>
#include <string.h>

#define GB_PITS 6
#define GB_SLOTS 14
#define GB_SEEDS 4
#define GB_TOTAL 48

typedef struct {
    uint8_t b[GB_SLOTS];
} GbBoard;

typedef struct {
    int extra_turn;  // last seed landed in the mover's own store
    int captured;    // seeds moved to the store by a capture
    int over;        // game ended on this move (board already swept)
    int store_gain;  // seeds added to the mover's store by sowing and capture (before any end sweep)
    int next_turn;   // seat to move next (the other seat when over)
} GbResult;

static inline int gb_store(int seat) { return seat == 0 ? GB_PITS : 2 * GB_PITS + 1; }
static inline int gb_pit_index(int seat, int pit) { return seat == 0 ? pit : GB_PITS + 1 + pit; }

static inline void gb_setup(GbBoard* g) {
    for (int i = 0; i < GB_SLOTS; i++) g->b[i] = GB_SEEDS;
    g->b[gb_store(0)] = 0;
    g->b[gb_store(1)] = 0;
}

static inline int gb_legal(const GbBoard* g, int seat, int pit) {
    return pit >= 0 && pit < GB_PITS && g->b[gb_pit_index(seat, pit)] > 0;
}

// Bit i set when pit i is playable. 0 means the side is empty.
static inline int gb_legal_mask(const GbBoard* g, int seat) {
    int m = 0;
    for (int p = 0; p < GB_PITS; p++) {
        if (g->b[gb_pit_index(seat, p)] > 0) m |= 1 << p;
    }
    return m;
}

// Plays `pit` for `seat` in place. The pit must be legal. Includes the
// end-of-game sweep. Counters are uint8 which holds the maximum of 48.
static inline GbResult gb_play(GbBoard* g, int seat, int pit) {
    uint8_t* b = g->b;
    int i = gb_pit_index(seat, pit);
    int hand = b[i];
    const int store_before = b[gb_store(seat)];
    b[i] = 0;
    const int skip = gb_store(1 - seat);
    while (hand > 0) {
        i = (i + 1) % GB_SLOTS;
        if (i == skip) continue;
        b[i] += 1;
        hand -= 1;
    }

    GbResult r = {0, 0, 0, 0, 1 - seat};
    r.extra_turn = (i == gb_store(seat));
    const int own = seat == 0 ? (i >= 0 && i < GB_PITS) : (i > GB_PITS && i < 2 * GB_PITS + 1);
    if (!r.extra_turn && own && b[i] == 1 && b[2 * GB_PITS - i] > 0) {
        r.captured = b[i] + b[2 * GB_PITS - i];
        b[gb_store(seat)] += r.captured;
        b[i] = 0;
        b[2 * GB_PITS - i] = 0;
    }
    r.store_gain = (int)b[gb_store(seat)] - store_before;

    if (gb_legal_mask(g, 0) == 0 || gb_legal_mask(g, 1) == 0) {
        for (int s = 0; s < 2; s++) {
            for (int p = 0; p < GB_PITS; p++) {
                int k = gb_pit_index(s, p);
                b[gb_store(s)] += b[k];
                b[k] = 0;
            }
        }
        r.over = 1;
    } else if (r.extra_turn) {
        r.next_turn = seat;
    }
    return r;
}

// Final score difference from `seat`'s view (only meaningful once over).
static inline int gb_margin(const GbBoard* g, int seat) {
    return (int)g->b[gb_store(seat)] - (int)g->b[gb_store(1 - seat)];
}

#endif
