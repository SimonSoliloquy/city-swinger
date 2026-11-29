#!/bin/sh
# Build the folder Cloudflare serves at https://simonsoliloquy.com/city-swinger/ (see wrangler.jsonc).
# Two maps, one game: the Infinite map is index.html at the top, the NYC map (once Manhattan Swinger) is nyc/.
# Cloudflare's GitHub build runs this and then `npx wrangler deploy` on every push to main.
# By hand: sh tools/cf-build.sh && npx wrangler deploy
set -e
cd "$(dirname "$0")/.."
rm -rf .cf && mkdir -p .cf/city-swinger/art .cf/city-swinger/nyc/data/c
cp index.html .cf/city-swinger/
cp art/*.webp art/*.jpg .cf/city-swinger/art/
cp nyc/index.html .cf/city-swinger/nyc/
# the NYC map: all five boroughs (Balloon Jumper's city), the index and the 1 km chunks (a .bin and a .json each)
cp nyc/data/nyc.json .cf/city-swinger/nyc/data/
cp nyc/data/c/*.bin nyc/data/c/*.json .cf/city-swinger/nyc/data/c/
