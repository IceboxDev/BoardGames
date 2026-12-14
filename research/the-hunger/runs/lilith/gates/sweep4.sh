#!/bin/bash
# Final-candidate Lilith vs Dracula on the rules from aec6088 (spaces need a move); fresh baselines.
cd /home/mantas/Documents/Projects/Personal/BoardGames/cpp/the-hunger
C=../../scratch/hunger-lilith/gates/cache
E=../../scratch/hunger-lilith/exec
for n in 5 6; do
  ./build/hg duel dracula:goals=64,exec=0,goalArms=1,rollouts=8000,follow=1 dracula $n 200 --offset 5000000 --cache $C --exec $E/p$n-best.txt
done
for n in 3 4 2; do
  ./build/hg duel dracula:goals=16,goalArms=1,rollouts=8000,follow=1 dracula $n 200 --offset 5000000 --cache $C
done
