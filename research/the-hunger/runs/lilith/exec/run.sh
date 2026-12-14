#!/bin/bash
cd /home/mantas/Documents/Projects/Personal/BoardGames
for n in 5 6; do
  uv run --with numpy --with cma python cpp/the-hunger/train/exec_opt.py --players $n --out scratch/hunger-lilith/exec/p$n --resume
done
