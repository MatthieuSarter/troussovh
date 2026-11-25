#!/usr/bin/env bash
# Shipped to public projects only. Point the changelog's commit links, which python-semantic-release builds from the
# private Forgejo remote, to the public GitHub mirror instead: same <owner>/<repo>, same commit hashes.
set -euo pipefail
sed -i 's#https\?://[^/)]*/\([^/)]*/[^/)]*\)/commit/#https://github.com/\1/commit/#g' CHANGELOG.md
git add CHANGELOG.md
