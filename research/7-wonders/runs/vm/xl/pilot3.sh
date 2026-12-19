#!/bin/bash
cd ~/bg-sw7/xl; mkdir -p p3
B=~/bg-sw7/bx5/build/sw7; N=~/bg-sw7/xl/gen060.policy.bin
for f in p2/P-*.jsonl p2/D-*.jsonl p2/K-*.jsonl; do cp -n $f p3/; done
run() { local name=$1; shift
  ( echo 1000 > /proc/self/oom_score_adj
    for cell in "all 7 0 3" "armada 4 0 5" "all 7 0 5" "all+edifice 7 1 7"; do read -r s f e n <<< "$cell"
      nice -n 15 $B xoracle bench n=$n flags=$f edifice=$e pairs=40 seed=1 threads=4 me=oracle field=scholar net=$N out=p3/$name-$s-${n}p.jsonl "$@" | grep -v '^row' >> p3/$name-$s-${n}p.txt
    done ) &
}
D="xopp=1 xme=1 xcands=4 xleaf=-1"
run P $D xpuct=1
run Q $D xpuct=1 cands=4 tcands=4
run R $D xpuct=2
run S $D xpuct=1 cands=3 tcands=3 xcands=6
wait
