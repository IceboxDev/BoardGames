#!/bin/bash
# Lilith (committed config) vs Dracula on the rules from c1c2f86 on; fresh baselines.
cd /home/mantas/Documents/Projects/Personal/BoardGames/cpp/the-hunger
C=../../scratch/hunger-lilith/gates/cache
for n in 3 4 2 5 6; do
  ./build/hg duel dracula:goals=16,rollouts=8000,follow=1 dracula $n 200 --offset 5000000 --cache $C
done
