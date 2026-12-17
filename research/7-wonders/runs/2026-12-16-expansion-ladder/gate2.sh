#!/bin/bash
# M7 gate, second half: the same 15 Oracle-in-Scholar-X cells from 300 to 600 deals each
# (decided at 12:35 CET from the run's speed, ~2 min per 60-deal chunk per cell, so the
# gate can resolve ~5-8 point edges; the verdicts are read at 600). Starts when gate.sh
# has logged "gate finished". Same seed, same build, resumes from the jsonl rows.
set -u
cd ~/bg-sw7/xl
echo 1000 > /proc/self/oom_score_adj
B=~/bg-sw7/bx6/build/sw7; N=~/bg-sw7/xl/gen060.policy.bin; SEED=777; TH=16
log() { echo "$(TZ=Europe/Berlin date '+%F %T %Z') $*" >> gate/progress.log; }
until grep -q "gate finished" gate/progress.log 2>/dev/null; do sleep 60; done
CELLS=("leaders 1 0" "cities 2 0" "armada 4 0" "all 7 0" "all+edifice 7 1")
for upto in 360 420 480 540 600; do
  for c in "${CELLS[@]}"; do read -r s f e <<< "$c"; for n in 3 5 7; do
    nice -n 15 $B xoracle bench n=$n flags=$f edifice=$e pairs=$upto seed=$SEED threads=$TH me=oracle field=scholar \
      net=$N out=gate/oracle-in-scholar-$s-${n}p.jsonl | grep -v '^row' >> gate/oracle-in-scholar-$s-${n}p.txt
    log "oracle-in-scholar $s ${n}p at $upto"
  done; done
done
log "gate2 finished"
