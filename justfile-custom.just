# Not a Python project: use the globally installed repo-linter.
use_global_repo_linter := "true"

# Build dist/troussovh.html, the single self-contained page
[group("Build")]
build:
    npm run build

# Start the Vite dev server
[group("Build")]
dev:
    npm run dev
