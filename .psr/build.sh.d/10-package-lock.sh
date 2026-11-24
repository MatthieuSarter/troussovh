#!/usr/bin/env bash
# Copies the version python-semantic-release just stamped into each package.json into the matching
# package-lock.json, which keeps its own copy of the project version (at its root and under
# packages[""]).
set -euo pipefail

while IFS= read -r lockfile; do
  lockdir="$(dirname "$lockfile")"
  echo "Updating $lockfile"
  node -e '
const fs = require("fs");
const [lockPath, packagePath] = process.argv.slice(1);
const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
const { version } = JSON.parse(fs.readFileSync(packagePath, "utf8"));
lock.version = version;
if (lock.packages && lock.packages[""]) {
  lock.packages[""].version = version;
}
fs.writeFileSync(lockPath, JSON.stringify(lock, null, 2) + "\n");
' "$lockfile" "$lockdir/package.json"
  git add "$lockfile"
done < <(git ls-files -- "package-lock.json" "**/package-lock.json")
