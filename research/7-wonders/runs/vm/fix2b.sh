#!/bin/bash
# Fix 2b — "impossible even with full information?" revisited: the deals the
# plain search never won with peek=1 (H3W: 6p 131; 7p 24,147,214,258,273,293),
# replayed with peek=1 and my seat following each plan (30k passes, as H3W).
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
until grep -q " done$" logs/fix2.log; do sleep 60; done
B=b36/build/sw7
C="set=G-H2 opp=arch iters=30000 worlds=16 hybrid=1 endgame=3 net=val/net4.bin peek=1 games=999 diag=0"
for p in sci sci3 mil civ wonder deny tuned6 tuned7; do
  nice -n 15 $B arena n=6 $C threads=1 only=131 self=$p out=arena/plan/peek1-$p-n6.jsonl | tail -1 &
  nice -n 15 $B arena n=7 $C threads=6 only=24,147,214,258,273,293 self=$p out=arena/plan/peek1-$p-n7.jsonl | tail -1
  wait
done
date -u +"%F %T done"
