#!/bin/sh
# Builds dist/ from public/ for Cloudflare Pages: fills in the version and contact address.
# Usage: CONTACT_EMAIL=name@example.com sh scripts/build-site.sh
set -eu

fail() {
	echo "build-site: $*" >&2
	exit 1
}

SCRIPT_DIR=$(cd -- "$(dirname -- "$0")" && pwd)
ROOT=$(dirname -- "$SCRIPT_DIR")
PUBLIC="$ROOT/public"
DIST="$ROOT/dist"

# Same rules as ContactEmail::parse in src/pages.rs: a plain name@domain.tld address.
[ -n "${CONTACT_EMAIL-}" ] || fail "CONTACT_EMAIL is not set (for example CONTACT_EMAIL=name@example.com)"
newline=$(printf '\n_')
newline=${newline%_}
case ${CONTACT_EMAIL} in
*"$newline"*) fail "CONTACT_EMAIL must not contain a newline" ;;
esac
email=$(printf '%s' "$CONTACT_EMAIL" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')
[ -n "$email" ] || fail "CONTACT_EMAIL is blank"
if [ "${#email}" -gt 254 ] ||
	! printf '%s\n' "$email" | grep -Eq '^[A-Za-z0-9._+-]+@([A-Za-z0-9-]+\.)+[A-Za-z0-9-]+$'; then
	fail "CONTACT_EMAIL must be a plain address such as name@example.com (got: $email)"
fi

version=$(sed -n 's/^version = "\([^"]*\)"$/\1/p' "$ROOT/Cargo.toml" | head -n 1)
[ -n "$version" ] || fail "could not read the version from Cargo.toml"

rm -rf "$DIST"
mkdir "$DIST"
cp -R "$PUBLIC/." "$DIST/"
# The PNG icons are rendered from these SVGs; the SVGs are not needed on the site.
rm -f "$DIST/onmyhead/icons/"*.svg

find "$DIST" -type f \( -name '*.html' -o -name 'sw.js' \) | while IFS= read -r file; do
	sed -e "s/{{version}}/$version/g" "$file" >"$file.tmp"
	mv "$file.tmp" "$file"
done
# email_off stops Cloudflare rewriting the address with a script.
find "$DIST" -type f -name '*.html' | while IFS= read -r file; do
	sed -e "s|{{contact}}|<!--email_off--><a href=\"mailto:$email\">$email</a><!--/email_off-->|g" "$file" >"$file.tmp"
	mv "$file.tmp" "$file"
done

leftover=$(find "$DIST" -type f \( -name '*.html' -o -name '*.js' \) -exec grep -l -F '{{' {} + || true)
if [ -n "$leftover" ]; then
	fail "unfilled {{ placeholder left in: $leftover"
fi

echo "build-site: built $DIST (version $version)"
