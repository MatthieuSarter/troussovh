# Stack-agnostic recipes, running the <stack>-<recipe> recipe of every stack (python, php, node) found in the current
# directory and its subprojects, then the bats-<recipe> one if any (see helpers/run-stacks.sh). Stack-specific
# arguments are only accepted when a single recipe runs.

_run_stacks := 'bash "' + source_directory() + '/helpers/run-stacks.sh"'

# Install the dependencies of every stack (python-install, php-install, node-install)
[group("Dependencies")]
[positional-arguments]
install *args:
    @{{ _run_stacks }} install "$@"

# Update the dependencies of every stack (python-update, php-update, node-update)
[group("Dependencies")]
[positional-arguments]
update *args:
    @{{ _run_stacks }} update "$@"

# Lint the code of every stack (python-check, php-check, node-check)
[group("Quality")]
check fix="":
    @{{ _run_stacks }} --all check {{ fix }}

# Check (or apply, with --fix) the code format of every stack (python-check-format, node-check-format)
[group("Quality")]
check-format fix="":
    @{{ _run_stacks }} --all check-format {{ fix }}

# Type-check the code of every stack (python-check-types, node-check-types)
[group("Quality")]
check-types:
    @{{ _run_stacks }} check-types

# Run the unit tests of every stack (python-utest, php-utest)
[group("Testing")]
[positional-arguments]
utest *args:
    @{{ _run_stacks }} utest "$@"

# Run the integration tests of every stack (python-itest, php-itest)
[group("Testing")]
[positional-arguments]
itest *args:
    @{{ _run_stacks }} itest "$@"

# Run all the tests of every stack (python-test, php-test, node-test), then the bats tests (bats-test)
[group("Testing")]
[positional-arguments]
test *args:
    @{{ _run_stacks }} test "$@"
