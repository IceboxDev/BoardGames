#!/bin/bash
# H3W: are the deals lost with full information (H3C peek=1) winnable at all? Against
# deterministic Architects with the true state the game is single-agent planning: replay
# each lost deal with peek=1 and 33x the search. Waits for H3C and the inference bench.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
until grep -q "start H3S" logs/h3.log; do sleep 60; done
while pgrep -f "inferbench" > /dev/null; do sleep 60; done
mkdir -p arena/h3w
for n in 6 7; do
  lost=$(python3 -c "
import json,glob
idx=[]
for f in sorted(glob.glob(\"gate/peek1/*-G-H2-n$n-arch-b*x128.jsonl\")):
    for l in open(f):
        r=json.loads(l)
        if r[\"type\"]==\"game\" and not r[\"win\"]: idx.append(r[\"index\"])
print(\",\".join(map(str,sorted(idx))))")
  date -u +"%F %T n=$n lost under peek=1: $lost"
  for it in 30000 100000; do
    nice -n 19 b33/build/sw7 arena n=$n set=G-H2 opp=arch threads=3 iters=$it worlds=16 hybrid=1 endgame=3 net=val/net4.bin peek=1 only=$lost games=999 out=arena/h3w/peek1-it$it-n$n.jsonl | tail -2
  done
done
date -u +"%F %T done"
