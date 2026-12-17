#!/usr/bin/env bash
# Mason (expansion evaluation) vs the stand-in, 100 deals (200 games) per cell, seeds 10001+.
# One cell at a time under the shared lock, nice 15. Rows: research/7-wonders/data/mason-expansions/.
set -u
ROOT=/var/home/mantas/Documents/Projects/Personal/BoardGames
LOCK=${LOCK:-/tmp/claude-1000/s/910553462373/scratchpad/heavy.lock}
OUT=$ROOT/research/7-wonders/data/mason-expansions
SUM=$ROOT/research/7-wonders/runs/2026-12-15-mason-expansions/results.txt
cd "$ROOT/packages/core"
for cell in "$@"; do
  set -- $cell
  setup=$1; n=$2; deals=${3:-100}; a=${4:-mason}; b=${5:-standin}
  flock "$LOCK" nice -n 15 pnpm exec tsx src/games/7-wonders/ai/heuristic/expansion-bench.ts \
    --setup "$setup" --players "$n" --deals "$deals" --seed 10001 --a "$a" --b "$b" \
    --out "$OUT/$a-$b-$setup-${n}p.jsonl" 2>&1 | grep -E "vs|Error" >> "$SUM"
done
