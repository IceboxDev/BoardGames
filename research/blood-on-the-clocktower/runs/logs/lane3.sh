#!/bin/bash
cd $REPO/packages/server
L=$LOGS
for arm in talk:watched talk:watched,teamWhisper:ban; do
  name=$(echo "$arm" | tr ':,' '-_')
  pnpm exec tsx src/scripts/botc-bench.ts --yes --tier=botc-regular --players=7 --games=30 --seed0=9001 --parallel=4 --resume --arm=$arm --label=r2-$name-7p > $L/r2-$name-7p.log 2>&1
  echo "$(TZ=Europe/Berlin date +%H:%M) done $name 7p" >> $L/lanes.log
done
echo "$(TZ=Europe/Berlin date +%H:%M) lane 3 finished" >> $L/lanes.log
