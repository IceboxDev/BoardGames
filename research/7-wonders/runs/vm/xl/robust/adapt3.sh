#!/bin/bash
# Stage 5, pre-registered 2026-12-17 15:10 CET, before any adapt3 game. Runs ONLY if adapt2 misses
# its pre-registered test (pooled sign p >= 0.05 at 400 held-out deals per size).
# Candidate adapt3 (build bg-sw7/bx10): as adapt2, but a seat that disagrees with Scholar-X is
# modelled by the greedy move of a randomly drawn earlier/later Scholar-X generation
# (alt-gen010, alt-gen045) instead of Scholar-X at temperature 1. gen030, the held-out field,
# is not among the alternatives.
# Caveat written down in advance: gen010/gen045 share gen030's lineage, so a win here is weaker
# evidence for play against people than adapt2's would be.
# Fresh deals: seed 905 (adapt2's seed 903 deals were seen). 400 paired deals at 3/5/7, base and
# adapt3 on the same deals; primary = pooled win, exact two-sided sign test, p < 0.05.
# Then the Scholar-field no-degradation check on the gate deals (seed 777).
set -u
cd ~/bg-sw7/xl
echo 1000 > /proc/self/oom_score_adj
B=~/bg-sw7/bx10/build/sw7; N=~/bg-sw7/xl/gen060.policy.bin; F=~/bg-sw7/xl/heldout-gen030.policy.bin; TH=15
ALT=$HOME/bg-sw7/xl/alt-gen010.policy.bin,$HOME/bg-sw7/xl/alt-gen045.policy.bin
log() { echo "$(TZ=Europe/Berlin date '+%F %T %Z') $*" >> opp/progress.log; }
mkdir -p held3
for upto in 100 200 300 400; do
  for n in 3 5 7; do for name in base adapt3; do
    extra=""; [ $name = adapt3 ] && extra="xadapt=3 xaltnets=$ALT"
    nice -n 15 $B xoracle bench n=$n flags=7 edifice=0 pairs=$upto seed=905 threads=$TH me=oracle field=scholar \
      net=$N fieldnet=$F $extra out=held3/$name-gen030-all-${n}p.jsonl | grep -v '^row' > held3/$name-gen030-all-${n}p.txt
    log "$name s905 gen030 all ${n}p at $upto"
  done; done
done
log "heldout adapt3 finished"
mkdir -p sch3
for upto in 200 400; do for n in 3 5 7; do
  nice -n 15 $B xoracle bench n=$n flags=7 edifice=0 pairs=$upto seed=777 threads=$TH me=oracle field=scholar \
    net=$N xadapt=3 xaltnets=$ALT out=sch3/adapt3-scholar-all-${n}p.jsonl | grep -v '^row' > sch3/adapt3-scholar-all-${n}p.txt
  log "adapt3 scholar all ${n}p at $upto"
done; done
log "adapt3 scholar finished"
