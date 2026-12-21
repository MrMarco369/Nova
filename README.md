# Project Nova — Open Agentic Web Platform

Project Nova is an Open Agentic Web multi-agent business research and interoperability platform built against **MVP Profile 0.3 (18 November 2026)** from [`cognizant-ai-labs/agentic-web`](https://github.com/cognizant-ai-labs/agentic-web) (commit `59efd7299d35fc4b49153d3c8436178a2c523254`).

## What Is Implemented
- **Published Agent Bundle (`public/` → `dist/`):** `agent-manifest.json`, `nova.hocon`, resolved `nova.network.json`, `links.json`, `agent-mcp.json`, `.well-known/nsdeploy.json`, `.well-known/nsdeploy-agent.json`, `bridge/action-bridge.html`, `bridge/agent-manifest.json`, `bridge/bridge-actions.js`, `site-actions.js`, and an unchanged copy of `skills/agentify-website/runtime/`.
- **5-Agent Neuro SAN Network:**
  - `nova_coordinator` (`front_man`) — routes requests, synthesizes verified evidence, reports incomplete operations.
  - `research_agent` — queries the static 218-site official public registry (`public/data/agentic_registry.json`, parsed from `docs/agentic_websites.md` at commit `59efd7299d35fc4b49153d3c8436178a2c523254`).
  - `analysis_agent` — compares 2 to 4 registry entries side-by-side without inventing prices, SLAs, or metrics.
  - `discovery_agent` — delegates consent-gated inspection requests to two verified external peers.
  - `verification_agent` — verifies cited registry IDs before saving briefs and isolates irreversible brief deletion behind explicit confirmation.
- **Verified External Peers (`check_partner.mjs`, 2026-12-21):**
  - `https://montbaga.github.io/agent-customs/agent_customs` (Agent Customs) — `OK`, 0 warnings.
  - `https://agentic.runglab.dev/runglab_trust_peer` (RungLab Trust Peer) — `OK`, 1 redirect warning on `action-bridge.html`.
- **12-Screen Mobile-First UI:** Overview, Dashboard, Agent Workspace (live official browser runtime), Agent Discovery (with live consent-gated manifest prober), Manifest Inspector, Agent Network Explorer (interactive SVG graph), External Connections, Consent & Permissions, Execution History, AI Model Settings (BYOK + delete profiles), Security & Privacy (with client-side secret scanner), and Documentation.

## Official Commands

```bash
# Run unit tests
npx --yes tsx --test src/lib/validators.test.ts

# Rebuild and check the agent network bundle
node skills/agentify-website/scripts/build_network.mjs public/nova.hocon --manifest public/agent-manifest.json
node skills/agentify-website/scripts/build_network.mjs public/nova.hocon --manifest public/agent-manifest.json --check

# Serve locally with required CORS & sandbox-worker CSP headers
node skills/agentify-website/scripts/serve_site.mjs dist --host 127.0.0.1 --port 8083

# Verify partners
node skills/agentify-website/scripts/check_partner.mjs https://montbaga.github.io/agent-customs/agent_customs --origin https://YOUR_ORIGIN
node skills/agentify-website/scripts/check_partner.mjs https://agentic.runglab.dev/runglab_trust_peer --origin https://YOUR_ORIGIN

# Official Stage 1 conformance checker (requires Node.js 22+ and Chrome/Chromium 120+)
CONFORMANCE_OTARI_API_KEY=<low-spend-test-key> node conformance/check_site.mjs https://YOUR_PUBLIC_URL/
```

## Security & Honest Limitations
- BYOK API keys stay inside the visitor's browser, are sent only to the selected CORS-enabled model router, and are never included in public manifests, network definitions, or peer requests.
- On `localhost`, `127.0.0.1`, and `[::1]`, the official reference runtime mirrors BYOK keys to a cookie readable by other local pages.
- Both `write` and `irreversible` local actions now require explicit visitor confirmation displaying action name, effect, origin, destination, and complete arguments before running.
- `saveWorkspace()` verifies localStorage persistence via read-back and returns `{ ok: false }` instead of fake success when storage is unavailable or fails.
- Consent cards show only the first 140 characters of a request; the partner receives the entire request.
- Official `conformance/check_site.mjs` Stage 1 execution with Chrome and a live public HTTPS URL has **not** yet been run from this build container (see `.github/workflows/conformance.yml`, pinned to commit `59efd7299d35fc4b49153d3c8436178a2c523254`).
