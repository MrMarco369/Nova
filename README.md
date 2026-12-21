# Project Nova — Open Agentic Web Platform

Project Nova is an Open Agentic Web multi-agent business research and interoperability platform built against **MVP Profile 0.3 (18 November 2026)** from [`cognizant-ai-labs/agentic-web`](https://github.com/cognizant-ai-labs/agentic-web) (pinned commit `59efd7299d35fc4b49153d3c8436178a2c523254`).

## What Is Implemented
- **Published Agent Bundle (`public/` → `dist/`):** `agent-manifest.json`, `nova.hocon`, resolved `nova.network.json`, `links.json`, `agent-mcp.json`, `.well-known/nsdeploy.json`, `.well-known/nsdeploy-agent.json`, `bridge/action-bridge.html`, `bridge/agent-manifest.json`, `bridge/bridge-actions.js`, `site-actions.js`, `_headers`, and `public/runtime/`.
- **5-Agent Neuro SAN Network (`public/nova.hocon`):**
  - `nova_coordinator` (`front_man`) — routes requests, synthesizes verified evidence, reports incomplete operations.
  - `research_agent` — queries the static 218-site official public registry (`public/data/agentic_registry.json`, parsed from `docs/agentic_websites.md` at commit `59efd7299d35fc4b49153d3c8436178a2c523254`).
  - `analysis_agent` — compares 2 to 4 registry entries side-by-side without inventing prices, SLAs, or metrics.
  - `discovery_agent` — delegates consent-gated inspection requests to two verified external peers.
  - `verification_agent` — verifies cited registry IDs before saving briefs and gates write/irreversible actions behind explicit proposal-bound confirmation.
- **10 Registered Local Website Actions (`public/site-actions.js`):** 5 `read`, 3 `write`, 2 `irreversible` — with fail-closed JSON Schema validation and `localStorage` read-back persistence checks.
- **3 Read-Only Bridge Actions (`public/bridge/bridge-actions.js`):** `get_registry_overview`, `search_registry`, `inspect_registry_entry`.
- **Verified External Peers (`check_partner.mjs`, 2026-12-21):**
  - `https://montbaga.github.io/agent-customs/agent_customs` (Agent Customs) — `OK`, 0 warnings.
  - `https://agentic.runglab.dev/runglab_trust_peer` (RungLab Trust Peer) — `OK`, 1 redirect warning on `action-bridge.html`.
- **12-Screen Mobile-First UI:** Overview, Dashboard, Agent Workspace, Agent Discovery, Manifest Inspector, Network Explorer, External Connections, Consent & Permissions, Execution History, AI Model Settings (BYOK + delete profiles), Security & Privacy, and Documentation.

## Local Development & Tests (Works on a Fresh Clone)

```bash
npm install
npm test              # Runs unit & integration tests (validators + 10 actions + confirmation gate + bridge)
npm run lint          # TypeScript check (tsc --noEmit)
npm run build         # Builds production bundle into dist/
npm run dev           # Local Vite dev server (http://localhost:3000)
```

## Upstream Official Tools (Pinned Commit)

Clone the official `agentic-web` repo next to this project at the pinned commit before running upstream scripts:

```bash
git clone https://github.com/cognizant-ai-labs/agentic-web.git ../agentic-web
git -C ../agentic-web checkout 59efd7299d35fc4b49153d3c8436178a2c523254

# Rebuild or verify the published agent network bundle
node ../agentic-web/skills/agentify-website/scripts/build_network.mjs public/nova.hocon --manifest public/agent-manifest.json
node ../agentic-web/skills/agentify-website/scripts/build_network.mjs public/nova.hocon --manifest public/agent-manifest.json --check

# Serve dist/ locally with required CORS & sandbox-worker CSP headers
node ../agentic-web/skills/agentify-website/scripts/serve_site.mjs dist --port 8083

# Verify external partners
node ../agentic-web/skills/agentify-website/scripts/check_partner.mjs https://montbaga.github.io/agent-customs/agent_customs --origin https://YOUR_PUBLIC_ORIGIN
node ../agentic-web/skills/agentify-website/scripts/check_partner.mjs https://agentic.runglab.dev/runglab_trust_peer --origin https://YOUR_PUBLIC_ORIGIN

# Official Stage 1 conformance checker (requires Node.js 22+ and Chrome/Chromium 120+)
CONFORMANCE_OTARI_API_KEY=<low-spend-test-key> node ../agentic-web/conformance/check_site.mjs https://YOUR_PUBLIC_HTTPS_URL/
```

## Production Hosting Note (CORS & CSP Headers)
Live header checks on `https://novahub9.ai.studio/` (2026-12-21) returned `HTTP/2 200` with correct MIME types for published files, **but without `Access-Control-Allow-Origin: *` or the `/runtime/sandbox-worker.js` CSP header** because AI Studio static hosting does not apply `public/_headers`.

For Stage 1 conformance (`M2`, `N2`), deploy `dist/` to a static host that honors `public/_headers`, such as **Cloudflare Pages** or **Netlify** (free tier):
- **Build command:** `npm run build`
- **Publish directory:** `dist`
- **Node version:** `22`

## Security Controls & Honest Limitations
- **Write & Irreversible Confirmation (`src/lib/actionConfirmGate.ts`):** Every `write` and `irreversible` local action must be invoked **separately** and approved via an explicit dialog displaying action name, effect, origin, destination (`localStorage`), and complete immutable arguments. Multi-action batches containing any `write` or `irreversible` action fail closed (never delegated to `defaultReview`).
- **2-Line Site-Owner Runtime Edit (`public/runtime/runner.js`):** Upstream `runner.js` only calls `confirmWebsiteActions` for `irreversible` actions. Project Nova applies the minimal 2-line edit (permitted by `public/runtime/README.md`) so `write` actions also pass through `confirmWebsiteActions` per MVP Profile 0.3 §3.1.
- **Full-Text Peer Consent Dialog (`src/components/RuntimePanel.tsx`):** Before contacting any external peer, an app-level dialog displays the exact destination origin and the **complete, untruncated outgoing request** (solving the upstream runtime's 140-character preview limit).
- **Storage Persistence Verification (`public/site-actions.js` & `src/App.tsx`):** `saveWorkspace()` verifies writes via `localStorage` read-back and returns `{ ok: false }` on errors, missing storage, or stale version instead of returning false success.
- **BYOK Isolation:** API keys stay in the visitor's browser, are sent only to the selected CORS-enabled model router, and are never included in public manifests, network files, or peer requests. On `localhost`/`127.0.0.1`/`[::1]`, the upstream runtime mirrors BYOK keys to a local cookie.
- **Official Stage 1 Status:** Local file checks (`S1`, `M1–M5`, `L1`, `N1–N12`, `F1`, `R1`) pass against `serve_site.mjs dist`, while live public HTTPS Stage 1 browser conformance (`P1–P6`) is pending execution via `.github/workflows/conformance.yml`.
