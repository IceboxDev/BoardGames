cd ~/bg-sw7
L="iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin"
B=rl/run1/gen052.policy.bin
echo "=== L1"
venv/bin/python b44/bench/league.py L1 --sw7 b44/build/sw7 --threads 12 --dir league --sizes 6,7 --games 256 \
  --pools arch,tuned,tunedx,mix --ref live --agent live "$L" --agent oppw "$L oppw=tuned" --agent selft "$L self=tuned" \
  --agent tunedbot "me=tuned" --agent archbot "me=arch" --report-only --boot 0 2>&1 | grep -v "^\s*$" | head -70
echo "=== L2"
venv/bin/python b44/bench/league.py L2 --sw7 b44/build/sw7 --threads 3 --dir league --sizes 6,7 --games 128 \
  --pools tuned,tunedx,arch --ref live --agent live "$L" --agent prior "$L policy=$B puct=1 netcands=1" \
  --agent roll6 "iters=600 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin rollpol=$B" --agent polbot "me=rlpol policy=$B" \
  --agent tunedbot "me=tuned" --report-only --boot 0 2>&1 | grep -v "^\s*$" | head -70
