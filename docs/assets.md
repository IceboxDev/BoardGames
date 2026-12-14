# Large files: the assets bucket

Git holds code and small text. Large binaries live in one S3 bucket behind CloudFront, and git
keeps only a **lockfile** per area: each file's path, sha256 and size. Git LFS is gone, with one
exception (below).

| | |
|---|---|
| Bucket | `icebox-boardgames-assets` (eu-north-1, account 825651620851, private, versioned, SSE-S3) |
| CDN | `https://de53zbfy39ums.cloudfront.net` (distribution `E6G8ZZILURHFH`) — constant `ASSETS_CDN_BASE` in `packages/core/src/assets/cdn.ts` |
| Write access | AWS profile `boardgames-research` (`aws login --profile boardgames-research`) |
| Tooling | `pnpm assets` (`scripts/assets/cli.ts`, areas in `scripts/assets/areas.ts`) |

## Areas

| Area | Folder | Lockfile | Bucket keys | Served |
|---|---|---|---|---|
| `web` | `packages/web/src/games/**/*.{pdf,png}` | `packages/web/assets.lock.json` | `public/<sha256>.<ext>` | yes, `immutable` |
| `quiz-archive` | `packages/quiz-archive/{photos,snapshots}/**`, `research-reports/*.pdf` | `packages/quiz-archive/assets.lock.json` | `quiz-archive/<path>` | yes, 1 day |
| `art-src` | `packages/web/art-src/**` | `packages/web/art-src.lock.json` | `private/art-src/<sha256>.<ext>` | **no** |

- **Content keys** (`web`, `art-src`): a changed file is a new key, so a key never changes and the
  lockfile pins exact bytes. The CDN caches them for a year.
- **Path keys** (`quiz-archive`): the archive's files are byte-exact originals whose paths are what
  its manifests name, and they never change (`push` refuses a changed one without `--force`; the
  bucket keeps every version).
- The bucket policy lets CloudFront read `public/*` and `quiz-archive/*` only. Everything under
  `private/` is reachable with AWS credentials alone.
- The files are git-ignored (`.gitignore`); `pnpm lint` fails if one is tracked again.

## Commands

```bash
pnpm assets status            # per area: locked, here, missing, not locked yet
pnpm assets push web          # hash, upload what the bucket lacks, check it, write the lockfile
pnpm assets pull              # fetch every locked file missing here (public areas need no credentials)
pnpm assets pull quiz-archive photos/quiztopia/   # just part of an area
pnpm assets verify all --remote                   # local bytes and the bucket match the lockfiles
pnpm assets policy            # what `pnpm lint` runs
```

A lockfile entry means "the bucket holds these bytes": `push` writes it only after the upload is
listed in the bucket at the right size. Commit the lockfile with the change that needs the file.

## How the site uses them

- **Rulebook PDFs.** Games import them as before (`import rulesUrl from "./assets/rules.pdf"`). The
  Vite plugin `packages/web/build/remote-assets.ts` turns the import into the file's CDN URL from
  the lockfile, so the PDF is never bundled and need not exist on the build machine. A PDF missing
  from the lockfile fails the build. The CDN sends CORS headers (react-pdf fetches by XHR, with
  ranges).
- **Game art.** Boards import **webp**, which is plain git. A PNG under `src/games` is the original
  of a webp beside it (`pnpm --filter @boardgames/web game-images` for the board images,
  `pnpm --filter @boardgames/web thumbnails` for catalog thumbnails); importing a PNG fails the build.
- **Quiz archive.** The admin Quiz desk links card photos at `quizArchiveUrl(file)`
  (`<cdn>/quiz-archive/photos/…`); history refs to photos and snapshots link there too
  (`archive-links.ts`).

## Adding or changing a file

1. Put the file in its folder (a new rulebook PDF, a regenerated thumbnail PNG, new card photos, a
   crawled snapshot, new raw art).
2. Derived webp: run the matching optimizer (`game-images`, `thumbnails`, `card-art`) and commit
   the webp.
3. `pnpm assets push <area>` and commit the changed lockfile. `pnpm lint` fails while a file in
   the `web` or `quiz-archive` area is not locked; for `art-src` it only warns.

## Size guard

`pnpm lint` (the assets policy) fails on any tracked file over 1 MiB unless it is listed in
`scripts/assets/large-files.json`. That list holds generated source, test fixtures and engine
weights. Images, PDFs and archives go to the bucket instead.

## The one LFS exception

`packages/quiz-archive/research-reports/*.pdf` stays in git LFS (`.gitattributes`). The quiz
evidence ledger cites each report by its GitHub LFS media URL
(`scripts/quiz/lib/research-report-io.ts`), and that endpoint serves LFS objects only, so moving
them would break the citations. They are small (about 1 MB in all), never fetched by a build, and
mirrored in the bucket by the `quiz-archive` area.

Old commits still point at LFS objects. They stay readable while the GitHub LFS storage they live
on is kept, and every one of those files is also in the bucket.

## Deploys

- **Vercel** builds only when something the web bundle reads changed (`scripts/vercel-ignore.sh`,
  `vercel.json` `ignoreCommand`), and the build fetches no LFS (`scripts/vercel-build.sh`).
- **Railway** installs only the server's dependencies (`railpack.json` install step) and leaves
  the web sources, art and research out of its image (`.dockerignore`; the KataGo image builds
  from the same context).
