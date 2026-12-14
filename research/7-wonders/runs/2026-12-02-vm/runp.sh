#!/bin/bash
echo 1000 > /proc/self/oom_score_adj
tag=$1; shift
for a in "$@"; do
  echo "=== $a" >> logs/$tag.log
  SW7_PEEK=1 nice -n 15 ./b4/build/sw7 duel $a >> logs/$tag.log 2>&1
done
echo "=== done" >> logs/$tag.log
