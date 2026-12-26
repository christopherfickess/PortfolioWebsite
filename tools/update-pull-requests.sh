#!/usr/bin/env bash
# Merges main into the branch of every open pull request, then starts the checks
# on it. .github/workflows/update-pull-requests.yml runs this when main moves.
# Needs GH_TOKEN and GITHUB_REPOSITORY (owner/name).
set -euo pipefail

# Only branches in this repository: the token can't push to a fork.
pull_requests=$(gh api --paginate "repos/$GITHUB_REPOSITORY/pulls?state=open&base=main&per_page=100" \
  --jq '.[] | select(.head.repo.full_name == .base.repo.full_name) | "\(.number) \(.head.ref)"')

while read -r number branch; do
  [ -n "$number" ] || continue

  # Prints the merge commit's id, or nothing if the branch is already up to date.
  if ! merge_commit=$(gh api -X POST "repos/$GITHUB_REPOSITORY/merges" \
      -f base="$branch" -f head=main -f commit_message="Merge main into $branch" --jq .sha); then
    echo "::warning::Couldn't update #$number. It either conflicts with main, or main changed a workflow file, which this token may not push. Update it by hand."
    continue
  fi
  if [ -z "$merge_commit" ]; then
    echo "#$number is already up to date."
    continue
  fi

  # GitHub doesn't start checks by itself for a push made with this token.
  # Deploy only deploys from main, so on this branch it only tests and builds.
  if gh workflow run deploy.yml --repo "$GITHUB_REPOSITORY" --ref "$branch"; then
    echo "Updated #$number and started its checks."
  else
    echo "::warning::Updated #$number, but couldn't start its checks."
  fi
done <<< "$pull_requests"
