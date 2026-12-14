#!/bin/bash
# H2: opponent model (oppmodel 1/2/3) vs the live base at 6p/7p against arch, tuned and the
# held-out tunedx; then peek=3 alone (diagnostic, own Holm family) on the same deals; then
# the mixed-table base rate and deployment-matched selfplay (endgame=3, explore_turns=0).
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
G="nice -n 15 ./venv/bin/python b31/bench/gate.py"
C="--sizes 6,7 --opps arch,tuned,tunedx --games 384 --block 128 --threads 12 --sw7 b31/build/sw7 --dir gate --changelog sp/CHANGELOG.md --set G-H2"
date -u +"%F %T start H2"
$G H2 --add om1 "iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin oppmodel=1" \
      --add om2 "iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin oppmodel=2" \
      --add om3 "iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin oppmodel=3 policy=sp/r2p4.policy.bin" \
      --aa 3 $C --note "opponent model; tunedx = held-out opponent (weights tuned for another size)"
date -u +"%F %T start H2P"
$G H2P --arm "iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin peek=3" $C --note "peek=3 (true deck2/3) diagnostic, not deployable"
date -u +"%F %T start mixed-table base"
mkdir -p arena/h2
for n in 6 7; do nice -n 15 b31/build/sw7 arena n=$n set=G-H2M games=256 threads=12 opp=arch,tuned iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin out=arena/h2/mix-n$n.jsonl | tail -1; done
date -u +"%F %T start deployment selfplay"
nice -n 15 b31/build/sw7 selfplay n=6 games=200 threads=12 iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin opp=mix explore_turns=0 seed=2026120901 game0=900000 out=sp/d6.bin | tail -12
date -u +"%F %T done"
