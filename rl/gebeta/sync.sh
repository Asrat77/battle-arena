#!/bin/bash
# Copies the env into a PufferLib checkout and checks that it compiles.
#   ./sync.sh /path/to/PufferLib        # copy + build env_smoke (no GPU needed)
# Training itself (./build.sh gebeta in the checkout) is the P2 task.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
pl="${1:?usage: sync.sh /path/to/PufferLib}"
want="$(grep '^commit=' "$here/PUFFERLIB_VERSION" | cut -d= -f2)"
have="$(git -C "$pl" rev-parse HEAD)"
[ "$want" = "$have" ] || echo "WARNING: PufferLib is at $have, env targets $want" >&2
mkdir -p "$pl/ocean/gebeta"
cp "$here/gebeta.h" "$here/gebeta_core.h" "$pl/ocean/gebeta/"
cp "$here/gebeta.ini" "$pl/config/gebeta.ini"
cd "$pl"
[ -d raylib-5.5_linux_amd64 ] || ./build.sh gebeta --cpu >/dev/null 2>&1 || true  # fetches raylib headers
${CC:-clang} -O2 -I ocean/gebeta -I src -I raylib-5.5_linux_amd64/include -I vendor \
  -Wno-unused-function -o "$here/env_smoke" "$here/env_smoke.c"
"$here/env_smoke"
