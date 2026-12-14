#!/usr/bin/env bash
# Vercel's "Ignored Build Step" (vercel.json `ignoreCommand`): exit 0 = skip
# this build, exit 1 = build. Skips a push that changed nothing the web
# bundle is built from — server-only, C++, research, docs — as Railway's
# watchPatterns already do for the server (.railway/railway.ts).
#
# Compares against the last deployment Vercel made on this branch
# (VERCEL_GIT_PREVIOUS_SHA). When there is none, or the clone is too shallow
# to hold it, it builds: a wasted build is cheap, a skipped one is not.
set -uo pipefail

prev="${VERCEL_GIT_PREVIOUS_SHA:-}"
if [ -z "$prev" ] || ! git cat-file -e "${prev}^{commit}" 2>/dev/null; then
  echo "[ignore] no previous deployment commit in this clone: building"
  exit 1
fi

# Everything `pnpm --filter @boardgames/web... build` reads. Keep in step with
# the web package's imports (core is its only workspace dependency) and its
# Vite config (the remote-assets plugin reads scripts/assets/ and
# packages/web/assets.lock.json).
paths=(
  packages/web
  packages/core
  package.json
  pnpm-lock.yaml
  pnpm-workspace.yaml
  .pnpmrc.json
  tsconfig.base.json
  tsconfig.json
  vercel.json
  .vercelignore
  scripts/assets
  scripts/vercel-build.sh
  scripts/vercel-ignore.sh
)

if git diff --quiet "$prev" HEAD -- "${paths[@]}"; then
  echo "[ignore] nothing the web build reads changed since ${prev:0:9}: skipping"
  exit 0
fi
echo "[ignore] web inputs changed since ${prev:0:9}: building"
exit 1
