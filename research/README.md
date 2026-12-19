# Research

Every game's AI research lives in one folder per game, named by the game's catalog slug.
Each folder has the same layout:

| Path | Tracked | What |
|---|---|---|
| `README.md` | yes | What is here and which code made it. |
| `NOTES.md` | yes | The research log: every experiment, its numbers and its verdict. Read it first. |
| `runs/` | yes | Launch scripts, gate logs and bench summaries: small text only. |
| `datasets.json` | yes | The index of `data/`: each dataset's description and producer, and every file's size and sha256. |
| `datasets/files-NN.json` | yes | Only for a list too long for one tracked file (7 Wonders): `datasets.json` names these shards in `fileShards`, each under 1 MB; `pnpm research index` writes them. |
| `data/` | **no** | Datasets, nets, raw game records and exports. They live on this machine and in the private research bucket, never in git (this repo is public). |

Caches that can be rebuilt are not research: they go in `scratch/cache/<game>/`.
Scripts find these folders through `packages/core/src/lib/research.ts`
(`researchData`, `researchRuns`, `scratchCache`, `provenanceComment`, `gitStamp`).

| Game | Folder | Main code |
|---|---|---|
| 7 Wonders | [`7-wonders/`](7-wonders/) | `cpp/seven-wonders/`, `packages/core/src/games/7-wonders/ai/` |
| Sensō: Battle for Japan | [`senso-battle-for-japan/`](senso-battle-for-japan/) | `packages/core/src/games/senso-battle-for-japan/mcts/`, `scripts/senso-train/` |
| The Hunger | [`the-hunger/`](the-hunger/) | `cpp/the-hunger/`, `packages/core/src/games/the-hunger/search/` |
| Codenames + Duet | [`codenames/`](codenames/) | `packages/server/src/scripts/codenames-*.ts`, `packages/server/src/games/codenames-agent.ts` |
| Decrypto | [`decrypto/`](decrypto/) | `packages/server/src/scripts/decrypto-*.ts`, `packages/server/src/games/decrypto-mastermind.ts` |
| Blood on the Clocktower | [`blood-on-the-clocktower/`](blood-on-the-clocktower/) | `packages/server/src/scripts/botc-*.ts`, `packages/core/src/games/blood-on-the-clocktower/online/ai/` |
| The Resistance | [`the-resistance/`](the-resistance/) | `packages/server/src/scripts/resistance-bench.ts`, `packages/core/src/games/the-resistance/ai/` |
| Dungeons & Dragons | [`dungeons-and-dragons/`](dungeons-and-dragons/) | `packages/server/src/scripts/dnd-solo-bench.ts` |

## `pnpm research`

```bash
pnpm research status                 # one line per game: notes, files, size, what is local
pnpm research index <game|all>       # hash data/ into datasets.json (run after every new dataset)
pnpm research verify <game|all>      # local data/ matches datasets.json byte for byte
pnpm research push <game|all>        # upload data/ to the bucket, then check it
pnpm research pull <game> [path]     # fetch data/ (or part of it) on a new machine, then verify
pnpm research policy                 # part of `pnpm lint`: tracked files small text, manifests valid
```

The bucket is set in `research.json` (AWS profile `boardgames`, eu-north-1, private, versioned).

## Rules

- **Finished data is never overwritten.** A new run writes a new folder or file name.
- **Nothing is deleted before it is indexed and pushed** (`pnpm research push`).
- A file that holds production or personal data, or commercial content, is marked `"private": true`
  in `datasets.json` and never leaves `data/` or the bucket.
- A committed weights file or tuned constant names its source: generators write a `// Provenance:`
  line (`provenanceComment`), hand-copied numbers cite the research file and its sha256.
- Every bench row records the commit it ran at (`gitStamp`; `sw7` rows carry `src_hash` + `git`).
