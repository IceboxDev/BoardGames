#!/bin/bash
# lane.sh <name> <arm|-> <arm|-> … : runs each arm at 7p then 10p, in order.
cd $REPO/packages/server
L=$LOGS
lane=$1; shift
for p in 7 10; do for arm in "$@"; do
  name=$(echo "$arm" | tr ':,' '-_'); [ "$arm" = "-" ] && name=default && a="" || a="--arm=$arm"
  pnpm exec tsx src/scripts/botc-bench.ts --yes --tier=botc-regular --players=$p --games=30 --seed0=9001 --parallel=4 --resume $a --label=r2-$name-${p}p > $L/r2-$name-${p}p.log 2>&1
  echo "$(TZ=Europe/Berlin date +%H:%M) done $name ${p}p" >> $L/lanes.log
done; done
echo "$(TZ=Europe/Berlin date +%H:%M) lane $lane finished" >> $L/lanes.log
