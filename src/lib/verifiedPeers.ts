export interface VerifiedPeer {
  id: string;
  label: string;
  networkUrl: string;
  siteUrl: string;
  origin: string;
  frontAgent: string;
  checkedAt: string;
  checkStatus: 'OK' | 'OK_WITH_WARNING';
  sharedBridgeReads: string[];
  warnings: string[];
  summary: string;
  rawOutputExcerpt: string;
}

export const VERIFIED_PEERS: VerifiedPeer[] = [
  {
    id: 'agent-customs',
    label: 'Agent Customs',
    networkUrl: 'https://montbaga.github.io/agent-customs/agent_customs',
    siteUrl: 'https://montbaga.github.io/agent-customs/',
    origin: 'https://montbaga.github.io',
    frontAgent: 'customs_officer',
    checkedAt: '2026-12-21',
    checkStatus: 'OK',
    sharedBridgeReads: [
      'get_desk_state',
      'inspect_agent_network',
      'get_inspection_details',
      'compare_networks',
    ],
    warnings: [],
    summary:
      'Independent security & instruction-safety inspection peer. Checks published manifests for conformance, hidden/harmful instructions, reachable origins, and privacy rules. All 4 shared bridge reads use callerOrigins: ["*"].',
    rawOutputExcerpt: `Partner network: https://montbaga.github.io/agent-customs/agent_customs
Caller origin: https://nova.example
Read: agent-manifest.json (200), agent_customs.network.json (200), links.json (200), bridge/action-bridge.html (200), bridge/bridge-actions.js (200)
Front agent: customs_officer (model alibaba/qwen3.8-flash, max_steps 12)
OK: https://montbaga.github.io/agent-customs/agent_customs can be called from https://nova.example.`,
  },
  {
    id: 'runglab-trust-peer',
    label: 'RungLab Trust Peer',
    networkUrl: 'https://agentic.runglab.dev/runglab_trust_peer',
    siteUrl: 'https://agentic.runglab.dev/',
    origin: 'https://agentic.runglab.dev',
    frontAgent: 'trust_router',
    checkedAt: '2026-12-21',
    checkStatus: 'OK_WITH_WARNING',
    sharedBridgeReads: [
      'get_peer_spec',
      'audit_mcp_schema',
      'validate_agent_manifest',
    ],
    warnings: [
      'WARNING: The bridge page at https://agentic.runglab.dev/bridge/action-bridge.html redirects to https://agentic.runglab.dev/bridge/action-bridge. The runtime follows it.',
    ],
    summary:
      'Independent MCP hygiene & MVP Profile 0.3 verification peer. Audits MCP001–MCP007 schemas, manifests, and _headers policies. All 3 shared bridge reads use callerOrigins: ["*"].',
    rawOutputExcerpt: `Partner network: https://agentic.runglab.dev/runglab_trust_peer
Caller origin: https://nova.example
Read: agent-manifest.json (200), runglab_trust_peer.network.json (200), links.json (200), bridge/action-bridge (200), bridge/bridge-actions.js (200)
Front agent: trust_router (model alibaba/qwen3.8-flash, max_steps 12)
WARNING: The bridge page at https://agentic.runglab.dev/bridge/action-bridge.html redirects to https://agentic.runglab.dev/bridge/action-bridge. The runtime follows it.
OK: https://agentic.runglab.dev/runglab_trust_peer can be called from https://nova.example.`,
  },
];

export const OFFICIAL_SPEC_META = {
  profile: 'MVP Profile 0.3',
  profileDate: '18 November 2026',
  repository: 'https://github.com/cognizant-ai-labs/agentic-web',
  commit: '59efd7299d35fc4b49153d3c8436178a2c523254',
  commitDate: '2026-12-21T02:14:47Z',
  runtimeCommit: '53a787c (2026-11-11)',
  criteriaVersion: '1.0.0',
  totalChecks: 28,
};
