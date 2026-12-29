#!/usr/bin/env bash
set -euo pipefail

name="wxcc-release-record-$1"
target_dir="$(dirname "$WXCC_PREVIOUS_RECORD")"
workflow_id="$(gh api "repos/$GITHUB_REPOSITORY/actions/workflows/flow-cicd.yml" --jq .id)"
runs="$(gh api --paginate --slurp --method GET "repos/$GITHUB_REPOSITORY/actions/artifacts" \
  -f name="$name" -f per_page=100 | jq -r '
    [.[].artifacts[] | select(.expired == false and .workflow_run.head_branch == "main")]
    | sort_by(.created_at, .id) | reverse[] | .workflow_run.id')"

# Accept records only from this release workflow on main, including partially successful runs.
while IFS= read -r run; do
  [[ -n "$run" ]] || continue
  release_run="$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$run" --jq \
    "select(.workflow_id == $workflow_id and (.event == \"push\" or .event == \"workflow_dispatch\")) | .id")"
  [[ -n "$release_run" ]] || continue
  mkdir -p "$target_dir"
  gh run download "$release_run" --name "$name" --dir "$target_dir" --repo "$GITHUB_REPOSITORY"
  test -s "$WXCC_PREVIOUS_RECORD"
  exit 0
done <<< "$runs"

echo "No earlier release record was found for $1."
