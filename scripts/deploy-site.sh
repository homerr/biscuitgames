#!/bin/sh
# Builds dist/ and deploys it to Cloudflare Pages with wrangler (uses npx if present,
# otherwise a Node container). Usage:
#   CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... CONTACT_EMAIL=... sh scripts/deploy-site.sh
# PAGES_PROJECT overrides the project name (default biscuitgames).
set -eu

fail() {
	echo "deploy-site: $*" >&2
	exit 1
}

SCRIPT_DIR=$(cd -- "$(dirname -- "$0")" && pwd)
ROOT=$(dirname -- "$SCRIPT_DIR")
DIST="$ROOT/dist"
PROJECT=${PAGES_PROJECT:-biscuitgames}

[ -n "${CLOUDFLARE_API_TOKEN-}" ] || fail "CLOUDFLARE_API_TOKEN is not set"
[ -n "${CLOUDFLARE_ACCOUNT_ID-}" ] || fail "CLOUDFLARE_ACCOUNT_ID is not set"
# Exported so the Docker fallback can pass them by name.
export CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID

sh "$SCRIPT_DIR/build-site.sh"

if command -v npx >/dev/null 2>&1; then
	npx --yes wrangler@4 pages deploy "$DIST" --project-name "$PROJECT" --branch main
elif command -v docker >/dev/null 2>&1; then
	# Credentials are passed by name (-e VAR), so their values stay out of the command line.
	docker run --rm \
		-e CLOUDFLARE_API_TOKEN \
		-e CLOUDFLARE_ACCOUNT_ID \
		-v "$DIST:/site:ro" \
		-w /tmp \
		node:24-slim \
		npx --yes wrangler@4 pages deploy /site --project-name "$PROJECT" --branch main
else
	fail "neither npx nor docker is available to run wrangler"
fi
