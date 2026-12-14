#!/bin/bash
# H3 (train-review 2026-12-10, fixes 1 and 4), goal endpoint = vs N-1 Architects only.
# H3C: the ceiling. peek=1 (true state) and peek=2 (true hands + pile) on G-H2 arch 6p/7p,
#      every block played (--no-stop): absolute win rates, not a promotion.
# H3S: search compute. iters 6000 / 9000 vs the live 3000, arch 6p/7p, 2 A/A controls,
#      latency budget 6000 ms p95 alone at 7p (the server times out at 8000).
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
G="nice -n 15 ./venv/bin/python b32/bench/gate.py"
B="iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin"
C="--sizes 6,7 --opps arch --primary arch --games 384 --block 128 --threads 12 --sw7 b32/build/sw7 --dir gate --changelog sp/CHANGELOG.md --set G-H2"
date -u +"%F %T start H3C"
$G H3C --add peek1 "$B peek=1" --add peek2 "$B peek=2" $C --no-stop --latency-budget 0 \
   --note "ceiling vs Architect: peek=1 true state, peek=2 true hands+pile (diagnostic, not deployable)"
date -u +"%F %T start H3S"
$G H3S --add it6k "iters=6000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin" \
       --add it9k "iters=9000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin" --aa 2 $C \
   --note "search compute vs Architect (H1 it9k: 7p arch +22, p 0.005 uncorrected)"
date -u +"%F %T done"
