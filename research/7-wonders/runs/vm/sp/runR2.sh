#!/bin/bash
# Round R2: self-play only at 6 and 7 seats (where the losses are), with a stronger search than live
# (6000 passes, 1000 worlds, net4 leaves) so the targets are better than the player being trained.
# Then: value net fine-tuned from net4 and a visits^4 policy on the R2 data, gated at 6-7 seats on fresh deals.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
B=b28; PY=./venv/bin/python
S="nice -n 15 $B/build/sw7 selfplay iters=6000 worlds=1000 net=val/net4.bin hybrid=1 threads=7"
$S n=6 games=${G6:-2500} seed=61 out=sp/r2n6.bin > sp/genR2n6.log 2>&1 &
$S n=7 games=${G7:-2500} seed=71 out=sp/r2n7.bin > sp/genR2n7.log 2>&1 &
wait
$PY - <<"PY"
import struct
out = open("sp/r2.bin", "wb")
for i, name in enumerate(["sp/r2n6.bin", "sp/r2n7.bin"]):
    d = open(name, "rb").read()
    if i == 0: out.write(d)
    else:
        assert d[:16] == open("sp/r2n6.bin", "rb").read(16), "header mismatch"
        out.write(d[16:])
PY
T="nice -n 15 $PY $B/train/policy_train.py sp/r2.bin"
$T sp/r2ft --no-policy --init-value val/net4.bin --value-lr 1e-4 --value-epochs 4 --lr-drop 0 --value-mix 0 \
   --test val/test64.bin --threads 12 --note "R2 6-7p data, value fine-tuned from net4" > sp/trainR2ft.log 2>&1
$T sp/r2p4 --target power:4 --no-value --policy-epochs 20 --threads 12 --note "R2 6-7p data, visits^4" > sp/trainR2p4.log 2>&1
G="nice -n 15 $PY $B/bench/gate.py --sw7 $B/build/sw7 --set G-R2 --games 256 --sizes 6,7 --opps arch,tuned --threads 12"
P="iters=3000 worlds=1000 hybrid=1 endgame=3"
$G valR2 --arm "$P net=sp/r2ft.value.bin" --note "net4 fine-tuned on R2 6-7p self-play" > sp/gateValR2.log 2>&1
$G polR2 --arm "$P net=val/net4.bin policy=sp/r2p4.policy.bin puct=1 netcands=1" --note "R2 visits^4 policy" > sp/gatePolR2.log 2>&1
echo done > sp/R2.done
