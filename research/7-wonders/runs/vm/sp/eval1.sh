#!/bin/bash
# Evaluate search self-play round 1 (sp/r1.policy.bin, sp/r1.value.bin) once training is done.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
until grep -q "^done" sp/train1.log 2>/dev/null; do sleep 60; done
B=./b26/build/sw7; P=sp/r1.policy.bin; V=sp/r1.value.bin
nice -n 15 $B arena n=5 set=A games=512 threads=4 me=policy policy=$P out=arena/polR1.jsonl > arena/polR1.log 2>&1
C="n=5 set=A games=128 threads=3 iters=3000 worlds=1000 hybrid=1 endgame=3"
for job in "r1puctA $C net=val/net4.bin policy=$P puct=1 netcands=1 opp=arch" \
           "r1puctT $C net=val/net4.bin policy=$P puct=1 netcands=1 opp=tuned" \
           "r1oppT $C net=val/net4.bin policy=$P oppmodel=3 opp=tuned" \
           "r1valA $C net=$V opp=arch"; do
  set -- $job; name=$1; shift
  nice -n 15 $B arena "$@" out=arena/$name.jsonl > arena/$name.log 2>&1 &
done
wait
echo done > sp/eval1.done
