#!/bin/bash
# Full-strength self-play round F1: every seat the live Strategist (3000 passes, 300 worlds, net4
# leaves); train policy + value nets; gate them on paired arena games (set B, 256 deals, 5 players).
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
B=./b27/build/sw7
nice -n 15 $B selfplay games=10000 threads=12 seed=21 iters=3000 worlds=300 net=val/net4.bin hybrid=1 out=sp/f1.bin > sp/genF1.log 2>&1
nice -n 15 ./venv/bin/python b27/train/policy_train.py sp/f1.bin sp/f1 --epochs 20 --hidden 512,256 --value-mix 0.5 --threads 8 --note "full-strength self-play F1 (3000 passes, net4 leaves)" > sp/trainF1.log 2>&1
C="n=5 set=B games=256 threads=4 iters=3000 worlds=1000 hybrid=1 endgame=3"
for job in "f1valT $C net=sp/f1.value.bin opp=tuned" "f1valA $C net=sp/f1.value.bin opp=arch" \
           "f1polT $C net=val/net4.bin policy=sp/f1.policy.bin puct=1 netcands=1 opp=tuned"; do
  set -- $job; name=$1; shift
  nice -n 15 $B arena "$@" out=arena/$name.jsonl > arena/$name.log 2>&1 &
done
wait
nice -n 15 $B arena n=5 set=A games=512 threads=4 me=policy policy=sp/f1.policy.bin out=arena/polF1.jsonl > arena/polF1.log 2>&1
echo done > sp/F1.done
