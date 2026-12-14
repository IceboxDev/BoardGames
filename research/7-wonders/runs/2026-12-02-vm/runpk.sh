#!/bin/bash
# usage: runpk.sh <tag> <peek> "<duel args>"...
echo 1000 > /proc/self/oom_score_adj
tag=$1; pk=$2; shift 2
for a in "$@"; do
  echo "=== peek=$pk $a" >> logs/$tag.log
  SW7_PEEK=$pk nice -n 15 ./b5/build/sw7 duel $a >> logs/$tag.log 2>&1
done
echo "=== done" >> logs/$tag.log
