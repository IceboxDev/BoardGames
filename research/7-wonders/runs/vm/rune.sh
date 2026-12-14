#!/bin/bash
# usage: [env…] rune.sh <tag> <bin> "<duel args>"...
echo 1000 > /proc/self/oom_score_adj
tag=$1; bin=$2; shift 2
for a in "$@"; do
  echo "=== $a $SW7_SELFX" >> logs/$tag.log
  nice -n 15 $bin duel $a >> logs/$tag.log 2>&1
done
echo '=== done' >> logs/$tag.log
