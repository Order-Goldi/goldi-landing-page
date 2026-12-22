#!/bin/sh
# Builds the demo site: only concept A and the files it uses, at the site's root. Usage: sh tools/build-demo.sh <output folder>
set -eu
cd "$(dirname "$0")/.."
out="${1:-_site}"
mkdir -p "$out/shared" "$out/assets"
cp -R assets/app assets/brand assets/partners "$out/assets/"
cp shared/goldi.css "$out/shared/"
# the page moves up one folder, so its paths lose their "../" (the stylesheet's are relative to itself and stay)
for f in goldi paper checks; do sed 's#\.\./assets#assets#g' "shared/$f.js" > "$out/shared/$f.js"; done
sed -e 's#\.\./assets#assets#g' -e 's#\.\./shared#shared#g' \
    -e 's#<title>[^<]*</title>#<title>Goldi · Your Menu, Your Way</title><meta name="robots" content="noindex">#' \
    concept-a-story/index.html > "$out/index.html"
