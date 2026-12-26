import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  ChevronDown,
  Download,
  FileJson,
  KeyRound,
  Link2,
  Menu,
  Network,
  Shield,
  ShieldCheck,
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
import { redactSecrets, safeExternalUrl } from './lib/validators';
import { briefToMarkdown, downloadTextFile } from './lib/formatters';
import { NovaLogo } from './components/NovaLogo';
import { Toast, type ToastMessage } from './components/Toast';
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

const PRIMARY_NAV: Array<{ id: ScreenId; label: string }> = [
  { id: 'landing', label: 'Home' },
  { id: 'discovery', label: 'Explore' },
  { id: 'workspace', label: 'Workspace' },
  { id: 'dashboard', label: 'Saved' },
];

const MORE_NAV: Array<{ id: ScreenId; label: string; hint: string; icon: typeof KeyRound }> = [
  { id: 'settings', label: 'AI Model Key', hint: 'Add or remove your API key', icon: KeyRound },
  { id: 'connections', label: 'Partner Links', hint: 'Two verified external sites', icon: Link2 },
  { id: 'explorer', label: 'Network Map', hint: '4-agent visual diagram', icon: Network },
  { id: 'manifest', label: 'Manifest Inspector', hint: 'Live published JSON check', icon: FileJson },
  { id: 'consent', label: 'Permissions', hint: 'Approval rules & session log', icon: ShieldCheck },
  { id: 'history', label: 'Activity Log', hint: 'Exportable session history', icon: Activity },
  { id: 'security', label: 'Security & Privacy', hint: 'Boundaries & secret scanner', icon: Shield },
  { id: 'docs', label: 'Documentation', hint: 'Commands & hackathon checklist', icon: BookOpen },
];

function readWorkspace(): WorkspaceState {
  try {
    const raw = localStorage.getItem(WORKSPACE_KEY);
    if (!raw) return { version: 1, pinnedIds: [], briefs: [], updatedAt: null };
    const p = JSON.parse(raw);
    if (!p || typeof p !== 'object') return { version: 1, pinnedIds: [], briefs: [], updatedAt: null };
    const briefs = Array.isArray(p.briefs)
      ? p.briefs
          .filter(
            (b: unknown): b is WorkspaceState['briefs'][number] =>
              Boolean(b) &&
              typeof b === 'object' &&
              !Array.isArray(b) &&
              typeof (b as { id?: unknown }).id === 'string' &&
              typeof (b as { title?: unknown }).title === 'string' &&
              typeof (b as { summary?: unknown }).summary === 'string' &&
              Array.isArray((b as { citations?: unknown }).citations)
          )
          .map((b: WorkspaceState['briefs'][number]) => ({
            ...b,
            citations: b.citations.filter(
              (c) =>
                Boolean(c) &&
                typeof c.id === 'string' &&
                typeof c.name === 'string' &&
                Boolean(safeExternalUrl(c.url))
            ),
          }))
      : [];
    return {
      version: Number.isInteger(p.version) ? p.version : 1,
      pinnedIds: Array.isArray(p.pinnedIds) ? p.pinnedIds.filter((x: unknown): x is string => typeof x === 'string') : [],
      briefs,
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
      return {
        ok: false,
        reason: 'Could not verify saved data in browser storage. Please try again.',
      };
    }
    return { ok: true, workspace: updated };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? `Failed to save: ${err.message}` : 'Browser storage write failed.',
    };
  }
}

function readHistory(): ExecutionEvent[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is ExecutionEvent =>
        Boolean(e) &&
        typeof e === 'object' &&
        typeof e.id === 'string' &&
        typeof e.action === 'string' &&
        typeof e.detail === 'string'
    );
  } catch {
    return [];
  }
}

export default function App() {
  const [screen, setScreen] = useState<ScreenId>('landing');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  const [exploreCategory, setExploreCategory] = useState('All');
  const [exploreQuery, setExploreQuery] = useState('');

  const [dataset, setDataset] = useState<RegistryDataset | null>(null);
  const [manifest, setManifest] = useState<AgentManifest | null>(null);
  const [network, setNetwork] = useState<ResolvedNetwork | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceState>(() => readWorkspace());
  const [events, setEvents] = useState<ExecutionEvent[]>(() => readHistory());
  const [consents, setConsents] = useState<ConsentRecord[]>([]);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const [settingsReloadNonce, setSettingsReloadNonce] = useState(0);
  const [deleteBriefId, setDeleteBriefId] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [runtimeState, setRuntimeState] = useState<{
    state: 'loading' | 'ready' | 'needs_key' | 'error';
    message: string;
    routerUrl?: string;
    modelName?: string;
  }>({ state: 'loading', message: 'Starting browser runtime…' });

  const showToast = useCallback((text: string, tone: 'success' | 'info' = 'success') => {
    setToast({ id: `${Date.now()}_${Math.random()}`, text, tone });
  }, []);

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
      partnerLabel: redactSecrets(rec.partnerLabel),
      requestPreview: redactSecrets(rec.requestPreview),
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
        detail: err instanceof Error ? err.message : 'Failed to load published files.',
      });
    }
  }, [logEvent]);

  useEffect(() => {
    loadPublishedArtifacts();
  }, [loadPublishedArtifacts]);

  // Close desktop "More" dropdown on outside click or Escape
  useEffect(() => {
    if (!moreMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [moreMenuOpen]);

  // Sync workspace updates emitted by public/site-actions.js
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
    setMoreMenuOpen(false);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleExploreCategory = useCallback(
    (category: string, query = '') => {
      setExploreCategory(category);
      setExploreQuery(query);
      navigate('discovery');
    },
    [navigate]
  );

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
      showToast(isPinned ? `Removed ${entry.name} from Saved` : `Saved ${entry.name}`);
      logEvent({
        kind: 'action',
        action: 'pin_registry_entry',
        effect: 'write',
        origin: window.location.origin,
        outcome: 'succeeded',
        detail: `${isPinned ? 'Unpinned' : 'Pinned'} ${entry.name} (workspace v${saved.workspace.version}).`,
      });
    },
    [logEvent, showToast]
  );

  const handleSaveComparisonBrief = useCallback(
    (entries: RegistryEntry[]) => {
      const current = readWorkspace();
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `brief_${crypto.randomUUID()}`
          : `brief_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const brief = {
        id,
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
      showToast(`Saved brief "${brief.title}"`);
      logEvent({
        kind: 'action',
        action: 'save_research_brief',
        effect: 'write',
        origin: window.location.origin,
        outcome: 'succeeded',
        detail: `Saved brief "${brief.title}" with ${brief.citations.length} cited source(s) (v${saved.workspace.version}).`,
      });
      navigate('dashboard');
    },
    [dataset, logEvent, navigate, showToast]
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
      showToast(`Deleted "${target.title}"`, 'info');
      logEvent({
        kind: 'action',
        action: 'remove_research_brief',
        effect: 'irreversible',
        origin: window.location.origin,
        outcome: 'succeeded',
        detail: `Deleted brief "${target.title}" after confirmation (v${saved.workspace.version}).`,
      });
      setDeleteBriefId(null);
    },
    [logEvent, showToast]
  );

  const handleRunPrompt = useCallback(
    (prompt: string) => {
      setPendingPrompt(prompt);
      navigate('workspace');
    },
    [navigate]
  );

  const isMoreActive = MORE_NAV.some((item) => item.id === screen);

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-[#0F172A]">
      {/* CLEAN 3-ZONE TOP BAR (No heavy sidebar, zero clutter) */}
      <header className="sticky top-0 z-40 h-16 bg-white/95 backdrop-blur-md border-b border-[#E4E7EE]">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single clean brand wordmark */}
          <button
            type="button"
            onClick={() => navigate('landing')}
            className="flex items-center gap-2.5 shrink-0 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#1D4ED8] rounded-lg"
          >
            <NovaLogo className="w-7 h-7 shrink-0" />
            <span className="font-display text-lg font-bold tracking-tight text-[#0F172A]">Project Nova</span>
          </button>

          {/* Zone 2: 4 everyday tabs + clean More dropdown */}
          <nav className="hidden md:flex items-center gap-1" aria-label="Main navigation">
            {PRIMARY_NAV.map((item) => {
              const active = screen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  aria-controls={item.id === 'workspace' ? 'agent-app' : undefined}
                  aria-expanded={item.id === 'workspace' ? active : undefined}
                  className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                      : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F3F7]'
                  }`}
                >
                  {item.label}
                  {item.id === 'dashboard' && workspace.pinnedIds.length + workspace.briefs.length > 0 && (
                    <span className="ml-1.5 text-xs tabular-nums text-[#1D4ED8]">
                      {workspace.pinnedIds.length + workspace.briefs.length}
                    </span>
                  )}
                </button>
              );
            })}

            <div className="relative" ref={moreMenuRef}>
              <button
                type="button"
                onClick={() => setMoreMenuOpen((v) => !v)}
                aria-expanded={moreMenuOpen}
                aria-haspopup="menu"
                className={`inline-flex items-center gap-1 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isMoreActive
                    ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                    : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F3F7]'
                }`}
              >
                More
                <ChevronDown className={`w-4 h-4 transition-transform ${moreMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {moreMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-72 rounded-2xl border border-[#CBD2DF] bg-white p-2 shadow-xl z-50 nova-enter"
                >
                  {MORE_NAV.map((item) => {
                    const Icon = item.icon;
                    const active = screen === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        onClick={() => navigate(item.id)}
                        className={`w-full flex items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                          active ? 'bg-[#EFF6FF] text-[#1D4ED8]' : 'text-[#0F172A] hover:bg-[#F7F8FA]'
                        }`}
                      >
                        <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${active ? 'text-[#1D4ED8]' : 'text-[#64748B]'}`} />
                        <div className="min-w-0">
                          <p className="text-sm font-medium leading-tight">{item.label}</p>
                          <p className="text-xs text-[#64748B] mt-0.5">{item.hint}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </nav>

          {/* Zone 3: Single clear primary action + mobile trigger */}
          <div className="flex items-center gap-2 shrink-0">
            {screen !== 'workspace' && (
              <button
                type="button"
                onClick={() => navigate('workspace')}
                aria-controls="agent-app"
                aria-expanded={false}
                className="hidden sm:inline-flex items-center justify-center rounded-xl bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E40AF] transition-colors min-h-[40px] whitespace-nowrap shrink-0"
              >
                Ask Nova
              </button>
            )}
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden inline-flex items-center justify-center rounded-xl border border-[#E4E7EE] bg-white p-2 text-[#0F172A] hover:bg-[#F1F3F7] min-h-[44px] min-w-[44px]"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Slide-Over Menu */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex justify-end">
          <div className="fixed inset-0 bg-[#0F172A]/40 backdrop-blur-[2px]" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-80 max-w-[88vw] bg-white h-full border-l border-[#E4E7EE] flex flex-col z-10 shadow-2xl">
            <div className="px-5 h-16 flex items-center justify-between border-b border-[#E4E7EE]">
              <div className="flex items-center gap-2.5">
                <NovaLogo className="w-6 h-6" />
                <span className="font-display font-bold text-[#0F172A]">Project Nova</span>
              </div>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-xl text-[#475569] hover:bg-[#F1F3F7] min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-4 space-y-6" aria-label="Mobile navigation">
              <div className="space-y-1">
                {PRIMARY_NAV.map((item) => {
                  const active = screen === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.id)}
                      className={`w-full flex items-center justify-between rounded-xl px-4 py-3 text-sm font-semibold min-h-[46px] ${
                        active ? 'bg-[#EFF6FF] text-[#1D4ED8]' : 'text-[#0F172A] hover:bg-[#F7F8FA]'
                      }`}
                    >
                      <span>{item.label}</span>
                      {item.id === 'dashboard' && workspace.pinnedIds.length + workspace.briefs.length > 0 && (
                        <span className="text-xs tabular-nums text-[#1D4ED8]">
                          {workspace.pinnedIds.length + workspace.briefs.length}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="space-y-1 pt-4 border-t border-[#E4E7EE]">
                <p className="px-4 pb-1 text-xs font-medium text-[#64748B]">Tools &amp; settings</p>
                {MORE_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = screen === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.id)}
                      className={`w-full flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium min-h-[44px] ${
                        active ? 'bg-[#EFF6FF] text-[#1D4ED8]' : 'text-[#334155] hover:bg-[#F7F8FA]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0 text-[#64748B]" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 min-w-0">
        {storageError && (
          <div
            role="alert"
            className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-[#FEF2F2] px-4 py-3 text-xs text-red-900"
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

        {screen === 'landing' && (
          <LandingView
            dataset={dataset}
            pinnedIds={workspace.pinnedIds}
            onNavigate={navigate}
            onExploreCategory={handleExploreCategory}
            onTogglePin={handleTogglePin}
            onSaveComparisonBrief={handleSaveComparisonBrief}
            onRunPrompt={handleRunPrompt}
          />
        )}

        {screen === 'dashboard' && (
          <DashboardView
            dataset={dataset}
            workspace={workspace}
            events={events}
            runtimeState={runtimeState}
            onNavigate={navigate}
            onExploreCategory={(cat) => handleExploreCategory(cat)}
            onTogglePin={handleTogglePin}
            onDeleteBrief={handleDeleteBriefConfirmed}
            onRunPrompt={handleRunPrompt}
          />
        )}

        {/* Official Open Agentic Web runtime stays mounted once for persistent state */}
        <div className={screen === 'workspace' ? 'space-y-6 nova-enter' : 'hidden'}>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-3xl font-bold text-[#0F172A]">AI Workspace</h1>
              <p className="mt-1 text-sm text-[#475569]">
                For small business owners and freelancers: chat with Project Nova&apos;s 4 agents. Every save, delete,
                or external request shows the full text and waits for your approval.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('discovery')}
              className="text-sm font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap"
            >
              Need no-key search? Open Explore →
            </button>
          </div>

          {/* Friendly One-Click Prompt Starters */}
          <div className="flex flex-wrap gap-2">
            {(
              manifest?.networks?.[0]?.sample_queries || [
                'Give me an overview of the Open Agentic Web registry dataset and top categories.',
                'Compare Agent Customs and RungLab Trust Peer using grounded registry data.',
              ]
            )
              .slice(0, 4)
              .map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setPendingPrompt(q)}
                  className="rounded-xl border border-[#CBD2DF] bg-white px-3.5 py-2 text-xs text-[#334155] hover:border-[#1D4ED8] hover:text-[#1D4ED8] transition-colors text-left min-h-[38px]"
                >
                  {q}
                </button>
              ))}
          </div>

          <RuntimePanel
            workspace={workspace}
            pendingPrompt={pendingPrompt}
            reloadNonce={settingsReloadNonce}
            onPendingPromptConsumed={() => setPendingPrompt(null)}
            onLogEvent={logEvent}
            onLogConsent={logConsent}
            onRuntimeStatusChange={setRuntimeState}
            onOpenSettings={() => navigate('settings')}
            visible={screen === 'workspace'}
          />

          {/* Saved Research Briefs */}
          <section className="nova-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0F172A]">
                  Saved research briefs ({workspace.briefs.length})
                </h2>
                <p className="text-xs text-[#64748B]">
                  Shared live with Safety Guard · workspace v{workspace.version}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('dashboard')}
                className="text-xs font-semibold text-[#1D4ED8] hover:underline"
              >
                Manage in Saved →
              </button>
            </div>

            {workspace.briefs.length === 0 ? (
              <p className="text-sm text-[#64748B]">
                No briefs saved yet. Compare 2 or more sites in Explore or ask the assistant to save a grounded brief.
              </p>
            ) : (
              <div className="space-y-3">
                {workspace.briefs.map((brief) => (
                  <div key={brief.id} className="rounded-xl border border-[#E4E7EE] bg-[#F7F8FA] p-4 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-[#0F172A]">{brief.title}</h3>
                        <p className="text-xs text-[#64748B]">
                          {new Date(brief.createdAt).toLocaleString()} · {brief.citations.length} cited source(s)
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            downloadTextFile(
                              `${brief.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}.md`,
                              briefToMarkdown(brief)
                            );
                            showToast('Downloaded Markdown brief');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#CBD2DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F1F3F7]"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Export
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteBriefId(brief.id)}
                          aria-label={`Delete brief ${brief.title}`}
                          className="p-1.5 rounded-lg text-[#64748B] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">{brief.summary}</p>
                    <p className="text-xs text-[#64748B]">
                      Sources: {brief.citations.map((c) => c.name).join(' · ')}
                    </p>
                    {deleteBriefId === brief.id && (
                      <div className="pt-2.5 border-t border-[#E4E7EE] flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[#B91C1C]">Permanently delete this brief?</span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleDeleteBriefConfirmed(brief.id)}
                            className="rounded-lg bg-[#B91C1C] px-3 py-1.5 font-semibold text-white hover:bg-red-800"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteBriefId(null)}
                            className="rounded-lg border border-[#CBD2DF] bg-white px-3 py-1.5 font-medium text-[#0F172A]"
                          >
                            Keep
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
            initialCategory={exploreCategory}
            initialQuery={exploreQuery}
            onTogglePin={handleTogglePin}
            onSaveComparisonBrief={handleSaveComparisonBrief}
            onRunPrompt={handleRunPrompt}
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
            onClearConsents={() => {
              setConsents([]);
              showToast('Cleared session consent log', 'info');
            }}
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
              showToast('Cleared activity log', 'info');
            }}
          />
        )}

        {screen === 'settings' && (
          <ModelSettingsView
            manifest={manifest}
            runtimeState={runtimeState}
            onOpenWorkspace={() => navigate('workspace')}
            onSettingsSaved={({ origin, model }) => {
              setSettingsReloadNonce((n) => n + 1);
              showToast(`Connected settings saved for ${origin} (${model})`, 'success');
              logEvent({
                kind: 'runtime',
                action: 'save_ai_endpoint',
                origin,
                outcome: 'succeeded',
                detail: `Saved custom OpenAI-compatible endpoint ${origin} with model "${model}" in browser storage (key never logged).`,
              });
            }}
            onProfilesCleared={(count) => {
              setSettingsReloadNonce((n) => n + 1);
              showToast(`Removed ${count} stored key item(s)`, 'info');
              logEvent({
                kind: 'security',
                action: 'delete_byok_profiles',
                origin: window.location.origin,
                outcome: 'succeeded',
                detail: `Visitor removed ${count} stored runtime/BYOK key item(s).`,
              });
            }}
          />
        )}

        {screen === 'security' && <SecurityPrivacyView />}

        {screen === 'docs' && <DocumentationView />}
      </main>

      {/* Clean Quiet Footer */}
      <footer className="mt-12 border-t border-[#E4E7EE] bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <NovaLogo className="w-5 h-5" />
              <span className="font-display text-sm font-bold text-[#0F172A]">Project Nova</span>
            </div>
            <p className="text-xs text-[#64748B]">
              Open Agentic Web MVP Profile 0.3 · Browser-local privacy · No hidden tracking
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-[#475569]">
            <button type="button" onClick={() => navigate('manifest')} className="hover:text-[#0F172A]">
              Manifest
            </button>
            <button type="button" onClick={() => navigate('explorer')} className="hover:text-[#0F172A]">
              Network Map
            </button>
            <button type="button" onClick={() => navigate('connections')} className="hover:text-[#0F172A]">
              Partners
            </button>
            <button type="button" onClick={() => navigate('consent')} className="hover:text-[#0F172A]">
              Permissions
            </button>
            <button type="button" onClick={() => navigate('security')} className="hover:text-[#0F172A]">
              Security
            </button>
            <button type="button" onClick={() => navigate('docs')} className="hover:text-[#0F172A]">
              Docs
            </button>
          </div>
        </div>
      </footer>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
