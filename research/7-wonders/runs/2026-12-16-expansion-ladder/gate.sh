#!/bin/bash
# M7 expansion ladder gate, run on the research VM from ~/bg-sw7/xl (build bg-sw7/bx6).
#   Oracle (live profile, Scholar-X in the search) in a field of Scholar-X gen060, 15 cells,
#   round-robin in chunks so every cell has the same deal count whenever it is read;
#   beside it, Scholar-X in a field of Mason (the same substitution format, 1 thread);
#   then the old (pre-M7) Oracle on three cells' first 100 deals for a held-out
#   old-v-new comparison. Held-out seed 777 (the pilots used seeds 1 and 99).
# Table: python3 ~/bg-sw7/bx6/train/xladder.py gate oracle-in-scholar scholar-in-mason
set -u
cd ~/bg-sw7/xl
echo 1000 > /proc/self/oom_score_adj
B=~/bg-sw7/bx6/build/sw7; N=~/bg-sw7/xl/gen060.policy.bin; SEED=777; TH=15
mkdir -p gate
log() { echo "$(TZ=Europe/Berlin date '+%F %T %Z') $*" >> gate/progress.log; }
CELLS=("leaders 1 0" "cities 2 0" "armada 4 0" "all 7 0" "all+edifice 7 1")
# Scholar-X v Mason, cheap, on the spare core.
( for c in "${CELLS[@]}"; do read -r s f e <<< "$c"; for n in 3 5 7; do
    nice -n 15 $B xoracle bench n=$n flags=$f edifice=$e pairs=1000 seed=$SEED threads=1 me=scholar field=mason \
      net=$N out=gate/scholar-in-mason-$s-${n}p.jsonl | grep -v '^row' >> gate/scholar-in-mason-$s-${n}p.txt
    log "scholar-in-mason $s ${n}p done"
  done; done ) &
for upto in 60 120 180 240 300; do
  for c in "${CELLS[@]}"; do read -r s f e <<< "$c"; for n in 3 5 7; do
    nice -n 15 $B xoracle bench n=$n flags=$f edifice=$e pairs=$upto seed=$SEED threads=$TH me=oracle field=scholar \
      net=$N out=gate/oracle-in-scholar-$s-${n}p.jsonl | grep -v '^row' >> gate/oracle-in-scholar-$s-${n}p.txt
    log "oracle-in-scholar $s ${n}p at $upto"
  done; done
done
for c in "all 7 0 3" "armada 4 0 5" "all 7 0 5"; do read -r s f e n <<< "$c"
  nice -n 15 $B xoracle bench n=$n flags=$f edifice=$e pairs=100 seed=$SEED threads=$TH me=oracle field=scholar \
    net=$N xold=1 out=gate/oldoracle-in-scholar-$s-${n}p.jsonl | grep -v '^row' >> gate/oldoracle-in-scholar-$s-${n}p.txt
  log "oldoracle-in-scholar $s ${n}p done"
done
wait
log "gate finished"
