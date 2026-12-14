#!/bin/bash
# R2 self-play ran slower than planned (n=7 at 64 games/h): stop it at the 24 h mark (03:15 UTC)
# keeping every whole record written, then train and gate as runR2.sh would have.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
B=b28; PY=./venv/bin/python
while [ "$(date -u +%H%M)" != "0315" ]; do sleep 30; done
pkill -f "^/bin/bash sp/runR2.sh$"; sleep 1; pkill -f "sw7 selfplay iters=6000"; sleep 5
$PY - <<"PY"
import struct
out = open("sp/r2.bin", "wb")
head = None
for name in ["sp/r2n6.bin", "sp/r2n7.bin"]:
    d = open(name, "rb").read()
    h = struct.unpack("4i", d[:16]); rec = 4 * (h[1] + h[2])
    n = (len(d) - 16) // rec
    if head is None: head = d[:16]; out.write(head)
    assert d[:16] == head
    out.write(d[16:16 + n * rec]); print(name, n, "records")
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
