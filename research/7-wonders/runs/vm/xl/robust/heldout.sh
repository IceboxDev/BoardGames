#!/bin/bash
# Stage 3, the deciding test (owner, 2026-12-17: "the only metric I care about is the final
# performance against humans, and humans are 100% neither Scholar nor Mason").
# Field = Scholar-X gen030 of run x1 (an earlier generation: a different policy from both the
# Oracle's model, gen060, and Mason). The Oracle still models every opponent as gen060.
# Pre-registered before any game: base (live profile) v mix30 (xoppmason=0.3), seed 903 (unused),
# 3/5/7 seats, all three expansions, 400 paired deals each. Primary metric: pooled win, exact
# two-sided sign test on discordant deals, p < 0.05. Margin and per-size cells are secondary.
# Build bg-sw7/bx8 (bx7 + fieldnet=). Starts when confirm.sh has finished.
set -u
cd ~/bg-sw7/xl
echo 1000 > /proc/self/oom_score_adj
until grep -q "confirm finished" opp/progress.log; do sleep 120; done
B=~/bg-sw7/bx8/build/sw7; N=~/bg-sw7/xl/gen060.policy.bin; F=~/bg-sw7/xl/heldout-gen030.policy.bin; TH=15
log() { echo "$(TZ=Europe/Berlin date '+%F %T %Z') $*" >> opp/progress.log; }
mkdir -p held
for upto in 100 200 300 400; do
  for n in 3 5 7; do for a in "base " "mix30 xoppmason=0.3"; do read -r name extra <<< "$a"
    nice -n 15 $B xoracle bench n=$n flags=7 edifice=0 pairs=$upto seed=903 threads=$TH me=oracle field=scholar \
      net=$N fieldnet=$F $extra out=held/$name-gen030-all-${n}p.jsonl | grep -v '^row' > held/$name-gen030-all-${n}p.txt
    log "$name gen030 all ${n}p at $upto"
  done; done
done
log "heldout finished"
