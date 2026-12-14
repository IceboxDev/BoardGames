#!/bin/bash
# usage: BIN=path runq.sh <tag> "<duel args>"...  — waits for other duels, then runs at low priority
echo 1000 > /proc/self/oom_score_adj
while pgrep -f "sw7 duel" >/dev/null; do sleep 20; done
tag=$1; shift
for a in "$@"; do
  echo "=== $a" >> logs/$tag.log
  nice -n 15 $BIN duel $a >> logs/$tag.log 2>&1
done
echo "=== done" >> logs/$tag.log
