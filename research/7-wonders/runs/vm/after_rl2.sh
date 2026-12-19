#!/bin/bash
# /train-review 2026-12-14 chain, after rl2.sh + fix3p.sh (b47):
#  Fix 4  expl1: exploiter probe = run2's best net trained by PPO against N-1 cheap Oracles, then judged
#         against N-1 FULL Oracles beside run2's best (paired deals, set EXPL).
#  Fix 2  L3: does modelling the others with a learned (non-Architect) policy help, in a field that is NOT
#         Architect? live vs rollopp (rollouts of the others by run2 gen best-15, held out from the field)
#         vs priorh (live-r2 with the hidden prior sp/h3p4) vs polbot; pools arch + learned (run2 best). 6p, 512 deals.
#  Then L3c: the copies pool (N-1 live Oracles), 256 deals 6p.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
log=logs/after_rl2.log
until grep -q done logs/rl2.log 2>/dev/null && grep -q done logs/fix3p.log 2>/dev/null; do sleep 300; done
best=$(venv/bin/python - <<'PY'
import json
rows = [json.loads(l) for l in open("rl/run2/progress.jsonl") if l.strip()]
score = lambda r: sum(v["margin"] for v in r["eval"].values()) / len(r["eval"])
b = max(rows, key=score)
print(b["gen"])
PY
)
model=$((best > 15 ? best - 15 : best / 2))
B=$(printf "rl/run2/gen%03d" "$best"); M=$(printf "rl/run2/gen%03d" "$model")
echo "$(date -u +%FT%TZ) best $B model $M" >> $log
LIVE="iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin"
(
  echo 5 > /dev/null
  mkdir -p rl/expl1 && echo 5 > rl/expl1/threads
  nice -n 15 venv/bin/python b47/train/rl_loop.py rl/expl1 --sw7 b47/build/sw7 --python venv/bin/python \
    --train b47/train/rl_train.py --gens 6 --games 1000 --hide-hands --init-from $B --pool strat:1 \
    --rlgen-extra "lshare=1 maxlearners=1 strat.iters=300 strat.worlds=100 strat.net=val/net4.bin strat.hybrid=1 strat.endgame=0" \
    --eval-cells 6:tuned --eval-games 256 > logs/expl1.log 2>&1
  echo "$(date -u +%FT%TZ) expl1 loop done" >> $log
) &
nice -n 15 venv/bin/python b47/bench/league.py L3 --sw7 b47/build/sw7 --threads 10 --sizes 6 --pools arch \
  --learned $B.policy.bin \
  --agent live "$LIVE" \
  --agent rollopp "$LIVE rollpol=$M.policy.bin rollwho=opp" \
  --agent priorh "$LIVE policy=sp/h3p4.policy.bin puct=1 netcands=1" \
  --agent polbot "me=rlpol policy=$B.policy.bin" \
  --allow-confound polbot \
  --note "Fix 2: non-Architect field (run2 best, hidden) + a held-out learned opponent model; hidden prior" > logs/L3.log 2>&1
echo "$(date -u +%FT%TZ) L3 done" >> $log
wait
E=$(ls rl/expl1/gen*.policy.bin | sort | tail -1)
ORA="opp=strat opp.iters=3000 opp.worlds=1000 opp.hybrid=1 opp.endgame=3 opp.net=val/net4.bin"
mkdir -p expl
for x in base:$B.policy.bin expl:$E; do
  nice -n 15 b47/build/sw7 arena n=6 set=EXPL games=256 threads=15 $ORA me=rlpol policy=${x#*:} \
    out=expl/${x%%:*}-n6.jsonl > expl/${x%%:*}-n6.log 2>&1
done
echo "$(date -u +%FT%TZ) exploiter eval done ($E vs $B)" >> $log
nice -n 15 venv/bin/python b47/bench/league.py L3c --sw7 b47/build/sw7 --threads 15 --sizes 6 --pools "" \
  --copies live --games 256 --set L-L3c \
  --agent live "$LIVE" \
  --agent rollopp "$LIVE rollpol=$M.policy.bin rollwho=opp" \
  --agent priorh "$LIVE policy=sp/h3p4.policy.bin puct=1 netcands=1" \
  --note "Fix 2: N-1 live Oracles" > logs/L3c.log 2>&1
echo "$(date -u +%FT%TZ) L3c done; all done" >> $log
