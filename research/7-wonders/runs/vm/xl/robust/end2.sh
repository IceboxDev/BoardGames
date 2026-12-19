#!/bin/bash
# Stage 9, pre-registered 2026-12-18 ~09:10 CET before any game of it. Runs after scale8's held-out stage.
# Candidate end2 (xleaf=-2): a search leaf is played on with Scholar-X at every seat to the GAME's end
# and scored by the real final scores, instead of to its Age's end and valued by Mason's evaluation.
# Last tried 2026-12-16 only before PUCT existed (40 deals, arms E/G). Cost: 7p game 213 s v ~120 s
# single-thread on the loaded VM (~1.8x Oracle think time; live 7p median 6.7 s/move -> ~12 s, under 30 s).
# Test directly at confirmation size (no screen), held-out gen030 field, fresh seed 915, 400 paired
# deals at 3/5/7; primary = pooled win, exact two-sided sign test, p < 0.05. Then the Scholar-field
# no-degradation check (seed 777, gate base rows): win and margin not significantly worse.
set -u
cd ~/bg-sw7/xl
echo 1000 > /proc/self/oom_score_adj
B=~/bg-sw7/bx10/build/sw7; N=~/bg-sw7/xl/gen060.policy.bin; F=~/bg-sw7/xl/heldout-gen030.policy.bin; TH=15
log() { echo "$(TZ=Europe/Berlin date '+%F %T %Z') $*" >> opp/progress.log; }
mkdir -p end2
for upto in 100 200 300 400; do for n in 3 5 7; do for name in base end2; do
  extra=""; [ $name = end2 ] && extra="xleaf=-2"
  nice -n 15 $B xoracle bench n=$n flags=7 edifice=0 pairs=$upto seed=915 threads=$TH me=oracle field=scholar \
    net=$N fieldnet=$F $extra out=end2/$name-gen030-all-${n}p.jsonl | grep -v '^row' > end2/$name-gen030-all-${n}p.txt
  log "end2 $name ${n}p at $upto"
done; done; done
log "end2 heldout finished"
mkdir -p schE
for upto in 200 400; do for n in 3 5 7; do
  nice -n 15 $B xoracle bench n=$n flags=7 edifice=0 pairs=$upto seed=777 threads=$TH me=oracle field=scholar \
    net=$N xleaf=-2 out=schE/end2-scholar-all-${n}p.jsonl | grep -v '^row' > schE/end2-scholar-all-${n}p.txt
  log "end2 scholar ${n}p at $upto"
done; done
log "end2 scholar finished"
