#!/bin/bash
# Self-play round 1: seats play net3 strong-play (60%) or Architect (40%); labels = game + 4 play-outs.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
rm -f val/v3.bin
nice -n 15 ./b24/build/sw7 valdata 80000 val/v4.bin 4 4 4 val/net3.bin > val/gen4.log 2>&1
nice -n 15 ./venv/bin/python b24/train/value_train.py val/v4.bin val/net4.bin --epochs 10 --hidden 512,256 --test val/test64.bin --threads 6 --note "v4: self-play round 1 (net3 policy 60% / Architect 40%)" > val/train4.log 2>&1
nice -n 15 ./b24/build/sw7 valtest val/net4.bin val/test64.bin > val/net4.test64.log 2>&1
echo done >> val/train4.log
