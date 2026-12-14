#!/bin/bash
# Copy the current cpp/seven-wonders source to the research VM as a numbered build tree
# (~/bg-sw7/b<N>) and build it there. The copy carries .gitstamp ("<sha> <clean|dirty>"), so every
# sw7 row it writes records the commit it came from (the VM has no git) beside its src_hash.
#   research/7-wonders/ship-build.sh 41            # -> mantas-dev:bg-sw7/b41
set -euo pipefail
n="${1:?usage: ship-build.sh <build number>}"
host="${SW7_VM:-mantas-dev}"
cd "$(git rev-parse --show-toplevel)/cpp/seven-wonders"
sha=$(git rev-parse --short=12 HEAD)
dirty=$(test -n "$(git status --porcelain -- .)" && echo dirty || echo clean)
if coder ssh "$host" -- test -e "bg-sw7/b$n"; then echo "bg-sw7/b$n already exists on $host" >&2; exit 1; fi
echo "shipping $sha ($dirty) to $host:bg-sw7/b$n"
tar --exclude=./build --exclude='./train/__pycache__' -czf - . |
  coder ssh "$host" -- "mkdir -p bg-sw7/b$n && cd bg-sw7/b$n && tar -xzf - && echo '$sha $dirty' > .gitstamp &&
    echo 1000 > /proc/self/oom_score_adj && nice -n 15 make -j4 cli >/dev/null"
echo "built bg-sw7/b$n; record it in research/7-wonders/NOTES.md with what changed"
