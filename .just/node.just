# Install the Node.js dependencies from the lock file
[group("Node.js")]
node-install:
    cd "{{ node_root }}" && npm ci

# Update the Node.js dependencies
[group("Node.js")]
node-update:
    cd "{{ node_root }}" && npm update

# Lint the Node.js code with oxlint (the package.json lint script)
[group("Node.js")]
node-check fix="":
    cd "{{ node_root }}" && npm run lint {{ if fix == "" { "" } else { "-- --fix" } }}

# Check the Node.js code format with oxfmt (the package.json format:check script), or apply it, with --fix
[group("Node.js")]
node-check-format fix="":
    cd "{{ node_root }}" && {{ if fix == "" { "npm run format:check" } else { "npx --no -- oxfmt" } }}

# Type-check the TypeScript code with tsc (in build mode when tsconfig.json references other projects)
[group("Node.js")]
node-check-types:
    @cd "{{ node_root }}" && if [[ ! -f tsconfig.json ]]; then \
        echo "No tsconfig.json: nothing to type-check."; \
    elif grep -q '"references"' tsconfig.json; then \
        npx --no -- tsc -b; \
    else \
        npx --no -- tsc --noEmit; \
    fi
