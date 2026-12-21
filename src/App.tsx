import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  Compass,
  FileJson,
  Home,
  KeyRound,
  LayoutDashboard,
  Link2,
  Menu,
  MessageSquare,
  Network,
  ShieldCheck,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AgentManifest,
  ConsentRecord,
  ExecutionEvent,
  RegistryDataset,
  RegistryEntry,
  ResolvedNetwork,
  ScreenId,
  WorkspaceState,
} from './lib/types';
import { redactSecrets } from './lib/validators';
import { NovaLogo } from './components/NovaLogo';
import { LandingView } from './components/LandingView';
import { DashboardView } from './components/DashboardView';
import { RuntimePanel } from './components/RuntimePanel';
import { DiscoveryView } from './components/DiscoveryView';
import { ManifestInspectorView, NetworkExplorerView } from './components/ManifestAndExplorer';
import {
  ConsentPermissionsView,
  DocumentationView,
  ExecutionHistoryView,
  ExternalConnectionsView,
  ModelSettingsView,
  SecurityPrivacyView,
} from './components/TrustAndOpsViews';

const WORKSPACE_KEY = 'nova_workspace_v1';
const HISTORY_KEY = 'nova_history_v1';

const NAV_ITEMS: Array<{ id: ScreenId; label: string; icon: typeof Home; group: 'Core' | 'Inspect' | 'Trust' }> = [
  { id: 'landing', label: 'Overview', icon: Home, group: 'Core' },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Core' },
  { id: 'workspace', label: 'Agent Workspace', icon: MessageSquare, group: 'Core' },
  { id: 'discovery', label: 'Agent Discovery', icon: Compass, group: 'Core' },
  { id: 'manifest', label: 'Manifest Inspector', icon: FileJson, group: 'Inspect' },
  { id: 'explorer', label: 'Network Explorer', icon: Network, group: 'Inspect' },
  { id: 'connections', label: 'External Connections', icon: Link2, group: 'Inspect' },
  { id: 'consent', label: 'Consent & Permissions', icon: ShieldCheck, group: 'Trust' },
  { id: 'history', label: 'Execution History', icon: Activity, group: 'Trust' },
  { id: 'settings', label: 'AI Model Settings', icon: KeyRound, group: 'Trust' },
  { id: 'security', label: 'Security & Privacy', icon: Shield, group: 'Trust' },
  { id: 'docs', label: 'Documentation', icon: BookOpen, group: 'Trust' },
];

function readWorkspace(): WorkspaceState {
  try {
    const raw = localStorage.getItem(WORKSPACE_KEY);
    if (!raw) return { version: 1, pinnedIds: [], briefs: [], updatedAt: null };
    const p = JSON.parse(raw);
    return {
      version: Number.isInteger(p.version) ? p.version : 1,
      pinnedIds: Array.isArray(p.pinnedIds) ? p.pinnedIds : [],
      briefs: Array.isArray(p.briefs) ? p.briefs : [],
      updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : null,
    };
  } catch {
    return { version: 1, pinnedIds: [], briefs: [], updatedAt: null };
  }
}

function writeWorkspace(
  next: WorkspaceState
): { ok: true; workspace: WorkspaceState } | { ok: false; reason: string } {
  const updated: WorkspaceState = {
    ...next,
    version: next.version + 1,
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(WORKSPACE_KEY, JSON.stringify(updated));
    const verify = localStorage.getItem(WORKSPACE_KEY);
    if (!verify || JSON.parse(verify)?.version !== updated.version) {
      return { ok: false, reason: 'Workspace write could not be verified in localStorage. Check saved items before retrying.' };
    }
    return { ok: true, workspace: updated };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? `Failed to persist workspace: ${err.message}` : 'Browser localStorage write failed.',
    };
  }
}

function readHistory(): ExecutionEvent[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [screen, setScreen] = useState<ScreenId>('landing');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [dataset, setDataset] = useState<RegistryDataset | null>(null);
  const [manifest, setManifest] = useState<AgentManifest | null>(null);
  const [network, setNetwork] = useState<ResolvedNetwork | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceState>(() => readWorkspace());
  const [events, setEvents] = useState<ExecutionEvent[]>(() => readHistory());
  const [consents, setConsents] = useState<ConsentRecord[]>([]);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const [deleteBriefId, setDeleteBriefId] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);

  const [runtimeState, setRuntimeState] = useState<{
    state: 'loading' | 'ready' | 'needs_key' | 'error';
    message: string;
    routerUrl?: string;
    modelName?: string;
  }>({ state: 'loading', message: 'Initializing official runtime…' });

  const logEvent = useCallback((evt: Omit<ExecutionEvent, 'id' | 'timestamp'>) => {
    const entry: ExecutionEvent = {
      ...evt,
      id: `evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      detail: redactSecrets(evt.detail),
    };
    setEvents((prev) => {
      const next = [entry, ...prev].slice(0, 100);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  }, []);

  const logConsent = useCallback((rec: Omit<ConsentRecord, 'id' | 'timestamp'>) => {
    const entry: ConsentRecord = {
      ...rec,
      id: `con_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
    };
    setConsents((prev) => [entry, ...prev].slice(0, 50));
  }, []);

  const loadPublishedArtifacts = useCallback(async () => {
    try {
      const [regRes, manRes, netRes] = await Promise.all([
        fetch('/data/agentic_registry.json'),
        fetch('/agent-manifest.json'),
        fetch('/nova.network.json'),
      ]);
      if (regRes.ok) setDataset((await regRes.json()) as RegistryDataset);
      if (manRes.ok) setManifest((await manRes.json()) as AgentManifest);
      if (netRes.ok) setNetwork((await netRes.json()) as ResolvedNetwork);
    } catch (err) {
      logEvent({
        kind: 'runtime',
        action: 'load_public_artifacts',
        origin: window.location.origin,
        outcome: 'error',
        detail: err instanceof Error ? err.message : 'Failed to load published artifacts.',
      });
    }
  }, [logEvent]);

  useEffect(() => {
    loadPublishedArtifacts();
  }, [loadPublishedArtifacts]);

  // Sync workspace updates emitted by public/site-actions.js when the official runtime calls local actions
  useEffect(() => {
    const handleUpdate = (e: Event) => {
      const detail = (e as CustomEvent<WorkspaceState>).detail;
      if (detail && Array.isArray(detail.briefs)) {
        setWorkspace(detail);
      } else {
        setWorkspace(readWorkspace());
      }
    };
    window.addEventListener('nova:workspace-updated', handleUpdate);
    return () => window.removeEventListener('nova:workspace-updated', handleUpdate);
  }, []);

  const navigate = useCallback((next: ScreenId) => {
    setScreen(next);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleTogglePin = useCallback(
    (entry: RegistryEntry) => {
      const current = readWorkspace();
      const isPinned = current.pinnedIds.includes(entry.id);
      const pinnedIds = isPinned
        ? current.pinnedIds.filter((id) => id !== entry.id)
        : [entry.id, ...current.pinnedIds];
      const saved = writeWorkspace({ ...current, pinnedIds });
      if (!saved.ok) {
        setStorageError(saved.reason);
        logEvent({
          kind: 'action',
          action: 'pin_registry_entry',
          effect: 'write',
          origin: window.location.origin,
          outcome: 'error',
          detail: saved.reason,
        });
        return;
      }
      setStorageError(null);
      setWorkspace(saved.workspace);
      logEvent({
        kind: 'action',
        action: 'pin_registry_entry',
        effect: 'write',
        origin: window.location.origin,
        outcome: 'succeeded',
        detail: `${isPinned ? 'Unpinned' : 'Pinned'} ${entry.name} (workspace v${saved.workspace.version}).`,
      });
    },
    [logEvent]
  );

  const handleSaveComparisonBrief = useCallback(
    (entries: RegistryEntry[]) => {
      const current = readWorkspace();
      const brief = {
        id: `brief_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        title: `Comparison: ${entries.map((e) => e.name).slice(0, 3).join(' vs ')}`,
        summary: entries
          .map(
            (e) =>
              `${e.name} (${e.category}, author: ${e.author}) — peer-callable hint: ${
                e.callableByPeersHint ? 'yes' : 'not stated'
              }, local/no-key hint: ${e.noKeyOrLocalHint ? 'yes' : 'not stated'}.`
          )
          .join(' '),
        limitations:
          'Derived from static public registry descriptions (commit 59efd72). Pricing, SLA, and live uptime are not in this dataset.',
        citations: entries.map((e) => ({ id: e.id, name: e.name, url: e.url })),
        sourceCommit: dataset?.source.commit || '59efd7299d35fc4b49153d3c8436178a2c523254',
        note: '',
        createdAt: new Date().toISOString(),
      };
      const saved = writeWorkspace({ ...current, briefs: [brief, ...current.briefs] });
      if (!saved.ok) {
        setStorageError(saved.reason);
        logEvent({
          kind: 'action',
          action: 'save_research_brief',
          effect: 'write',
          origin: window.location.origin,
          outcome: 'error',
          detail: saved.reason,
        });
        return;
      }
      setStorageError(null);
      setWorkspace(saved.workspace);
      logEvent({
        kind: 'action',
        action: 'save_research_brief',
        effect: 'write',
        origin: window.location.origin,
        outcome: 'succeeded',
        detail: `Saved brief "${brief.title}" with ${brief.citations.length} verified citation(s) (v${saved.workspace.version}).`,
      });
      navigate('workspace');
    },
    [dataset, logEvent, navigate]
  );

  const handleDeleteBriefConfirmed = useCallback(
    (id: string) => {
      const current = readWorkspace();
      const target = current.briefs.find((b) => b.id === id);
      if (!target) {
        setDeleteBriefId(null);
        return;
      }
      const saved = writeWorkspace({ ...current, briefs: current.briefs.filter((b) => b.id !== id) });
      if (!saved.ok) {
        setStorageError(saved.reason);
        logEvent({
          kind: 'action',
          action: 'remove_research_brief',
          effect: 'irreversible',
          origin: window.location.origin,
          outcome: 'error',
          detail: saved.reason,
        });
        setDeleteBriefId(null);
        return;
      }
      setStorageError(null);
      setWorkspace(saved.workspace);
      logEvent({
        kind: 'action',
        action: 'remove_research_brief',
        effect: 'irreversible',
        origin: window.location.origin,
        outcome: 'succeeded',
        detail: `Deleted brief "${target.title}" after visitor confirmation (v${saved.workspace.version}).`,
      });
      setDeleteBriefId(null);
    },
    [logEvent]
  );

  const handleRunPrompt = useCallback(
    (prompt: string) => {
      setPendingPrompt(prompt);
      navigate('workspace');
    },
    [navigate]
  );

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === screen)?.label || 'Overview';

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-slate-200 bg-white sticky top-0 h-screen">
        <div className="px-5 h-16 flex items-center gap-2.5 border-b border-slate-200">
          <NovaLogo className="w-6 h-6 shrink-0" />
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Project Nova
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Main navigation">
          {(['Core', 'Inspect', 'Trust'] as const).map((group) => (
            <div key={group}>
              <p className="px-3 mb-1.5 text-[11px] font-medium text-slate-400">{group}</p>
              <div className="space-y-0.5">
                {NAV_ITEMS.filter((i) => i.group === group).map((item) => {
                  const Icon = item.icon;
                  const active = screen === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.id)}
                      aria-controls={item.id === 'workspace' ? 'agent-app' : undefined}
                      aria-expanded={item.id === 'workspace' ? active : undefined}
                      className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-blue-50 text-blue-700'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500">
          <p className="font-medium text-slate-700">Open Agentic Web MVP 0.3</p>
          <p className="mt-0.5">Browser-local runtime · BYOK</p>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full border-r border-slate-200 flex flex-col z-10">
            <div className="px-4 h-14 flex items-center justify-between border-b border-slate-200">
              <div className="flex items-center gap-2">
                <NovaLogo className="w-6 h-6" />
                <span className="font-display font-bold text-slate-900">Project Nova</span>
              </div>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 min-h-[40px] min-w-[40px] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1" aria-label="Mobile navigation">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = screen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium min-h-[44px] ${
                      active ? 'bg-blue-50 text-blue-700' : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Top Header (< 15% mobile height) */}
        <header className="sticky top-0 z-30 h-14 lg:h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-700 hover:bg-slate-100 min-h-[40px] min-w-[40px] flex items-center justify-center"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="lg:hidden font-display font-bold text-sm text-slate-900 whitespace-nowrap">Nova</span>
              <span className="lg:hidden text-slate-300">/</span>
              <span className="text-sm font-medium text-slate-700 truncate">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {screen !== 'workspace' && (
              <button
                type="button"
                onClick={() => navigate('workspace')}
                aria-controls="agent-app"
                aria-expanded={false}
                className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 transition-colors min-h-[36px] whitespace-nowrap"
              >
                Agent Workspace
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto min-w-0">
          {storageError && (
            <div
              role="alert"
              className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900"
            >
              <span>{storageError}</span>
              <button
                type="button"
                onClick={() => setStorageError(null)}
                className="font-semibold underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}
          {screen === 'landing' && <LandingView dataset={dataset} onNavigate={navigate} />}

          {screen === 'dashboard' && (
            <DashboardView
              dataset={dataset}
              workspace={workspace}
              events={events}
              runtimeState={runtimeState}
              onNavigate={navigate}
              onRunPrompt={handleRunPrompt}
            />
          )}

          {/* Keep official runtime mounted once so chat session, BYOK key, and consent persist across tabs */}
          <div className={screen === 'workspace' ? 'space-y-6' : 'hidden'}>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">AI Agent Workspace</h1>
              <p className="mt-1 text-sm text-slate-600">
                Powered by the official Open Agentic Web browser runtime (<code className="text-xs bg-slate-100 px-1 py-0.5 rounded">/runtime/index.js</code>).
                Messages and read tool outputs go only to the LLM provider you select.
              </p>
            </div>

            {/* Sample Query Shortcuts */}
            <div className="flex flex-wrap gap-2">
              {(manifest?.networks?.[0]?.sample_queries || []).slice(0, 4).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setPendingPrompt(q)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 text-left min-h-[36px]"
                >
                  {q}
                </button>
              ))}
            </div>

            <RuntimePanel
              workspace={workspace}
              pendingPrompt={pendingPrompt}
              onPendingPromptConsumed={() => setPendingPrompt(null)}
              onLogEvent={logEvent}
              onLogConsent={logConsent}
              onRuntimeStatusChange={setRuntimeState}
              onOpenSettings={() => navigate('settings')}
              visible={screen === 'workspace'}
            />

            {/* Saved Research Briefs (live state shared with verification_agent) */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Saved research briefs ({workspace.briefs.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Shared live with <code className="font-mono">verification_agent</code> · workspace v{workspace.version}
                  </p>
                </div>
              </div>

              {workspace.briefs.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No briefs saved yet. Ask the assistant to save a grounded brief, or select 2+ sites in Agent Discovery to compare and save.
                </p>
              ) : (
                <div className="space-y-3">
                  {workspace.briefs.map((brief) => (
                    <div key={brief.id} className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-semibold text-slate-900">{brief.title}</h3>
                          <p className="text-xs text-slate-500">
                            {new Date(brief.createdAt).toLocaleString()} · {brief.citations.length} cited source(s)
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setDeleteBriefId(brief.id)}
                          aria-label={`Delete brief ${brief.title}`}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed">{brief.summary}</p>
                      <p className="text-[11px] text-slate-500">
                        Citations: {brief.citations.map((c) => c.name).join(', ')}
                      </p>
                      {deleteBriefId === brief.id && (
                        <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-red-800">Permanently delete this brief? (Irreversible)</span>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => handleDeleteBriefConfirmed(brief.id)}
                              className="rounded-md bg-red-700 px-3 py-1 font-semibold text-white hover:bg-red-800"
                            >
                              Delete brief
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteBriefId(null)}
                              className="rounded-md border border-slate-300 bg-white px-3 py-1 font-medium text-slate-800"
                            >
                              Keep brief
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {screen === 'discovery' && (
            <DiscoveryView
              dataset={dataset}
              pinnedIds={workspace.pinnedIds}
              onTogglePin={handleTogglePin}
              onSaveComparisonBrief={handleSaveComparisonBrief}
              onProbeManifestLogged={(origin, outcome, detail) =>
                logEvent({ kind: 'manifest', action: 'probe_external_manifest', origin, outcome, detail })
              }
            />
          )}

          {screen === 'manifest' && (
            <ManifestInspectorView manifest={manifest} onReload={loadPublishedArtifacts} />
          )}

          {screen === 'explorer' && <NetworkExplorerView network={network} />}

          {screen === 'connections' && (
            <ExternalConnectionsView
              manifest={manifest}
              onPeerPingLogged={(origin, outcome, detail) =>
                logEvent({ kind: 'peer', action: 'peer_manifest_reachability', origin, outcome, detail })
              }
              onTryInWorkspace={handleRunPrompt}
            />
          )}

          {screen === 'consent' && (
            <ConsentPermissionsView
              manifest={manifest}
              consents={consents}
              onClearConsents={() => setConsents([])}
            />
          )}

          {screen === 'history' && (
            <ExecutionHistoryView
              events={events}
              onClearHistory={() => {
                setEvents([]);
                try {
                  localStorage.removeItem(HISTORY_KEY);
                } catch {
                  // ignore
                }
              }}
            />
          )}

          {screen === 'settings' && (
            <ModelSettingsView
              manifest={manifest}
              runtimeState={runtimeState}
              onOpenWorkspace={() => navigate('workspace')}
              onProfilesCleared={(count) =>
                logEvent({
                  kind: 'security',
                  action: 'delete_byok_profiles',
                  origin: window.location.origin,
                  outcome: 'succeeded',
                  detail: `Visitor removed ${count} stored runtime/BYOK preference key(s).`,
                })
              }
            />
          )}

          {screen === 'security' && <SecurityPrivacyView />}

          {screen === 'docs' && <DocumentationView />}
        </main>
      </div>
    </div>
  );
}
