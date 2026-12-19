#!/bin/bash
# Live timing of sw7 move, xleaf=-1 (live) v -2 (end2), all three expansions + Edifice
cd ~/bg-sw7/xl
B=~/bg-sw7/bx10/build/sw7; N=~/bg-sw7/bx10/nets
mkdir -p tim2
run() { n=$1
  $B xoracle dump n=$n flags=7 edifice=1 games=7 seed=1 out=tim2/pos$n > /dev/null
  for f in tim2/pos$n/*.txt; do for L in -1 -2; do
    s=$(date +%s.%N); $B move nets=$N xleaf=$L < $f > /dev/null 2>&1; e=$(date +%s.%N)
    echo "$(basename $f .txt) $L $(echo "$e - $s" | bc)" >> tim2/t$n.txt
  done; done; }
run 3 & run 5 & run 7 & wait
echo done > tim2/finished
