# Shipped nets

Each net here is a byte-identical copy of a file in the 7 Wonders research data
(`research/7-wonders/datasets.json`, fetched with `pnpm research pull 7-wonders`).
The `.bin.json` beside a net is its training report: data file, hash, split, epochs, holdout loss.

| File | sha256 | Research copy | Trained on | Used by |
|---|---|---|---|---|
| `value-net4.bin` | `f790b757a5a0…` | `vm/val/net4.bin` | `val/v4.bin` (80k games; net3-policy/Architect seats, labels = game + 4 play-outs; deleted on the VM, `vm/val/run4.sh` regenerates it) | `sw7` profile `live` (Strategist) |
| `policy-r2p4.bin` | `fc9e055713df…` | `vm/sp/r2p4.policy.bin` | `sp/r2.bin` (self-play round R2, target `power:4`) | policy-prior arms only |
| `scholar-x.bin` | `3c2f70b973ba…` | `vm/rlx/x1/gen060.policy.bin` | `rlx/x1/gen060.rld` (Scholar-X self-play, PPO generation 60; SWP3) | `sw7` profile `live` in Leaders / Cities / Armada games (Oracle's opponent model, play-on, candidates and PUCT priors); the same net as `packages/core/.../learned/nets/learned-x.gen.ts` |
| `value-v2.bin` | `51c79e1af215…` | `vm/val/net2.bin` | net2's valdata (`vm/val/run2.sh`) | older benches |

A new net is shipped by copying it from `research/7-wonders/data/` and adding its row here.
`pnpm research verify 7-wonders` then proves the research copy still matches.
