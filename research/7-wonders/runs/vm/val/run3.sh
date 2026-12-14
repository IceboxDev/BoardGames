#!/bin/bash
# v3 = v2 data recipe (same features, labels game + 4 play-outs, 80k games), new
# trainer (split by game, best epoch kept); plus the fixed test set every net is scored on.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
nice -n 15 ./b19/build/sw7 valdata 600 val/test64.bin 777 4 64 > val/test64.log 2>&1
nice -n 15 ./b19/build/sw7 valtest val/net2.bin val/test64.bin > val/net2.test64.log 2>&1
rm -f val/v2.bin
nice -n 15 ./b19/build/sw7 valdata 80000 val/v3.bin 2 4 4 > val/gen3.log 2>&1
nice -n 15 ./venv/bin/python b19/train/value_train.py val/v3.bin val/net3.bin --epochs 10 --hidden 512,256 --test val/test64.bin --note "v3: v2 recipe, split by game, best epoch" > val/train3.log 2>&1
nice -n 15 ./b19/build/sw7 valtest val/net3.bin val/test64.bin > val/net3.test64.log 2>&1
echo done >> val/train3.log
