#!/bin/bash
# Stage 4 (2026-12-17 ~11:45 CET). p2x (twice the passes) is flat after 160 held-out deals
# (17/17) at twice the time; paused, its rows kept to resume. New candidate, built bg-sw7/bx9:
# the ADAPTIVE opponent model (xadapt=2). Each opponent's past picks that the Oracle can
# reconstruct exactly are checked against Scholar-X; the agreement rate (Beta mean, prior 0.95
# worth 10 moves) is the share of that seat's imagined moves played by Scholar-X, the rest
# sampled from Scholar-X at temperature 1. A seat that plays like the model is modelled as
# before; one that doesn't (a person, an older net) gets a wider model. No seat labels.
# Measured agreement on 2 smoke games: gen060 field 15/16 and 16/16; gen030 field 14/19, 15/18.
# Pre-registered before any game: held-out field gen030, seed 903 (the base rows are bx8's,
# xadapt=0 is bit-identical), 400 paired deals at 3/5/7; primary = pooled win, exact two-sided
# sign test, p < 0.05. Then the no-degradation check in the Scholar field (seed 777 gate deals).
set -u
cd ~/bg-sw7/xl
echo 1000 > /proc/self/oom_score_adj
B=~/bg-sw7/bx9/build/sw7; N=~/bg-sw7/xl/gen060.policy.bin; F=~/bg-sw7/xl/heldout-gen030.policy.bin; TH=15
log() { echo "$(TZ=Europe/Berlin date '+%F %T %Z') $*" >> opp/progress.log; }
for upto in 100 200 300 400; do
  for n in 3 5 7; do for name in base adapt2; do
    extra=""; [ $name = adapt2 ] && extra="xadapt=2"
    nice -n 15 $B xoracle bench n=$n flags=7 edifice=0 pairs=$upto seed=903 threads=$TH me=oracle field=scholar \
      net=$N fieldnet=$F $extra out=held/$name-gen030-all-${n}p.jsonl | grep -v '^row' > held/$name-gen030-all-${n}p.txt
    log "$name gen030 all ${n}p at $upto"
  done; done
done
log "heldout adapt2 finished"
mkdir -p sch
for upto in 200 400; do for n in 3 5 7; do
  nice -n 15 $B xoracle bench n=$n flags=7 edifice=0 pairs=$upto seed=777 threads=$TH me=oracle field=scholar \
    net=$N xadapt=2 out=sch/adapt2-scholar-all-${n}p.jsonl | grep -v '^row' > sch/adapt2-scholar-all-${n}p.txt
  log "adapt2 scholar all ${n}p at $upto"
done; done
log "adapt2 scholar finished"
