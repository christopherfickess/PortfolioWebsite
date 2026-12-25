#!/usr/bin/env bash
# Replace the committed resume PDF with the one from the latest release of the
# private resume repository. The deploy pipeline runs this before the build.
# Needs gh, and RESUME_TOKEN: a token that can read that repository's contents.
#
# The committed PDF is kept only if RESUME_TOKEN is not set or no release exists
# yet. Any other problem is an error, so that an expired token stops the deploy
# instead of quietly putting an older resume back on the site.
set -euo pipefail
cd "$(dirname "$0")/.."
REPO=christopherfickess/resume
NAME=Christopher_Fickess_Resume.pdf
PDF=public/resume/$NAME

if [ -z "${RESUME_TOKEN:-}" ]; then
  echo "::warning::RESUME_TOKEN is not set, so the site uses the resume PDF committed in this repository. README.md explains how to set it."
  exit 0
fi
export GH_TOKEN=$RESUME_TOKEN

# Without access GitHub answers 404 here, and an empty list means no releases.
if ! count=$(gh api "repos/$REPO/releases?per_page=1" --jq length); then
  echo "::error::Can't read the releases of $REPO. RESUME_TOKEN may have expired, or it lacks Contents: Read on that repository."
  exit 1
fi
if [ "$count" = 0 ]; then
  echo "::warning::$REPO has no release yet, so the site uses the resume PDF committed in this repository."
  exit 0
fi

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
gh api "repos/$REPO/releases/latest" > "$tmp/release.json"
tag=$(jq -r .tag_name "$tmp/release.json")
asset=$(jq -r --arg name "$NAME" '.assets[] | select(.name == $name) | .id' "$tmp/release.json")
if [ -z "$asset" ]; then
  echo "::error::Release $tag of $REPO has no file named $NAME."
  exit 1
fi
gh api -H "Accept: application/octet-stream" "repos/$REPO/releases/assets/$asset" > "$tmp/resume.pdf"
if [ "$(head -c 5 "$tmp/resume.pdf")" != "%PDF-" ]; then
  echo "::error::The file in release $tag of $REPO is not a PDF."
  exit 1
fi

cp "$tmp/resume.pdf" "$PDF"
tools/render-resume-pages.sh
echo "Using the resume from release $tag."
