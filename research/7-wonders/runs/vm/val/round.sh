#!/bin/bash
# usage: round.sh K PREVNET - self-play round K: data from the policy of PREVNET (60%) and
# Architect (40%), train netK, score it on the fixed test set and as a lone policy vs Architects.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
k=$1; prev=$2; B=./b26/build/sw7
# kept: rm -f val/v$((k-1)).bin  (never delete training data)
nice -n 15 $B valdata 80000 val/v$k.bin $k 4 4 $prev > val/gen$k.log 2>&1
nice -n 15 ./venv/bin/python b26/train/value_train.py val/v$k.bin val/net$k.bin --epochs 10 --hidden 512,256 --test val/test64.bin --threads 6 --note "self-play round from $prev" > val/train$k.log 2>&1
nice -n 15 $B valtest val/net$k.bin val/test64.bin > val/net$k.test64.log 2>&1
nice -n 15 $B arena n=5 set=A games=512 threads=4 me=netpol net=val/net$k.bin out=arena/polNet$k.jsonl > arena/polNet$k.log 2>&1
echo done >> val/train$k.log
