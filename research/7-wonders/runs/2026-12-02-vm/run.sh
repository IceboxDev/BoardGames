#!/bin/bash
# usage: run.sh <tag> "<duel args>" ["<duel args>" ...]  — low priority, first to be OOM-killed
echo 1000 > /proc/self/oom_score_adj
tag=$1; shift
for a in "$@"; do
  echo "=== $a" >> logs/$tag.log
  nice -n 15 ./build/sw7 duel $a >> logs/$tag.log 2>&1
done
echo "=== done" >> logs/$tag.log
