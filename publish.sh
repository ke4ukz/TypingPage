#!/bin/sh
# Assemble Publish/ — copy its contents to the root of the BrightSign SD card.
#
#   ./publish.sh          the Typing Page (autorun loads index.html)
#
# Publish/ is generated: edit the files in the repo root and brightsign/,
# then run this again.
set -eu
cd "$(dirname "$0")"

rm -rf Publish
mkdir Publish
cp brightsign/autorun.brs brightsign/test.html Publish/
cp index.html typing-page.js typing-page.css config.js \
   log.js notice.js usb.js network-info.js app.js favicon.svg Publish/

echo "Publish/ ready:"
ls -1 Publish | sed 's/^/  /'
