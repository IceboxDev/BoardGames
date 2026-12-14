#!/bin/bash
# HD — Fix 1+2+3: nets trained on leaf data (labels = the no-net search play-out), picked on leafbench,
# gated against live net4 at equal iterations, plus netD at 4800 iterations (about nonet@3000 time).
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
until grep -q " done" logs/leaf.log; do sleep 120; done
T="nice -n 15 venv/bin/python b41/train/value_train.py leaf/train.bin"
$T val/netD.bin --epochs 12 --threads 6 --leafbench leaf/bench.bin --select leafbench --test val/test64.bin \
  --note "netD: leaf data (b41 leafdata 100000 seed 1), labels = rollout reward of every-seat-Architect, fast later; scratch" > logs/netD.log 2>&1
$T val/netDf.bin --epochs 8 --threads 6 --lr 3e-4 --init val/net4.bin --leafbench leaf/bench.bin --select leafbench --test val/test64.bin \
  --note "netDf: net4 fine-tuned on leaf data (b41 leafdata 100000 seed 1)" > logs/netDf.log 2>&1
nice -n 15 b41/build/sw7 leafbench leaf/bench.bin val/net4.bin val/netD.bin val/netDf.bin json=leaf/bench-netD.json > logs/leafbench-netD.log 2>&1
H="iters=3000 worlds=1000 hybrid=1 endgame=3"
nice -n 15 venv/bin/python b41/bench/gate.py HD --sw7 b41/build/sw7 --threads 6 \
  --sizes 5,6,7 --opps arch --primary arch --games 512 --block 256 --aa 1 \
  --add netD "$H net=val/netD.bin" \
  --add netDf "$H net=val/netDf.bin" \
  --add netD48 "iters=4800 worlds=1000 hybrid=1 endgame=3 net=val/netD.bin" \
  --note "Fix 1-3: leaf-trained nets vs live net4 at equal iterations; netD48 spends the leaf speed on iterations" > logs/hd.log 2>&1
date -u +"%F %T done" >> logs/hd.log
