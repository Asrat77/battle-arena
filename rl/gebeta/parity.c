// Replays Gebeta golden transitions (JSON Lines from `npm run parity:generate`)
// through gebeta_core.h and fails on the first mismatch.
//   ./parity file.jsonl [more.jsonl ...]
// Format: engine/parity/PARITY.md. No JSON library: the keys and their order
// are fixed, so each line is scanned for the key it needs.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "gebeta_core.h"

static const char* find_key(const char* line, const char* key) {
    char pat[32];
    snprintf(pat, sizeof pat, "\"%s\":", key);
    const char* p = strstr(line, pat);
    return p ? p + strlen(pat) : NULL;
}

static int read_board(const char* line, const char* key, uint8_t out[GB_SLOTS]) {
    const char* p = find_key(line, key);
    if (!p || *p != '[') return 0;
    p++;
    for (int i = 0; i < GB_SLOTS; i++) {
        char* end;
        long v = strtol(p, &end, 10);
        if (end == p || v < 0 || v > GB_TOTAL) return 0;
        out[i] = (uint8_t)v;
        p = end;
        if (*p == ',' || *p == ']') p++;
    }
    return 1;
}

static int read_int(const char* line, const char* key, int* out) {
    const char* p = find_key(line, key);
    if (!p) return 0;
    *out = (int)strtol(p, NULL, 10);
    return 1;
}

static int read_bool(const char* line, const char* key, int* out) {
    const char* p = find_key(line, key);
    if (!p) return 0;
    *out = strncmp(p, "true", 4) == 0;
    return 1;
}

static int run_file(const char* path, long* total) {
    FILE* f = fopen(path, "r");
    if (!f) {
        fprintf(stderr, "cannot open %s\n", path);
        return 1;
    }
    char* line = NULL;
    size_t cap = 0;
    long n = 0;
    int failed = 0;
    while (getline(&line, &cap, f) > 0) {
        n++;
        GbBoard g, want;
        int seat, pit, turn, over, extra, captured;
        if (!read_board(line, "board", g.b) || !read_board(line, "after", want.b) ||
            !read_int(line, "seat", &seat) || !read_int(line, "pit", &pit) ||
            !read_int(line, "turn", &turn) || !read_bool(line, "over", &over) ||
            !read_bool(line, "extraTurn", &extra) || !read_int(line, "captured", &captured)) {
            fprintf(stderr, "%s:%ld: cannot parse line\n", path, n);
            failed = 1;
            break;
        }
        int total_seeds = 0;
        for (int i = 0; i < GB_SLOTS; i++) total_seeds += g.b[i];
        if (!gb_legal(&g, seat, pit)) {
            fprintf(stderr, "%s:%ld: golden move is not legal in C\n", path, n);
            failed = 1;
            break;
        }
        GbResult r = gb_play(&g, seat, pit);
        const char* bad = NULL;
        if (memcmp(g.b, want.b, GB_SLOTS) != 0) bad = "board";
        else if (r.over != over) bad = "over";
        else if (r.extra_turn != extra) bad = "extraTurn";
        else if (r.captured != captured) bad = "captured";
        else if (!over && r.next_turn != turn) bad = "turn";
        if (bad) {
            fprintf(stderr, "%s:%ld: mismatch in %s\n  line: %s", path, n, bad, line);
            failed = 1;
            break;
        }
    }
    free(line);
    fclose(f);
    if (!failed) printf("%s: %ld moves match\n", path, n);
    *total += n;
    return failed;
}

int main(int argc, char** argv) {
    if (argc < 2) {
        fprintf(stderr, "usage: %s golden.jsonl [...]\n", argv[0]);
        return 2;
    }
    long total = 0;
    for (int i = 1; i < argc; i++) {
        if (run_file(argv[i], &total)) return 1;
    }
    printf("OK: %ld moves, 0 mismatches\n", total);
    return 0;
}
