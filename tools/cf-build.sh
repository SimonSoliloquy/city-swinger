#!/bin/sh
# Build the folder Cloudflare serves at https://simonsoliloquy.com/city-swinger/ (see wrangler.jsonc).
# Two maps, one game: the Infinite map is index.html at the top, the NYC map (once Manhattan Swinger) is nyc/.
# Cloudflare's GitHub build runs this and then `npx wrangler deploy` on every push to main.
# By hand: sh tools/cf-build.sh && npx wrangler deploy
set -e
cd "$(dirname "$0")/.."
rm -rf .cf && mkdir -p .cf/city-swinger/art .cf/city-swinger/nyc/data
cp index.html .cf/city-swinger/
cp art/*.webp art/*.jpg .cf/city-swinger/art/
cp nyc/index.html .cf/city-swinger/nyc/
cp nyc/data/manhattan.bin nyc/data/manhattan.json nyc/data/streets.json nyc/data/osm.json .cf/city-swinger/nyc/data/
