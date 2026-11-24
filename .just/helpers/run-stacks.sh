#!/usr/bin/env bash
# Run a stack-agnostic recipe (test, install, check...) on every stack of the current directory and of its
# subprojects: for each directory holding a stack marker file, run the matching <stack>-<recipe> just recipe, then
# the bats-<recipe> one if the current justfile has it (bats tests, see run-bats.sh).
#
# Usage: run-stacks.sh [--all] <recipe> [args...]
#
# Arguments are forwarded to the <stack>-<recipe> recipes. As they are usually stack-specific (e.g. pytest options),
# passing some is an error when more than one recipe would run, unless --all says they are stack-agnostic (e.g. a
# --fix flag) and must be forwarded to every recipe.
#
# Subprojects are the directories below the current one holding a marker file, ignoring the paths excluded by
# .gitignore and .repolinterignore files. A subproject's recipe runs from its own justfile if it has one, else from
# the current justfile with <stack>_root pointing to the subproject.

# The "<stack>:<marker file>" pairs, in run order (no associative array: macOS still ships bash 3.2).
STACKS=(python:pyproject.toml php:composer.json node:package.json)

# Print the directories holding a stack marker file, relative to the current directory ("." first).
list_project_dirs() {
    local pathspecs=() entry
    if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
        echo "."
        return
    fi
    for entry in "${STACKS[@]}"; do
        pathspecs+=(":(glob)**/${entry#*:}")
    done
    {
        echo "."
        comm -23 \
            <(git ls-files --cached --others --exclude-standard -- "${pathspecs[@]}" | LC_ALL=C sort -u) \
            <(git ls-files --cached --others --ignored --exclude-per-directory=.repolinterignore \
                -- "${pathspecs[@]}" | LC_ALL=C sort -u) |
            while read -r file; do
                [[ -f "$file" ]] && dirname "$file"
            done
    } | LC_ALL=C sort -u
}

# Run just from the directory owning a project directory's recipes, with the given arguments.
# Args: <project dir> <stack> <just arguments...>
run_just_for() {
    local dir=$1 stack=$2
    shift 2
    if [[ "$dir" == "." ]]; then
        just "$@"
    elif [[ -f "$dir/justfile" ]]; then
        (cd "$dir" && just "$@")
    else
        just --set "${stack}_root" "$dir" "$@"
    fi
}

# Print the "<dir> <stack>" targets having a <stack>-<recipe> recipe, one per line.
# Args: <recipe>
list_targets() {
    local recipe=$1 dir entry stack
    while read -r dir; do
        for entry in "${STACKS[@]}"; do
            stack=${entry%%:*}
            if [[ -f "$dir/${entry#*:}" ]] \
                && run_just_for "$dir" "$stack" --show "$stack-$recipe" >/dev/null 2>&1; then
                echo "$dir $stack"
            fi
        done
    done < <(list_project_dirs)
    # The bats tests aren't a subproject: they run last, from the current directory, when its justfile has a
    # bats-<recipe> recipe (bats.just is only installed in repositories having bats test files).
    if run_just_for . bats --show "bats-$recipe" >/dev/null 2>&1; then
        echo ". bats"
    fi
}

main() {
    local forward_to_all=false recipe target dir stack
    local targets=()
    if [[ "${1:-}" == "--all" ]]; then
        forward_to_all=true
        shift
    fi
    recipe=${1:?Usage: run-stacks.sh [--all] <recipe> [args...]}
    shift
    while read -r target; do
        targets+=("$target")
    done < <(list_targets "$recipe")
    if [[ ${#targets[@]} -eq 0 ]]; then
        echo "No ${recipe} recipe available for this repository." >&2
        return 1
    fi
    if [[ $# -gt 0 && ${#targets[@]} -gt 1 && "$forward_to_all" == false ]]; then
        echo "Arguments are stack-specific, but ${#targets[@]} ${recipe} recipes would run:" >&2
        printf '  %s\n' "${targets[@]}" >&2
        echo "Run the <stack>-${recipe} recipe instead, from the subproject directory." >&2
        return 1
    fi
    for target in "${targets[@]}"; do
        read -r dir stack <<<"$target"
        echo "==> ${stack}-${recipe} (${dir})"
        run_just_for "$dir" "$stack" "$stack-$recipe" "$@" || return 1
    done
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
    set -euo pipefail
    main "$@"
fi
