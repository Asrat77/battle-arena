#!/usr/bin/env bash
# One-command Gebeta training on a machine with an Nvidia GPU (Linux or WSL2 Ubuntu).
#
#   ./run.sh check              only check this computer (GPU, CUDA, tools) and say what is missing
#   ./run.sh smoke              ~30 minute test run: setup + build + short training + score
#   ./run.sh full [--hours N]   the real run (default 8 hours, i.e. overnight) + score
#   add --selfplay              (smoke/full) train against copies of itself instead of the scripted bots
#
# Everything lands in ~/gebeta-rl (override with GEBETA_WORK=/some/dir). Results for
# each run are in ~/gebeta-rl/out/<mode>-<time>/ and packed as a .tar.gz next to it.
# Press Ctrl-C once to stop training early: the run still scores what it has saved.
# See RUN.md for the plain-language instructions.
set -uo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
work="${GEBETA_WORK:-$HOME/gebeta-rl}"
pl="${PUFFERLIB_DIR:-$work/PufferLib}"
mode="${1:-}"; shift || true
hours=""; selfplay=0
while [ $# -gt 0 ]; do
  case "$1" in
    --hours) hours="${2:-}"; shift ;;
    --selfplay) selfplay=1 ;;
    *) echo "Unknown option: $1"; exit 2 ;;
  esac
  shift
done
case "$mode" in check|smoke|full) ;; *) sed -n 2,11p "$0" | sed 's/^# \{0,1\}//'; exit 2 ;; esac

bold() { printf '\033[1m%s\033[0m\n' "$*"; }
say() { printf '%s\n' "$*"; }
ts() { date '+%H:%M:%S'; }

# ---------------------------------------------------------------- 1. check
problems=()
fix() { problems+=("$1"); }

check_machine() {
  bold "== Checking this computer =="
  [ "$(uname -s)" = Linux ] || fix "This must run on Linux or WSL2 (Ubuntu). Open the Ubuntu app, not PowerShell."
  if grep -qi microsoft /proc/version 2>/dev/null; then say "  environment: WSL2 (Windows)"; else say "  environment: Linux"; fi

  if [ "${GEBETA_SKIP_GPU:-0}" = 1 ]; then
    say "  GPU check skipped (GEBETA_SKIP_GPU=1, testing only)"
  elif command -v nvidia-smi >/dev/null 2>&1 && nvidia-smi -L >/dev/null 2>&1; then
    gpu="$(nvidia-smi --query-gpu=name,memory.total,driver_version,compute_cap --format=csv,noheader | head -1)"
    say "  GPU: $gpu"
    cap="$(printf '%s' "$gpu" | awk -F', ' '{print $4}' | tr -d '. ')"
    [ -n "$cap" ] && export NVCC_ARCH="sm_$cap"
  else
    fix "nvidia-smi does not work here, so the GPU is not visible. On Windows: install the latest Nvidia driver (nvidia.com/drivers or GeForce Experience), restart, then run 'wsl --update' in PowerShell and reopen Ubuntu. Do NOT install a Linux Nvidia driver inside Ubuntu."
  fi

  for t in git curl unzip tar clang make; do
    command -v "$t" >/dev/null 2>&1 || fix "Missing '$t'. Install the basics with: sudo apt update && sudo apt install -y build-essential clang git curl unzip ccache libomp-dev libgl1-mesa-dev"
  done

  if [ "${GEBETA_SKIP_GPU:-0}" != 1 ]; then
  if [ -z "${CUDA_HOME:-}" ]; then
    if command -v nvcc >/dev/null 2>&1; then CUDA_HOME="$(dirname "$(dirname "$(command -v nvcc)")")"
    elif [ -x /usr/local/cuda/bin/nvcc ]; then CUDA_HOME=/usr/local/cuda
    fi
  fi
  if [ -n "${CUDA_HOME:-}" ] && [ -x "$CUDA_HOME/bin/nvcc" ]; then
    export CUDA_HOME PATH="$CUDA_HOME/bin:$PATH"
    say "  CUDA toolkit: $(nvcc --version | tail -1) ($CUDA_HOME)"
  else
    fix "CUDA toolkit (nvcc) not found. In Ubuntu on WSL2 install it from Nvidia's WSL repo (NOT the plain 'nvidia-cuda-toolkit' package): https://developer.nvidia.com/cuda-downloads -> Linux -> x86_64 -> WSL-Ubuntu -> deb (network). Then: export PATH=/usr/local/cuda/bin:\$PATH"
  fi

  if ! { [ -f /usr/include/nccl.h ] || [ -f "${CUDA_HOME:-/usr/local/cuda}/include/nccl.h" ]; }; then
    fix "NCCL headers missing (PufferLib links it). After the CUDA repo is added: sudo apt install -y libnccl2 libnccl-dev"
  fi
  if ! ldconfig -p 2>/dev/null | grep -q 'libomp'; then
    fix "OpenMP library missing: sudo apt install -y libomp-dev libomp5"
  fi
  fi

  free_gb="$(df -Pk "$HOME" | awk 'NR==2 {print int($4/1048576)}')"
  say "  free disk: ${free_gb} GB"
  [ "${free_gb:-0}" -ge 8 ] || fix "Less than 8 GB free disk space."

  # WSL2 keeps the GPU driver libraries here; the linker needs to see them.
  extra="/usr/lib/wsl/lib"
  [ -d "${CUDA_HOME:-/nonexistent}/lib64/stubs" ] && extra="$extra:$CUDA_HOME/lib64/stubs"
  export LIBRARY_PATH="$extra${LIBRARY_PATH:+:$LIBRARY_PATH}"
  export LD_LIBRARY_PATH="/usr/lib/wsl/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"

  if [ ${#problems[@]} -gt 0 ]; then
    echo
    bold "Not ready. Fix these, then run the same command again:"
    local i=1
    for p in "${problems[@]}"; do echo "  $i. $p"; i=$((i + 1)); done
    return 1
  fi
  bold "  All checks passed."
}

check_machine || exit 1
[ "$mode" = check ] && exit 0

# ---------------------------------------------------------------- 2. set up PufferLib and build
want="$(grep '^commit=' "$here/PUFFERLIB_VERSION" | cut -d= -f2)"
repo="$(grep '^repo=' "$here/PUFFERLIB_VERSION" | cut -d= -f2)"
mkdir -p "$work/out"
stamp="$(date +%Y%m%d-%H%M%S)"
out="$work/out/$mode-$stamp"
mkdir -p "$out"
exec > >(tee -a "$out/run.log") 2>&1

bold "== Setting up PufferLib (pinned $want) =="
if [ ! -d "$pl/.git" ]; then
  git clone "$repo" "$pl" || { echo "Could not download PufferLib. Check the internet connection."; exit 1; }
fi
if [ "$(git -C "$pl" rev-parse HEAD)" != "$want" ]; then
  git -C "$pl" fetch -q origin "$want" 2>/dev/null || git -C "$pl" fetch -q origin
  git -C "$pl" checkout -q "$want" || { echo "Could not switch PufferLib to $want."; exit 1; }
fi

say "  testing the game code on the CPU first (takes a few seconds)..."
if ! CC=clang "$here/sync.sh" "$pl" >"$out/env-smoke.log" 2>&1; then
  echo "The game code failed its quick test. Last lines:"; tail -15 "$out/env-smoke.log"; exit 1
fi
tail -1 "$out/env-smoke.log" | sed 's/^/  /'

bold "== Building the trainer for your GPU (first time: 5-15 minutes, mostly waiting) =="
if ! (cd "$pl" && ./build.sh gebeta) >"$out/build.log" 2>&1; then
  echo "The build failed. Last lines of $out/build.log:"; tail -25 "$out/build.log"
  echo; echo "Send that log file back; it shows what is missing."
  exit 1
fi
[ -x "$pl/puffer" ] || { echo "Build finished but $pl/puffer is missing."; exit 1; }
say "  built OK."

# ---------------------------------------------------------------- 3. train
if [ "$mode" = smoke ]; then secs="${GEBETA_SECS:-1800}"; steps=2000000000
else
  h="${hours:-8}"
  secs=$(awk -v h="$h" 'BEGIN {printf "%d", h * 3600}')
  steps=1500000000
  if [ -f "$work/sps" ]; then
    # Plan the learning-rate schedule around the speed measured on this machine.
    steps=$(awk -v s="$(cat "$work/sps")" -v t="$secs" 'BEGIN {printf "%d", s * t * 0.92}')
  fi
fi
extra_args=()
[ "$selfplay" = 1 ] && extra_args+=(--env.num_agents=2)
ckdir="$pl/checkpoints/gebeta"
rm -rf "$ckdir"

bold "== Training ($mode, up to $((secs / 60)) minutes$([ "$selfplay" = 1 ] && echo ', self-play')) =="
say "  Keep the laptop plugged in and awake. Press Ctrl-C once to stop early and score what is saved."
start=$(date +%s)
(cd "$pl" && exec ./puffer train --headless --train.total_timesteps="$steps" --base.checkpoint_interval=50 "${extra_args[@]}") \
  >"$out/train.log" 2>&1 &
tpid=$!
stopping=0
on_int() { stopping=1; echo; echo "[$(ts)] Stopping training early..."; kill -TERM "$tpid" 2>/dev/null; }
trap on_int INT

latest_ckpt() { find "$ckdir" -name '*.bin' -printf '%T@ %p\n' 2>/dev/null | sort -n | tail -1 | cut -d' ' -f2-; }
ckpt_step() { local b; b="$(basename "$1" .bin)"; echo $((10#$b)); }

last_report=0
while kill -0 "$tpid" 2>/dev/null; do
  sleep 5
  now=$(date +%s); el=$((now - start))
  if [ "$el" -ge "$secs" ] && [ "$stopping" = 0 ]; then
    stopping=1; echo "[$(ts)] Time limit reached, stopping."; kill -TERM "$tpid" 2>/dev/null
  fi
  if [ "$el" -ge $((secs + 120)) ]; then kill -KILL "$tpid" 2>/dev/null; fi
  if [ $((now - last_report)) -ge 60 ]; then
    last_report=$now
    c="$(latest_ckpt)"
    if [ -n "$c" ]; then
      s="$(ckpt_step "$c")"
      printf '[%s] %3d min | %s steps played | ~%s steps/sec | %s checkpoints saved\n' "$(ts)" $((el / 60)) \
        "$(awk -v s="$s" 'BEGIN {printf "%.1fM", s / 1e6}')" "$(awk -v s="$s" -v t="$el" 'BEGIN {printf "%d", s / t}')" \
        "$(find "$ckdir" -name '*.bin' | wc -l)"
    else
      printf '[%s] %3d min | starting up, no checkpoint yet\n' "$(ts)" $((el / 60))
      if [ "$el" -ge 900 ]; then echo "  No checkpoint after 15 minutes. Something is wrong; last lines of train.log:"; tail -10 "$out/train.log"; fi
    fi
  fi
done
wait "$tpid" 2>/dev/null; trc=$?
trap - INT
end=$(date +%s)

ck="$(latest_ckpt)"
if [ -z "$ck" ]; then
  echo "Training produced no checkpoint (exit code $trc). Last lines of $out/train.log:"
  tail -30 "$out/train.log"
  exit 1
fi
step="$(ckpt_step "$ck")"
sps=$(awk -v s="$step" -v t=$((end - start)) 'BEGIN {printf "%d", s / (t > 0 ? t : 1)}')
echo "$sps" > "$work/sps"
say "  training stopped after $(( (end - start) / 60 )) min: $((step / 1000000))M steps, about $sps steps/sec (exit code $trc)."
cp "$ck" "$out/gebeta-latest.bin"

# ---------------------------------------------------------------- 4. score
bold "== Scoring the trained player (it plays thousands of games) =="
declare -A score
for opp in random:1:0:0 greedy:0:1:0 easy:0:0:1; do
  IFS=: read -r name pr pg pe <<<"$opp"
  line="$( (cd "$pl" && timeout 900 ./puffer eval "$ck" --headless --env.num_agents=1 --env.p_random=$pr --env.p_greedy=$pg --env.p_easy=$pe --base.eval_episodes=4000 2>&1) | grep -a 'CUDA_EVAL' | tail -1)"
  perf="$(printf '%s' "$line" | sed -n 's/.*perf=\([-0-9.]*\).*/\1/p')"
  score[$name]="${perf:-failed}"
  printf '  vs %-7s win rate: %s\n' "$name" "${score[$name]}"
done

{
  echo "Gebeta training result - $(date)"
  echo "mode: $mode$([ "$selfplay" = 1 ] && echo ' (self-play)')"
  echo "PufferLib commit: $(git -C "$pl" rev-parse HEAD)"
  echo "repo commit: $(git -C "$here" rev-parse --short HEAD 2>/dev/null || echo unknown)"
  echo "GPU: $(nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader 2>/dev/null | head -1)"
  echo "training: $(( (end - start) / 60 )) minutes, $step steps, about $sps steps/sec"
  echo "checkpoint: gebeta-latest.bin (from $(basename "$ck"))"
  echo "win rate of the trained player (draw counts half; 0.5 = even, 1.0 = always wins):"
  echo "  vs random   ${score[random]}"
  echo "  vs greedy   ${score[greedy]}"
  echo "  vs easy bot ${score[easy]}"
} | tee "$out/results.txt"
cp "$pl/config/gebeta.ini" "$out/gebeta.ini"
tar -czf "$work/out/$(basename "$out").tar.gz" -C "$work/out" "$(basename "$out")"

echo
bold "Done. Send back this file: $work/out/$(basename "$out").tar.gz"
[ "$mode" = smoke ] && say "If the numbers above look sensible (win rate vs random above 0.9), start the overnight run:  ./run.sh full"
exit 0
