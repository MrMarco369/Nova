# Project Nova: Fix Brief v2 (25 December 2026)

Live site: https://nova.shabbirahmedmrmohsin.workers.dev/
Repo: https://github.com/MrMarco369/Nova
Event: Open Agentic Web Challenge. Deadline 11 January 2027, 8:00 AM PST. Stage 1 is pass/fail, and judges run the official checker themselves.

## Rules for the AI applying this

1. Do not trust earlier reports, including your own. Paste real command output for every claim.
2. Never write any API key into code, README, `.env.example`, public files or commits. Search the repo for `nvapi-` and `AQ.` before every commit.
3. Do not invent data, metrics or test results.
4. Items marked VERIFY: inspect first, change only if the problem is real.
5. Do not rebuild the architecture. Fix, test, report.

## What is verified and what is only claimed

Verified by me (outside reviewer):
- The live Cloudflare homepage now serves a static fallback text with a link to `agent-manifest.json` and `nova.network.json`. The new `index.html` is deployed.
- The homepage still shows no `og:image` in its meta tags.

Claimed in your report but NOT verified by me:
- Every line of code change, the 14 passing tests, and the live browser check.
- The GitHub copy I could read (stored 21 December) still showed 3 commits, the old README and no LICENSE. Changes may not be pushed.
- Cloudflare headers (`_headers`) actually applied.
- The official checker has never been run on any live URL.

## P0: Do in this order

### 1. Push everything to GitHub
Push all changes to `main`. Confirm the Cloudflare deployment is built from that commit.
- Acceptance: the GitHub root shows LICENSE, the new README and the new commits.

### 2. Run the official Stage 1 checker on the live URL
Use `stage1-check.yml` (GitHub Actions, "Run workflow", `scripted_only` = true). It needs no key. Then run again with a test key in the repo secret `CONFORMANCE_OTARI_API_KEY` and `scripted_only` = false.
- Acceptance: workflow ends green with `Result: PASS`. Paste the full log. Fix every FAIL and WARN other than the known S2 case.

### 3. VERIFY CORS and file serving on Cloudflare
Run `Nova_Test.html` against the live URL.
- Missing files must return 404, not the app's `index.html`. Check the `assets` config in `wrangler.jsonc` (a single-page-application fallback would hide missing files).
- `/runtime/sandbox-worker.js` must carry the CSP header from `_headers`.
- Acceptance: the test page shows 0 FAIL.

### 4. VERIFY the `public/runtime/runner.js` edit
Your report says 2 lines were changed. Other entries ship the runtime unchanged, and the README says "unchanged copy".
- Show the exact diff and the exact reason.
- Prefer undoing it and solving the confirmation behaviour in app code. If the edit stays, say so honestly in the README, and re-run the checker (R1 and P-checks).

### 5. VERIFY the batch fail-closed rule does not break the main flow
A batch with any write or irreversible action now throws.
- Run the real flow in a browser: ask a question, agents answer, save a brief (confirm), delete the brief (confirm).
- Acceptance: all steps work. Each write asks once and shows the full request.

### 6. Real model test with a visitor key
In a private window, add a test key through AI Model Settings. Ask one research question that uses 2 or more agents and one external peer.
- Acceptance: a real answer with cited registry IDs. The key never appears in network requests to peers. Delete the key afterwards.

## P1: Stage 2 score

- Design: build the three screens in the attached design file (home with one main journey, full-text consent, verified brief). Move inspectors and graphs under "Advanced".
- Idea: state one audience and one problem in the first sentence of the site, README and video. Several other entries are conformance checkers, so Nova should be pitched as research plus safe peer contact, not as a validator.
- Impact: show one worked example with a real registry question and a real cited answer. No invented prices or metrics.
- Optional after Stage 1 passes: other entries add themselves to `docs/agentic_websites.md` in the official repo by pull request. Whether this helps judging is unverified.

## Cleanup

- `.env.example` must hold placeholders only.
- Unused dependencies (`express`, `dotenv`, `@google/genai`): keep only if the container needs them.
- Add `og:image`, `og:url` and a canonical link using the Cloudflare URL.

## Submission checklist

- [ ] Public URL (free to access until judging ends, 18 January 2027)
- [ ] Text description
- [ ] YouTube video under 2 minutes, running in a browser, in English or with English translation
- [ ] Screenshots
- [ ] Project newly made or significantly updated after 11 November 2026
