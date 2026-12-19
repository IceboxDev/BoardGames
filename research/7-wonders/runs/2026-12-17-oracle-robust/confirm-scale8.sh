#!/bin/bash
# Stage 8, written 2026-12-18 07:56 CET before any game of it.
# cands6 FAILED its confirmation (seed 909, 1200 held-out deals: 53/42, sign p 0.30; margin -0.04).
# Next lead from the same screen (seed 907): scale8 (xscale=8) moved the point margin
# +2.09 ±1.50 VP (paired t p 0.006; 3 arms screened, Bonferroni ~0.02) with wins 31/27.
# CONFIRM scale8 v live on fresh seed 911, 400 paired deals at 3/5/7, held-out gen030 field.
# Primary = pooled paired margin difference (my score minus the best other), two-sided t test,
# p < 0.05, positive. Guard: pooled win sign test not significantly worse (p >= 0.05 or up > down).
# Then the Scholar-field no-degradation check on the gate deals (seed 777): neither win nor margin
# significantly worse.
set -u
cd ~/bg-sw7/xl
echo 1000 > /proc/self/oom_score_adj
B=~/bg-sw7/bx10/build/sw7; N=~/bg-sw7/xl/gen060.policy.bin; F=~/bg-sw7/xl/heldout-gen030.policy.bin; TH=15
log() { echo "$(TZ=Europe/Berlin date '+%F %T %Z') $*" >> opp/progress.log; }
mkdir -p conf8
for upto in 100 200 300 400; do for n in 3 5 7; do for name in base scale8; do
  extra=""; [ $name = scale8 ] && extra="xscale=8"
  nice -n 15 $B xoracle bench n=$n flags=7 edifice=0 pairs=$upto seed=911 threads=$TH me=oracle field=scholar \
    net=$N fieldnet=$F $extra out=conf8/$name-gen030-all-${n}p.jsonl | grep -v '^row' > conf8/$name-gen030-all-${n}p.txt
  log "confirm8 $name ${n}p at $upto"
done; done; done
log "confirm8 heldout finished"
mkdir -p sch8
for upto in 200 400; do for n in 3 5 7; do
  nice -n 15 $B xoracle bench n=$n flags=7 edifice=0 pairs=$upto seed=777 threads=$TH me=oracle field=scholar \
    net=$N xscale=8 out=sch8/scale8-scholar-all-${n}p.jsonl | grep -v '^row' > sch8/scale8-scholar-all-${n}p.txt
  log "confirm8 scale8 scholar ${n}p at $upto"
done; done
log "confirm8 scholar finished"
