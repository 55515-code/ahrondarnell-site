# Running an update

- Add each update as an idempotent `scripts/updateNN.mjs` script; print `already applied` when its changes are present.
- Open **Actions → update → Run workflow** on `main` in the GitHub app.
- Leave `script` as `all` to run every `update*.mjs` in sorted filename order, or enter one script filename such as `update02.mjs`.
- Expect an `applied: ...` or `... already applied` line, then `all checks passed`.
- The workflow commits and pushes only after every script and check succeeds; `no changes to commit` is a successful no-op.
- After the push, the log reports HTTP 200 or warns if the deploy has not finished within about three minutes.
- On the phone, open `https://1pointo.com/inner-eye/?v=2` and verify: draw; Play; Bind with an empty box; New mix confirmation; Play mix with a linkless mix; and a 2-song deck at spread 3.
