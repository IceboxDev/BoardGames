#!/bin/bash
# Round F1b: reuse F1 data (sp/f1.bin, DSP1) with the fixes from the 2026-12-05 review:
#  - policy targets sharper than raw visit shares (one-hot = most visited; visits^4)
#  - value net fine-tuned from net4 (lr 1e-4, 3 epochs, outcome labels only), scored on test64
#  - every arm gated at 3/5/7 seats vs arch and tuned on one fresh deal set (G-F1b)
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
B=b28; PY=./venv/bin/python
T="nice -n 15 $PY $B/train/policy_train.py sp/f1.bin"
$T sp/f1oh --target onehot --no-value --policy-epochs 20 --threads 12 --note "F1 data, one-hot target" > sp/trainF1oh.log 2>&1
$T sp/f1p4 --target power:4 --no-value --policy-epochs 20 --threads 12 --note "F1 data, visits^4 target" > sp/trainF1p4.log 2>&1
$T sp/f1ft --no-policy --init-value val/net4.bin --value-lr 1e-4 --value-epochs 3 --lr-drop 0 --value-mix 0 \
   --test val/test64.bin --threads 12 --note "F1 data, value fine-tuned from net4, outcome labels" > sp/trainF1ft.log 2>&1
G="nice -n 15 $PY $B/bench/gate.py --sw7 $B/build/sw7 --set G-F1b --games 128 --sizes 3,5,7 --opps arch,tuned --threads 12"
P="iters=3000 worlds=1000 hybrid=1 endgame=3"
$G polOH --arm "$P net=val/net4.bin policy=sp/f1oh.policy.bin puct=1 netcands=1" --note "F1 one-hot policy as PUCT prior" > sp/gatePolOH.log 2>&1
$G valFT --arm "$P net=sp/f1ft.value.bin" --note "net4 fine-tuned on F1 outcomes" > sp/gateValFT.log 2>&1
$G polP4 --arm "$P net=val/net4.bin policy=sp/f1p4.policy.bin puct=1 netcands=1" --note "F1 visits^4 policy as PUCT prior" > sp/gatePolP4.log 2>&1
echo done > sp/F1b.done
