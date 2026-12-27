#!/bin/sh
# Runs an npm script (check, test or build) for the apps changed since a commit: sh .github/run.sh test origin/main
# Without a commit, or with a change outside the app folders, it runs for all of them.
script=$1
if [ -n "$2" ] && files=$(git diff --name-only --no-renames "$2...HEAD") && ! echo "$files" | grep -qv '^v[123]/'; then
  for app in $(echo "$files" | cut -d/ -f1 | sort -u); do
    npm run "$script" -w "$app" || exit 1
  done
else
  npm run "$script"
fi
