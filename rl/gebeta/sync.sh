#!/bin/bash
# Copies the env into a PufferLib checkout and checks that it compiles and plays
# (a masked random agent, scripted and self-play modes). No GPU needed.
#   ./sync.sh /path/to/PufferLib
# run.sh calls this with --no-smoke to only copy files.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
smoke=1
if [ "${1:-}" = "--no-smoke" ]; then smoke=0; shift; fi
pl="${1:?usage: sync.sh [--no-smoke] /path/to/PufferLib}"
want="$(grep '^commit=' "$here/PUFFERLIB_VERSION" | cut -d= -f2)"
have="$(git -C "$pl" rev-parse HEAD)"
[ "$want" = "$have" ] || echo "WARNING: PufferLib is at $have, env targets $want" >&2
mkdir -p "$pl/ocean/gebeta"
cp "$here/gebeta.h" "$here/gebeta_core.h" "$here/gebeta_search.h" "$pl/ocean/gebeta/"
cp "$here/gebeta.ini" "$pl/config/gebeta.ini"
[ "$smoke" = 1 ] || exit 0
cd "$pl"
[ -d raylib-5.5_linux_amd64 ] || ./build.sh gebeta --cpu >/dev/null 2>&1 || true  # fetches raylib headers
${CC:-clang} -O2 -I ocean/gebeta -I src -I raylib-5.5_linux_amd64/include -I vendor \
  -Wno-unused-function -o "$here/env_smoke" "$here/env_smoke.c"
"$here/env_smoke"
