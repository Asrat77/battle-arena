// Checks gebeta_search.h against fixtures/search.txt, recorded from the
// TypeScript alpha-beta (npx tsx rl/gebeta/genSearchFixture.ts). Every root
// score must match, which covers move order, evaluation and the node budget.
#include <stdio.h>
#include <stdlib.h>
#include "gebeta_search.h"

static unsigned int rnd(void* ctx) { return rand_r((unsigned int*)ctx); }

int main(int argc, char** argv) {
    const char* path = argc > 1 ? argv[1] : "fixtures/search.txt";
    FILE* f = fopen(path, "r");
    if (!f) { fprintf(stderr, "cannot open %s\n", path); return 2; }
    char line[1024];
    long lines = 0, moves = 0;
    while (fgets(line, sizeof line, f)) {
        lines++;
        int seat, depth, off = 0, used;
        long nodes;
        GbBoard g;
        if (sscanf(line, "%d %d %ld%n", &seat, &depth, &nodes, &used) != 3) { fprintf(stderr, "line %ld: bad header\n", lines); return 1; }
        off = used;
        for (int i = 0; i < GB_SLOTS; i++) {
            int v;
            if (sscanf(line + off, "%d%n", &v, &used) != 1) { fprintf(stderr, "line %ld: bad board\n", lines); return 1; }
            g.b[i] = (uint8_t)v;
            off += used;
        }
        const char* bar = strchr(line + off, '|');
        if (!bar) { fprintf(stderr, "line %ld: no bar\n", lines); return 1; }
        int scores[GB_PITS];
        int mask = gbs_score_moves(&g, seat, depth, nodes, scores);
        int seen = 0;
        off = (int)(bar - line) + 1;
        int pit, score;
        while (sscanf(line + off, " %d:%d%n", &pit, &score, &used) == 2) {
            off += used;
            if (!((mask >> pit) & 1) || scores[pit] != score) {
                fprintf(stderr, "line %ld: pit %d expected %d got %d\n", lines, pit, score, scores[pit]);
                return 1;
            }
            seen |= 1 << pit;
            moves++;
        }
        if (seen != mask) { fprintf(stderr, "line %ld: legal move sets differ\n", lines); return 1; }
    }
    fclose(f);
    // chooseMove sanity: always legal, forced move honoured.
    unsigned int seed = 3;
    GbBoard g;
    gb_setup(&g);
    int seat = 0, plies = 0;
    while (plies < 500) {
        int pit = gbs_choose(&g, seat, 2, 5000, 0.2f, rnd, &seed);
        if (!gb_legal(&g, seat, pit)) { fprintf(stderr, "illegal choice\n"); return 1; }
        GbResult r = gb_play(&g, seat, pit);
        if (r.over) break;
        seat = r.next_turn;
        plies++;
    }
    printf("search ok: %ld positions, %ld move scores match the TypeScript bot\n", lines, moves);
    return 0;
}
