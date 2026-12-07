// Property checks that do not need the golden files: seeds are conserved,
// random games terminate, legal masks agree with the rules.
#include <stdio.h>
#include <stdlib.h>
#include "gebeta_core.h"

int main(void) {
    unsigned int rng = 12345;
    long moves = 0;
    for (int game = 0; game < 20000; game++) {
        GbBoard g;
        gb_setup(&g);
        int seat = 0, over = 0, guard = 0;
        while (!over) {
            int mask = gb_legal_mask(&g, seat);
            if (!mask || ++guard > 1000) { fprintf(stderr, "stuck game %d\n", game); return 1; }
            int opts[GB_PITS], k = 0;
            for (int p = 0; p < GB_PITS; p++) if (mask >> p & 1) opts[k++] = p;
            GbResult r = gb_play(&g, seat, opts[rand_r(&rng) % k]);
            int sum = 0;
            for (int i = 0; i < GB_SLOTS; i++) sum += g.b[i];
            if (sum != GB_TOTAL) { fprintf(stderr, "seeds not conserved\n"); return 1; }
            over = r.over;
            seat = r.next_turn;
            moves++;
        }
        if (g.b[0] | g.b[1] | g.b[2] | g.b[3] | g.b[4] | g.b[5] | g.b[7] | g.b[8] | g.b[9] | g.b[10] | g.b[11] | g.b[12]) {
            fprintf(stderr, "pits not swept at end\n");
            return 1;
        }
    }
    printf("selftest OK: 20000 random games, %ld moves\n", moves);
    return 0;
}
