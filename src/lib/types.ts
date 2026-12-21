export type ScreenId =
  | 'landing'
  | 'dashboard'
  | 'workspace'
  | 'discovery'
  | 'manifest'
  | 'explorer'
  | 'connections'
  | 'consent'
  | 'history'
  | 'settings'
  | 'security'
  | 'docs';

export type ActionEffect = 'read' | 'write' | 'irreversible';

export interface RegistryEntry {
  id: string;
  name: string;
  url: string;
  origin: string;
  description: string;
  author: string;
  networkUrl: string | null;
  category: string;
  callableByPeersHint: boolean;
  noKeyOrLocalHint: boolean;
}

export interface RegistryDataset {
  schemaVersion: number;
  source: {
    repository: string;
    file: string;
    commit: string;
    commitDate: string;
    profile: string;
  };
  stats: {
    totalSites: number;
    withNetworkLink: number;
    callableByPeersHint: number;
    noKeyOrLocalHint: number;
    categoryCounts: Record<string, number>;
  };
  entries: RegistryEntry[];
}

export interface ResearchBrief {
  id: string;
  title: string;
  summary: string;
  limitations: string;
  citations: Array<{ id: string; name: string; url: string }>;
  sourceCommit: string;
  note: string;
  createdAt: string;
}

export interface WorkspaceState {
  version: number;
  pinnedIds: string[];
  briefs: ResearchBrief[];
  updatedAt: string | null;
}

export interface ExecutionEvent {
  id: string;
  timestamp: string;
  kind: 'runtime' | 'action' | 'consent' | 'peer' | 'manifest' | 'security';
  action: string;
  effect?: ActionEffect;
  origin: string;
  outcome: 'succeeded' | 'refused' | 'cancelled' | 'error' | 'allowed' | 'always' | 'declined' | 'info';
  detail: string;
}

export interface ConsentRecord {
  id: string;
  timestamp: string;
  partnerLabel: string;
  destinationOrigin: string;
  requestPreview: string;
  decision: 'allow' | 'always' | 'decline';
}

export interface ManifestNetworkEntry {
  name: string;
  front_man: string;
  hocon: string;
  description?: string;
  tags?: string[];
  sample_queries?: string[];
}

export interface AgentManifest {
  brand?: string;
  networks?: ManifestNetworkEntry[];
  llm_router?: {
    base_url?: string;
    mock?: boolean;
    byok_router?: string;
  };
  allowed_peers?: string[];
  peer_policy?: {
    mode?: string;
    deny_origins?: string[];
    note?: string;
    allow_origins?: string[];
    allowed_origins?: string[];
    allowed_peers?: string[];
  };
  agent_mcp?: {
    protocol?: string;
    network?: string;
    front_man?: string;
    available?: boolean;
    reason?: string;
  };
  theme?: { primary?: string };
  linking?: {
    protocol?: string;
    exports?: Array<{ network: string; front_man: string; aliases?: string[]; url: string }>;
    imports?: unknown[];
    link_updates?: { mode?: string };
  };
  deployment?: Record<string, unknown>;
  actions?: {
    version?: number;
    module?: string;
    bridge?: string;
    agentTools?: string[];
  };
}

export interface NetworkToolNode {
  name: string;
  toolbox?: string;
  function?: {
    description?: string;
    parameters?: Record<string, unknown>;
  };
  instructions?: string;
  tools?: string[];
}

export interface ResolvedNetwork {
  metadata?: {
    description?: string;
    sample_queries?: string[];
  };
  commondefs?: {
    replacement_strings?: Record<string, string>;
  };
  llm_config?: { model_name?: string };
  max_steps?: number;
  cruse?: { version?: number };
  link_labels?: Record<string, string>;
  tools?: NetworkToolNode[];
}

export interface CheckFinding {
  code: string;
  id: string;
  status: 'PASS' | 'WARN' | 'FAIL' | 'INFO';
  message: string;
}

export interface ActionCatalogItem {
  name: string;
  effect: ActionEffect;
  sharedViaBridge: boolean;
  ownerAgent: string;
  description: string;
  confirmation: string;
}
