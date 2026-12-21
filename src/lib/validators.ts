import type { ActionCatalogItem, ActionEffect, AgentManifest, CheckFinding } from './types';

export const ACTION_CATALOG: ActionCatalogItem[] = [
  {
    name: 'get_registry_overview',
    effect: 'read',
    sharedViaBridge: true,
    ownerAgent: 'nova_coordinator, research_agent',
    description: 'Reads summary counts, source commit SHA, and category distribution from the 218-site public registry.',
    confirmation: 'No dialog required (read-only public dataset).',
  },
  {
    name: 'search_registry',
    effect: 'read',
    sharedViaBridge: true,
    ownerAgent: 'research_agent, discovery_agent',
    description: 'Filters public registry entries by query, category, peer-callable hint, or browser-local hint.',
    confirmation: 'No dialog required (read-only public dataset).',
  },
  {
    name: 'inspect_registry_entry',
    effect: 'read',
    sharedViaBridge: true,
    ownerAgent: 'research_agent, analysis_agent, discovery_agent, verification_agent',
    description: 'Reads complete metadata and verification caveats for one registry entry.',
    confirmation: 'No dialog required (read-only public dataset).',
  },
  {
    name: 'compare_registry_entries',
    effect: 'read',
    sharedViaBridge: false,
    ownerAgent: 'analysis_agent',
    description: 'Returns side-by-side grounded registry fields for 2 to 4 sites without inventing prices or ratings.',
    confirmation: 'No dialog required (read-only local comparison).',
  },
  {
    name: 'get_workspace_briefs',
    effect: 'read',
    sharedViaBridge: false,
    ownerAgent: 'research_agent, verification_agent',
    description: 'Reads locally saved research briefs, pinned entry IDs, and the workspace version counter.',
    confirmation: 'No dialog required (origin-scoped local read).',
  },
  {
    name: 'save_research_brief',
    effect: 'write',
    sharedViaBridge: false,
    ownerAgent: 'verification_agent',
    description: 'Creates a locally stored research brief after checking every cited ID exists in the registry.',
    confirmation: 'Reversible write (runs without modal in patched runtime; audited in Execution History).',
  },
  {
    name: 'update_brief_note',
    effect: 'write',
    sharedViaBridge: false,
    ownerAgent: 'verification_agent',
    description: 'Updates an analyst note on an existing saved research brief in localStorage.',
    confirmation: 'Reversible write (runs without modal in patched runtime; audited in Execution History).',
  },
  {
    name: 'pin_registry_entry',
    effect: 'write',
    sharedViaBridge: false,
    ownerAgent: 'verification_agent',
    description: 'Pins or unpins a verified registry site in the local workspace shortlist.',
    confirmation: 'Reversible write (runs without modal in patched runtime; audited in Execution History).',
  },
  {
    name: 'remove_research_brief',
    effect: 'irreversible',
    sharedViaBridge: false,
    ownerAgent: 'verification_agent',
    description: 'Permanently deletes one saved research brief from local browser storage (version-guarded).',
    confirmation: 'Mandatory runtime confirmation dialog with read-only precheck before execution.',
  },
  {
    name: 'clear_saved_briefs',
    effect: 'irreversible',
    sharedViaBridge: false,
    ownerAgent: 'verification_agent',
    description: 'Permanently deletes all saved research briefs from local browser storage (version-guarded).',
    confirmation: 'Mandatory runtime confirmation dialog with read-only precheck before execution.',
  },
];

const SECRET_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'OpenAI/OpenRouter style key (sk-...)', regex: /\bsk-(?:or-v1-|proj-)?[A-Za-z0-9_-]{16,}\b/g },
  { label: 'Google API key (AIza...)', regex: /\bAIza[0-9A-Za-z_-]{20,}\b/g },
  { label: 'GitHub token (ghp_/github_pat_)', regex: /\b(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g },
  { label: 'Anthropic key (sk-ant-...)', regex: /\bsk-ant-[A-Za-z0-9_-]{16,}\b/g },
  { label: 'Bearer token header value', regex: /Bearer\s+[A-Za-z0-9._-]{20,}/gi },
];

export function scanTextForSecrets(text: string): { clean: boolean; findings: Array<{ label: string; count: number }> } {
  if (!text) return { clean: true, findings: [] };
  const findings: Array<{ label: string; count: number }> = [];
  for (const pattern of SECRET_PATTERNS) {
    const matches = text.match(pattern.regex);
    if (matches && matches.length > 0) {
      findings.push({ label: pattern.label, count: matches.length });
    }
  }
  return { clean: findings.length === 0, findings };
}

export function redactSecrets(text: string): string {
  if (!text) return '';
  let result = text;
  for (const pattern of SECRET_PATTERNS) {
    result = result.replace(pattern.regex, '[REDACTED]');
  }
  return result;
}

export function validateHttpsUrl(
  rawUrl: string,
  options: { allowLoopback?: boolean } = {}
): { ok: boolean; normalized?: string; origin?: string; error?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { ok: false, error: 'URL is required.' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Enter a valid absolute URL including https://.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'URLs containing embedded credentials are not allowed.' };
  }
  const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
  if (parsed.protocol === 'https:') {
    return { ok: true, normalized: parsed.href, origin: parsed.origin };
  }
  if (parsed.protocol === 'http:' && options.allowLoopback && isLoopback) {
    return { ok: true, normalized: parsed.href, origin: parsed.origin };
  }
  return { ok: false, error: 'Production Open Agentic Web endpoints must use HTTPS.' };
}

export function classifyActionEffect(actionName: string): ActionEffect {
  const found = ACTION_CATALOG.find((item) => item.name === actionName);
  return found ? found.effect : 'irreversible';
}

export function isOriginAllowed(
  origin: string,
  allowedPeers: string[] = [],
  peerPolicy?: AgentManifest['peer_policy']
): { allowed: boolean; reason: string } {
  let normalizedOrigin = '';
  try {
    normalizedOrigin = new URL(origin).origin;
  } catch {
    return { allowed: false, reason: 'Invalid origin URL.' };
  }

  const denyList = Array.isArray(peerPolicy?.deny_origins) ? peerPolicy!.deny_origins : [];
  if (denyList.includes(normalizedOrigin) || denyList.includes('*')) {
    return { allowed: false, reason: `${normalizedOrigin} is explicitly listed in peer_policy.deny_origins.` };
  }

  if (allowedPeers.includes(normalizedOrigin)) {
    return { allowed: true, reason: `${normalizedOrigin} is listed in allowed_peers.` };
  }

  if (peerPolicy?.mode === 'open') {
    return { allowed: true, reason: `peer_policy.mode is "open" (visitor consent still required before contact).` };
  }

  return {
    allowed: false,
    reason: `${normalizedOrigin} is blocked because peer_policy.mode is "${peerPolicy?.mode || 'closed'}" and the origin is not in allowed_peers.`,
  };
}

export function validateManifest(raw: unknown): CheckFinding[] {
  const findings: CheckFinding[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    findings.push({
      code: 'M1',
      id: 'manifest.read',
      status: 'FAIL',
      message: 'Manifest must be a valid JSON object.',
    });
    return findings;
  }

  const manifest = raw as AgentManifest;
  findings.push({
    code: 'M1',
    id: 'manifest.read',
    status: 'PASS',
    message: 'agent-manifest.json parsed as a JSON object.',
  });

  if (!Array.isArray(manifest.networks) || manifest.networks.length === 0) {
    findings.push({
      code: 'M3',
      id: 'manifest.networks',
      status: 'FAIL',
      message: 'Manifest must include a non-empty networks array.',
    });
  } else {
    const invalid = manifest.networks.filter(
      (n) => !n || typeof n.name !== 'string' || !n.name.trim() || typeof n.front_man !== 'string' || !n.front_man.trim() || typeof n.hocon !== 'string' || !n.hocon.trim()
    );
    if (invalid.length > 0) {
      findings.push({
        code: 'M3',
        id: 'manifest.networks',
        status: 'FAIL',
        message: 'Every network entry must define name, front_man, and hocon.',
      });
    } else {
      findings.push({
        code: 'M3',
        id: 'manifest.networks',
        status: 'PASS',
        message: `Lists ${manifest.networks.length} valid network(s): ${manifest.networks.map((n) => `${n.name} (front_man: ${n.front_man})`).join(', ')}.`,
      });
    }
  }

  const router = manifest.llm_router;
  if (!router || (!router.base_url && !router.byok_router)) {
    findings.push({
      code: 'M4',
      id: 'manifest.router',
      status: 'WARN',
      message: 'No llm_router.base_url or byok_router declared; page check must confirm a working router.',
    });
  } else {
    findings.push({
      code: 'M4',
      id: 'manifest.router',
      status: 'PASS',
      message: `Router declared (default: ${router.base_url || 'none'}, BYOK: ${router.byok_router || 'none'}, mock: ${String(Boolean(router.mock))}).`,
    });
  }

  if (!manifest.peer_policy) {
    findings.push({
      code: 'M5',
      id: 'manifest.peer_policy',
      status: 'FAIL',
      message: 'Manifest is missing peer_policy.',
    });
  } else {
    const mode = typeof manifest.peer_policy === 'object' ? manifest.peer_policy.mode : String(manifest.peer_policy);
    findings.push({
      code: 'M5',
      id: 'manifest.peer_policy',
      status: 'PASS',
      message: `peer_policy mode is "${mode || 'unspecified'}" with ${(manifest.allowed_peers || []).length} allowed peer origin(s).`,
    });
  }

  const serialized = JSON.stringify(raw);
  const secretCheck = scanTextForSecrets(serialized);
  if (!secretCheck.clean) {
    findings.push({
      code: 'F1',
      id: 'files.secrets',
      status: 'FAIL',
      message: `Potential secret detected: ${secretCheck.findings.map((f) => f.label).join(', ')}.`,
    });
  } else {
    findings.push({
      code: 'F1',
      id: 'files.secrets',
      status: 'PASS',
      message: 'No API key patterns found in manifest JSON.',
    });
  }

  return findings;
}

export function formatShortCommit(commit: string): string {
  return commit ? commit.slice(0, 7) : 'unknown';
}
