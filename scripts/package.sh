#!/usr/bin/env bash
# Builds out/vestigo-decky.zip, the file Decky installs: one folder with everything in it.
set -euo pipefail
cd "$(dirname "$0")/.."
npx tsc --noEmit
npm run --silent build
rm -rf out/Vestigo out/vestigo-decky.zip
mkdir -p out/Vestigo/dist out/Vestigo/py_modules/vestigo
cp plugin.json package.json main.py LICENSE THIRD_PARTY_LICENSES.md README.md out/Vestigo/
cp dist/index.js out/Vestigo/dist/
cp py_modules/vestigo/*.py out/Vestigo/py_modules/vestigo/
(cd out && zip -qrX vestigo-decky.zip Vestigo)
unzip -l out/vestigo-decky.zip
