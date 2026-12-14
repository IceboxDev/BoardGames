#!/usr/bin/env bash
# Vercel's build step (vercel.json `buildCommand`, which Vercel caps at 256
# characters). No git LFS: everything the web bundle reads is plain git, and
# the rulebook PDFs are linked from the assets CDN by the remote-assets Vite
# plugin (packages/web/build/remote-assets.ts, docs/assets.md). Pushes that
# change nothing the bundle reads never get here (scripts/vercel-ignore.sh).
set -euo pipefail
pnpm --filter "@boardgames/web..." build
