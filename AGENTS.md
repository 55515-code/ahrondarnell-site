# AGENTS.md — ahrondarnell-site

## What this repo is
Astro 5 static site for 1pointo.com. Deployed by Cloudflare Pages from `main`
(`wrangler.toml`: `pages_build_output_dir = "dist"`). Inside `public/inner-eye/`
is a standalone no-build app: `index.html` (or index.html + inner-eye.css +
inner-eye.js after the split), plus `manifest.webmanifest` and two icons.

## Rules for every change
- Never add a build step, package, or framework to `public/inner-eye/`. Plain
  HTML, CSS and classic-script JS only. No ES modules in the app script.
- Do not reformat or reorganise code you were not asked to change. Pure moves
  stay pure moves: same bytes, new file.
- Keep `scripts/check.mjs` zero-dependency (node: built-ins only) and passing.
  It is the only test in the repo; run `node scripts/check.mjs` before you finish.
- CSP for `/inner-eye/` lives in `public/_headers`. Any new external origin must
  be added there or the browser blocks it. There must be exactly one
  Content-Security-Policy line per path.
- localStorage keys are versioned `iye.*.v5`. A change to stored shape bumps the
  version and states what happens to old data. Never export or persist tokens.
- No secrets in the repo or in PR text. Never print API keys or tokens.
- Small, single-purpose PRs. State what you did NOT change.

## Verify (always)