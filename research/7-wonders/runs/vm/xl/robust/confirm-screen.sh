#!/bin/bash
# Stage 7, written 2026-12-17 23:25 CET after the screen, before any confirmation game.
# Screen (seed 907, 100 deals/size, held-out gen030): cands6 17/8, scale8 31/27, puct05 37/44
# pooled up/down. By the pre-registered rule (largest up - down) the pick is cands6 (xcands=6).
# (scale8's margin +2.09 ±1.50 VP is noted but not tested here.)
# CONFIRM: cands6 v live on fresh seed 909, 400 paired deals at 3/5/7, held-out gen030 field;
# primary = pooled win, exact two-sided sign test, p < 0.05. Then the Scholar-field
# no-degradation check on the gate deals (seed 777), base rows = the gate's.
set -u
cd ~/bg-sw7/xl
echo 1000 > /proc/self/oom_score_adj
B=~/bg-sw7/bx10/build/sw7; N=~/bg-sw7/xl/gen060.policy.bin; F=~/bg-sw7/xl/heldout-gen030.policy.bin; TH=15
log() { echo "$(TZ=Europe/Berlin date '+%F %T %Z') $*" >> opp/progress.log; }
mkdir -p conf
for upto in 100 200 300 400; do for n in 3 5 7; do for name in base cands6; do
  extra=""; [ $name = cands6 ] && extra="xcands=6"
  nice -n 15 $B xoracle bench n=$n flags=7 edifice=0 pairs=$upto seed=909 threads=$TH me=oracle field=scholar \
    net=$N fieldnet=$F $extra out=conf/$name-gen030-all-${n}p.jsonl | grep -v '^row' > conf/$name-gen030-all-${n}p.txt
  log "confirm $name ${n}p at $upto"
done; done; done
log "confirm heldout finished"
mkdir -p schc
for upto in 200 400; do for n in 3 5 7; do
  nice -n 15 $B xoracle bench n=$n flags=7 edifice=0 pairs=$upto seed=777 threads=$TH me=oracle field=scholar \
    net=$N xcands=6 out=schc/cands6-scholar-all-${n}p.jsonl | grep -v '^row' > schc/cands6-scholar-all-${n}p.txt
  log "confirm cands6 scholar ${n}p at $upto"
done; done
log "confirm scholar finished"
