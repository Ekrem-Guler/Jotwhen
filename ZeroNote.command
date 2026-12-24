#!/bin/sh
cd "$(dirname "$0")" || exit 1
if ! command -v npm >/dev/null; then
  echo "Install Node.js 22 or newer from https://nodejs.org, then open this file again."
  exit 1
fi
exec npm run setup
