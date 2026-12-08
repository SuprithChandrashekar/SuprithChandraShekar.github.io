#!/bin/sh
# Opens the site in showcase mode from this folder, with no internet needed.
# Needs Python 3, which serves the files to the browser on this machine only.
cd "$(dirname "$0")/../.." || exit 1
python3 -m http.server 8137 --bind 127.0.0.1 >/dev/null 2>&1 &
SERVER=$!
sleep 1
open "http://localhost:8137/?showcase"
echo "Showcase is running. Close this window when you are done."
wait $SERVER
