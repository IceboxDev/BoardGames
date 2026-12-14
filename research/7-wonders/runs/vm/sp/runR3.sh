#!/bin/bash
# Round R3 (review 2026-12-07, fixes 3 + 4), after H1 and the R3 data:
#  - value net fine-tuned from net4 on Strategist-vs-bots decisions (the benchmark distribution),
#    epoch kept by test64 loss (fix: R2 kept a net worse than net4 on test64);
#  - policy warm-started from r2p4 on R2 self-play + R3 bot games, visits^4;
#  - one family gate on fresh deals (G-R3, 6-7p): valR3, polR3, bothR3, and polR2 again
#    (same settings as polR2/polR2c: its confirmation evidence accumulates).
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
while [ ! -f sp/H1.done ] || [ ! -f sp/R3gen.done ]; do sleep 120; done
B=b29; PY=./venv/bin/python
T="nice -n 15 $PY $B/train/policy_train.py"
$T sp/r3n6.bin sp/r3n7.bin sp/r3ft --no-policy --init-value val/net4.bin --value-lr 1e-4 --value-epochs 6 --lr-drop 0 \
   --value-mix 0 --test val/test64.bin --select-value test --threads 12 --note "R3 bot games, value from net4, kept by test64" > sp/trainR3ft.log 2>&1
$T sp/r2n6.bin sp/r2n7.bin sp/r3n6.bin sp/r3n7.bin sp/r3p4 --target power:4 --no-value --init-policy sp/r2p4.policy.bin \
   --policy-lr 3e-4 --policy-epochs 12 --threads 12 --note "R2 self-play + R3 bot games, visits^4, from r2p4" > sp/trainR3p4.log 2>&1
L="iters=3000 worlds=1000 hybrid=1 endgame=3"
nice -n 15 $PY $B/bench/gate.py R3 --sw7 $B/build/sw7 --sizes 6,7 --opps arch,tuned --games 256 --threads 12 \
  --add polR2 "$L net=val/net4.bin policy=sp/r2p4.policy.bin puct=1 netcands=1" \
  --add valR3 "$L net=sp/r3ft.value.bin" \
  --add polR3 "$L net=val/net4.bin policy=sp/r3p4.policy.bin puct=1 netcands=1" \
  --add bothR3 "$L net=sp/r3ft.value.bin policy=sp/r3p4.policy.bin puct=1 netcands=1" \
  --note "R3: bot-game value net, R2+R3 policy, R2 policy third set" > sp/gateR3.log 2>&1
echo done > sp/R3.done
