name: update

on:
  workflow_dispatch:

permissions:
  contents: write

concurrency:
  group: update-inner-eye
  cancel-in-progress: false

jobs:
  update:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v5
        with:
          ref: main

      - uses: actions/setup-node@v5
        with:
          node-version: 22

      # Runs only idempotent patch scripts, named explicitly.
      # Do NOT add update01.mjs — it is not idempotent and exits 1 on rerun.
      - name: Run update scripts
        run: |
          set -uo pipefail
          status=0
          for s in scripts/update02.mjs; do
            if [ ! -f "$s" ]; then
              echo "::error title=Missing script::$s not found"
              status=1
              continue
            fi
            echo "::group::$s"
            if node "$s"; then
              echo "ok $s"
            else
              echo "::error title=Patch missed anchor::$s exited non-zero — see MISSED line above"
              status=1
            fi
            echo "::endgroup::"
          done
          exit $status

      - name: Run checks
        run: node scripts/check.mjs

      - name: Commit and push if changed
        run: |
          set -euo pipefail
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add -A -- public/inner-eye
          if git diff --cached --quiet; then
            echo "no changes to commit"
            exit 0
          fi
          git diff --cached --stat
          git commit -m "chore(inner-eye): apply pending update scripts"
          for attempt in 1 2 3; do
            git push && exit 0
            echo "push rejected (attempt $attempt) — rebasing on origin/main"
            git pull --rebase origin main
          done
          echo "::error::could not push after 3 attempts"
          exit 1