#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "${SKIP_BUILD:-0}" != 1 ]]; then
  npm ci --legacy-peer-deps --ignore-scripts --no-audit
  npm run build
fi
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir -p "$work/src/utils/config"
cp src/utils/config/ConfigSchema.json "$work/src/utils/config/"
cp -r package.json package-lock.json LICENSE dist homelab "$work/"
(cd "$work" && npm ci --omit=dev --legacy-peer-deps --ignore-scripts --no-audit --no-fund)
docker build --network=none -f "$work/homelab/Dockerfile" -t "${1:?Specify the image tag}" "$work"
