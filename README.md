# Project Nova — Find & Check AI Websites for Small Business Owners and Freelancers

Project Nova helps small business owners and freelancers find agent-ready websites from the official 218-site registry, check verified partner sites after approving the full request, and write short reports with proof.

Built against **Open Agentic Web MVP Profile 0.3 (18 November 2026)** from [`cognizant-ai-labs/agentic-web`](https://github.com/cognizant-ai-labs/agentic-web) (pinned commit `59efd7299d35fc4b49153d3c8436178a2c523254`).

- **Live deployment:** https://nova.shabbirahmedmrmohsin.workers.dev/
- **Repository:** https://github.com/MrMarco369/Nova

## What Makes Project Nova Useful (Phase 1 Foundation)
1. **4 Focused Agents:** `coordinator` (front man), `finder` (registry search), `checker` (partner site checks with permission), and `reporter` (cited reports only) operating over the real 218-site public registry (`2026-12-21T02:14:47Z`).
2. **Full-Text Peer Consent:** Without modifying `public/runtime/`, Project Nova overrides `engine.onConsent` in `RuntimePanel.tsx` (replacing the runtime's default 140-character preview card) to display the exact destination address and the **complete, untruncated `requestText`** before contacting `Agent Customs` or `RungLab Trust Peer`.
3. **Unmodified Official Runtime & Strict Approvals:** `public/runtime/runner.js` (and the entire `public/runtime/` folder) is **100% unmodified** from upstream commit `59efd7299d35fc4b49153d3c8436178a2c523254`. Saving (`save_report`) enforces its own full-content approval inside `public/site-actions.js` (deduplicated to save strictly once; blocked from cross-origin/bridge callers). Deleting (`delete_report`) is confirmed **once** by the official runtime's `confirmWebsiteActions` dialog.

## Worked Real Example (Zero Invented Metrics)
Using `public/data/agentic_registry.json` (`docs/agentic_websites.md` at commit `59efd7299d35fc4b49153d3c8436178a2c523254`):
- **Question:** *"Compare Agent Customs and RungLab Trust Peer using grounded registry data."*
- **Cited entries:**
  - `agent-customs-004` (**Agent Customs**, author: Monty Bagati, category: Trust & Security) — peer-callable bridge (`callableByPeersHint: true`), local/no-key hint not stated (`noKeyOrLocalHint: false`).
  - `runglab-trust-peer-027` (**RungLab Trust Peer**, author: RungLab, category: Trust & Security) — peer-callable bridge (`callableByPeersHint: true`), workbench usable without an AI key (`noKeyOrLocalHint: true`).
- **Explicit limitation:** Registry entries do not include SLA, live uptime, or independent pricing guarantees.

## Published Bundle & 4 Grounded Actions
- **Files (`public/` → `dist/`):** `agent-manifest.json`, `nova.hocon`, resolved `nova.network.json`, `links.json`, `agent-mcp.json`, `.well-known/nsdeploy.json`, `.well-known/nsdeploy-agent.json`, `bridge/action-bridge.html`, `bridge/agent-manifest.json`, `bridge/bridge-actions.js`, `site-actions.js`, `og-image.jpg`, `404.html`, `_headers`, and unmodified `public/runtime/`.
- **4 local actions (`public/site-actions.js`):**
  - `search_registry` (`read`)
  - `compare_sites` (`read`)
  - `save_report` (`write` — mandatory internal full-content approval, deduplicated)
  - `delete_report` (`irreversible` — confirmed once by unmodified official runtime)
- **2 read-only bridge actions (`public/bridge/bridge-actions.js`):** `search_registry`, `compare_sites` (`save_report` and `delete_report` are never exposed through the bridge).

## Local Development & Tests (Fresh Clone)

```bash
npm install
npm test      # Phase 1 tests: 5 required proofs + validators + storage failures + confirmation gate + bridge
npm run lint  # TypeScript check (tsc --noEmit)
npm run build # Production build into dist/
npm run dev   # Local Vite dev server (http://localhost:3000)
```

## Official Upstream Tools (Pinned Commit)

```bash
git clone https://github.com/cognizant-ai-labs/agentic-web.git ../agentic-web
git -C ../agentic-web checkout 59efd7299d35fc4b49153d3c8436178a2c523254

node ../agentic-web/skills/agentify-website/scripts/build_network.mjs public/nova.hocon --manifest public/agent-manifest.json --check
node ../agentic-web/skills/agentify-website/scripts/serve_site.mjs dist --port 8083
CONFORMANCE_OTARI_API_KEY=<low-spend-test-key> node ../agentic-web/conformance/check_site.mjs https://nova.shabbirahmedmrmohsin.workers.dev/
```

## Verified Live Hosting Status (Cloudflare Workers)
Checked directly on `https://nova.shabbirahmedmrmohsin.workers.dev/` (2026-12-24):
- Public JSON files (`agent-manifest.json`, `nova.network.json`, `nova.hocon`, `links.json`, `agent-mcp.json`, `.well-known/*`, `bridge/agent-manifest.json`, `data/agentic_registry.json`): **`HTTP/2 200`** with **`Access-Control-Allow-Origin: *`**.
- `/runtime/sandbox-worker.js`: **`HTTP/2 200`** with strict **`Content-Security-Policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'`**.
- Missing files returned `200 text/html` before `wrangler.jsonc` was added; **`wrangler.jsonc` (`"not_found_handling": "404-page"`) + `public/404.html`** fixes that once redeployed from the latest commit.
- Note: `/bridge/action-bridge.html` returns `HTTP/2 307` → `/bridge/action-bridge` due to Cloudflare's default `auto-trailing-slash` handling (kept so `/` continues serving `index.html`).

## Security & Honest Status
- `public/runtime/runner.js` is **100% unmodified** (zero diff against official upstream commit `59efd7299d35fc4b49153d3c8436178a2c523254`).
- Zero API keys exist in client code, public files, or `.env.example` (placeholders only).
- On `localhost`/`127.0.0.1`/`[::1]`, the upstream runtime mirrors BYOK keys to a local cookie.
- Official Stage 1 browser conformance (`P1–P6`) against the live Cloudflare URL must be run via `.github/workflows/conformance.yml` after pushing this commit.
