node_root := "."

# Run the Node.js tests (the package.json test script, gated by its coverage thresholds); a no-op without one, e.g.
# a package.json only holding the JS lint tooling of another stack (node-tests-config flags a missing script)
[group("Testing")]
node-test:
    cd "{{ node_root }}" && npm test --if-present
