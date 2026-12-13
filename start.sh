#!/bin/sh
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Install Node.js 18+ from https://nodejs.org first"; exit 1; }
npm install && npm run dev
