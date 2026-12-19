#!/bin/bash
# Oracle opponent-model robustness (2026-12-17): the live expansion profile against arms that
# model unknown opponents less rigidly, in a field the Oracle does NOT model (Mason; the Oracle
# still assumes Scholar-X), paired by deal (same seed, same seats). Build bg-sw7/bx7.
#   base   = live profile (greedy Scholar-X for every other seat)
#   t05    = opponents sampled from Scholar-X at temperature 0.5   (xopptau=0.5)
#   t10    = ... at temperature 1.0                                  (xopptau=1)
#   mix30  = each opponent move Mason's with p 0.3, else greedy net  (xoppmason=0.3)
# Round-robin in chunks so every cell has the same deal count whenever it is read.
set -u
cd ~/bg-sw7/xl
echo 1000 > /proc/self/oom_score_adj
B=~/bg-sw7/bx7/build/sw7; N=~/bg-sw7/xl/gen060.policy.bin; SEED=901; TH=15
mkdir -p opp
log() { echo "$(TZ=Europe/Berlin date '+%F %T %Z') $*" >> opp/progress.log; }
ARMS=("base " "t05 xopptau=0.5" "t10 xopptau=1" "mix30 xoppmason=0.3")
for upto in ${UPTO:-50 100 150 200 300 400}; do
  for n in 3 5 7; do for a in "${ARMS[@]}"; do read -r name extra <<< "$a"
    nice -n 15 $B xoracle bench n=$n flags=7 edifice=0 pairs=$upto seed=$SEED threads=$TH me=oracle field=mason \
      net=$N $extra out=opp/$name-mason-all-${n}p.jsonl | grep -v '^row' > opp/$name-mason-all-${n}p.txt
    log "$name mason all ${n}p at $upto"
  done; done
done
log "arms finished"
