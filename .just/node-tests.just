node_root := "."

# Run the Node.js tests (the package.json test script, gated by its coverage thresholds)
[group("Testing")]
node-test:
    cd "{{ node_root }}" && npm test
