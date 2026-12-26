import { useMemo, useState } from 'react';
import { CheckCircle2, Download, ExternalLink, ShieldAlert, Trash2 } from 'lucide-react';
import type { AgentManifest, ConsentRecord, ExecutionEvent, ScreenId } from '../lib/types';
import { ACTION_CATALOG, scanTextForSecrets } from '../lib/validators';
import { OFFICIAL_SPEC_META, VERIFIED_PEERS } from '../lib/verifiedPeers';

/* ---------- Screen 7: External Connections ---------- */
export function ExternalConnectionsView({
  manifest,
  onPeerPingLogged,
  onTryInWorkspace,
}: {
  manifest: AgentManifest | null;
  onPeerPingLogged: (origin: string, outcome: 'succeeded' | 'error' | 'declined', detail: string) => void;
  onTryInWorkspace: (prompt: string) => void;
}) {
  const [confirmPeerId, setConfirmPeerId] = useState<string | null>(null);
  const [pingResults, setPingResults] = useState<Record<string, { ok: boolean; text: string }>>({});

  const runLivePing = async (peerId: string, origin: string, manifestUrl: string) => {
    setConfirmPeerId(null);
    setPingResults((prev) => ({ ...prev, [peerId]: { ok: true, text: 'Checking live CORS manifest reachability…' } }));
    try {
      const res = await fetch(manifestUrl, { credentials: 'omit' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as AgentManifest;
      const netCount = json.networks?.length ?? 0;
      const text = `Reachable from this browser (HTTP ${res.status}). Manifest lists ${netCount} network(s). No API key was sent.`;
      setPingResults((prev) => ({ ...prev, [peerId]: { ok: true, text } }));
      onPeerPingLogged(origin, 'succeeded', text);
    } catch (err) {
      const text = err instanceof Error ? `Failed: ${err.message}` : 'Failed to reach partner origin.';
      setPingResults((prev) => ({ ...prev, [peerId]: { ok: false, text } }));
      onPeerPingLogged(origin, 'error', text);
    }
  };

  return (
    <div className="space-y-6 nova-enter">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#0F172A]">Partner Links</h1>
        <p className="mt-1 text-sm text-[#475569]">
          Two verified external AI sites on our closed allowlist ({manifest?.allowed_peers?.length ?? VERIFIED_PEERS.length} origins).
          Every connection happens directly from your browser and never sends your API key.
        </p>
      </div>

      <div className="space-y-4">
        {VERIFIED_PEERS.map((peer) => {
          const manifestUrl = `${peer.siteUrl.replace(/\/$/, '')}/agent-manifest.json`;
          const ping = pingResults[peer.id];
          return (
            <div key={peer.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">{peer.label}</h2>
                  <p className="mt-0.5 text-xs font-mono text-slate-500 break-all">{peer.networkUrl}</p>
                </div>
                <span className="text-xs font-medium text-emerald-700 whitespace-nowrap">
                  {peer.checkStatus === 'OK'
                    ? `check_partner.mjs OK (${peer.checkedAt})`
                    : `check_partner.mjs OK · 1 warning (${peer.checkedAt})`}
                </span>
              </div>

              <p className="text-sm text-slate-600 leading-relaxed">{peer.summary}</p>

              <div>
                <p className="text-xs font-medium text-slate-700 mb-1.5">Shared read-only bridge actions</p>
                <p className="text-xs font-mono text-slate-600">{peer.sharedBridgeReads.join(' · ')}</p>
              </div>

              {peer.warnings.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  {peer.warnings.join(' ')}
                </div>
              )}

              <details className="text-xs">
                <summary className="cursor-pointer font-medium text-slate-700">Recorded check_partner.mjs output</summary>
                <pre className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-slate-700 overflow-x-auto whitespace-pre-wrap">
                  {peer.rawOutputExcerpt}
                </pre>
              </details>

              {confirmPeerId === peer.id && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-2">
                  <p className="font-semibold">Consent required before contacting {peer.origin}</p>
                  <p>
                    Send an unauthenticated GET request to <code className="font-mono break-all">{manifestUrl}</code>?
                    No API key or private context will be transmitted.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => runLivePing(peer.id, peer.origin, manifestUrl)}
                      className="rounded-lg bg-blue-700 px-3 py-1.5 font-semibold text-white hover:bg-blue-800 min-h-[34px]"
                    >
                      Allow request
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmPeerId(null);
                        onPeerPingLogged(peer.origin, 'declined', 'Visitor declined live manifest reachability check.');
                      }}
                      className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-medium text-slate-800 min-h-[34px]"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              )}

              {ping && (
                <p className={`text-xs font-medium ${ping.ok ? 'text-emerald-700' : 'text-red-700'}`}>{ping.text}</p>
              )}

              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setConfirmPeerId(peer.id)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 min-h-[36px]"
                >
                  Test live CORS reachability
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onTryInWorkspace(
                      peer.id === 'agent-customs'
                        ? 'Ask Agent Customs to inspect https://montbaga.github.io/agent-customs/agent_customs and summarize any findings.'
                        : 'Ask RungLab Trust Peer to explain its MCP001-MCP007 hygiene checks.'
                    )
                  }
                  className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 min-h-[36px]"
                >
                  Ask in Agent Workspace
                </button>
                <a
                  href={peer.siteUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Open partner site
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Screen 8: Consent & Permissions ---------- */
export function ConsentPermissionsView({
  manifest,
  consents,
  onClearConsents,
}: {
  manifest: AgentManifest | null;
  consents: ConsentRecord[];
  onClearConsents: () => void;
}) {
  return (
    <div className="space-y-6 nova-enter">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#0F172A]">Permissions &amp; Consent</h1>
        <p className="mt-1 text-sm text-[#475569]">
          See exactly which actions run automatically, which ask for your approval, and every choice made in this session.
        </p>
      </div>

      {/* Peer Policy Summary */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Published peer policy</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <div>
            <p className="text-xs text-slate-500">Policy mode</p>
            <p className="font-mono font-semibold text-slate-900 mt-0.5">{manifest?.peer_policy?.mode || 'closed'}</p>
            <p className="text-xs text-slate-600 mt-1">{manifest?.peer_policy?.note}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Allowed peer origins</p>
            <ul className="mt-1 space-y-1">
              {(manifest?.allowed_peers || []).map((origin) => (
                <li key={origin} className="font-mono text-xs text-slate-800 break-all">
                  {origin}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Action Effect Classification Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Website action permissions &amp; effect classes</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Every action registered in <code className="font-mono">site-actions.js</code> and listed in{' '}
            <code className="font-mono">actions.agentTools</code>.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-5 py-2.5">Action</th>
                <th className="px-3 py-2.5">Effect</th>
                <th className="px-3 py-2.5">Bridge shared</th>
                <th className="px-3 py-2.5">Owner agent(s)</th>
                <th className="px-5 py-2.5">Confirmation policy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ACTION_CATALOG.map((item) => (
                <tr key={item.name} className="hover:bg-slate-50">
                  <td className="px-5 py-2.5 font-mono text-slate-900 whitespace-nowrap">{item.name}</td>
                  <td className="px-3 py-2.5 font-semibold whitespace-nowrap">
                    <span
                      className={
                        item.effect === 'read'
                          ? 'text-emerald-700'
                          : item.effect === 'write'
                          ? 'text-amber-700'
                          : 'text-red-700'
                      }
                    >
                      {item.effect.toUpperCase()}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">{item.sharedViaBridge ? 'Yes (read)' : 'No (local)'}</td>
                  <td className="px-3 py-2.5 font-mono text-slate-600">{item.ownerAgent}</td>
                  <td className="px-5 py-2.5 text-slate-600 min-w-[200px]">{item.confirmation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Session Consent Decision Log */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Session consent log</h2>
            <p className="text-xs text-slate-500">
              Remembers allow / always / decline choices. Reloading the page resets runtime &ldquo;always&rdquo; approvals.
            </p>
          </div>
          {consents.length > 0 && (
            <button
              type="button"
              onClick={onClearConsents}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Clear log
            </button>
          )}
        </div>
        {consents.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-slate-500">
            No third-party consent prompts have been answered in this session yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {consents.map((c) => (
              <div key={c.id} className="px-5 py-3 text-xs flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">
                    {c.partnerLabel} · <span className="font-mono font-normal text-slate-500">{c.destinationOrigin}</span>
                  </p>
                  <p className="text-slate-600 mt-0.5 break-words">{c.requestPreview || 'Manifest inspection request'}</p>
                </div>
                <span className={`font-semibold whitespace-nowrap ${c.decision === 'decline' ? 'text-red-700' : 'text-emerald-700'}`}>
                  {c.decision}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- Screen 9: Execution History ---------- */
export function ExecutionHistoryView({
  events,
  onClearHistory,
}: {
  events: ExecutionEvent[];
  onClearHistory: () => void;
}) {
  const [filterKind, setFilterKind] = useState<string>('all');
  const [confirmClear, setConfirmClear] = useState(false);

  const visible = useMemo(
    () => (filterKind === 'all' ? events : events.filter((e) => e.kind === filterKind)),
    [events, filterKind]
  );

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(events, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nova-execution-history-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 nova-enter">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#0F172A]">Activity Log</h1>
          <p className="mt-1 text-sm text-[#475569]">
            Complete secret-free record of actions, approvals, and checks run in this browser.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportJson}
            disabled={events.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 min-h-[38px]"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            disabled={events.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 min-h-[38px]"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear history
          </button>
        </div>
      </div>

      {confirmClear && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-950 flex flex-wrap items-center justify-between gap-3">
          <span>Permanently clear {events.length} execution log entry(ies) from this browser?</span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                onClearHistory();
                setConfirmClear(false);
              }}
              className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
            >
              Confirm clear
            </button>
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800"
            >
              Keep history
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-lg w-fit">
        {['all', 'runtime', 'action', 'consent', 'peer', 'manifest', 'security'].map((kind) => (
          <button
            key={kind}
            type="button"
            onClick={() => setFilterKind(kind)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              filterKind === kind ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {kind === 'all' ? 'All' : kind}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {visible.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            No matching events recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5">Timestamp</th>
                  <th className="px-3 py-2.5">Type</th>
                  <th className="px-3 py-2.5">Action</th>
                  <th className="px-3 py-2.5">Outcome</th>
                  <th className="px-3 py-2.5">Origin</th>
                  <th className="px-4 py-2.5">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visible.map((evt) => (
                  <tr key={evt.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap tabular-nums">
                      {new Date(evt.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">{evt.kind}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-900 whitespace-nowrap">{evt.action}</td>
                    <td className="px-3 py-2.5 font-medium whitespace-nowrap">{evt.outcome}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-500 max-w-[180px] truncate">{evt.origin}</td>
                    <td className="px-4 py-2.5 text-slate-700 min-w-[220px]">{evt.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- Screen 10: AI Model Settings ---------- */
export function ModelSettingsView({
  manifest,
  runtimeState,
  onOpenWorkspace,
  onProfilesCleared,
}: {
  manifest: AgentManifest | null;
  runtimeState: {
    state: 'loading' | 'ready' | 'needs_key' | 'error';
    message: string;
    routerUrl?: string;
    modelName?: string;
  };
  onOpenWorkspace: () => void;
  onProfilesCleared: (count: number) => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const storedProfileKeys = useMemo(() => {
    try {
      return Object.keys(localStorage).filter((k) => /ns|byok|otari|openrouter|llm/i.test(k));
    } catch {
      return [];
    }
  }, [message]);

  const deleteStoredProfiles = () => {
    let removed = 0;
    try {
      const keys = Object.keys(localStorage).filter((k) => /ns|byok|otari|openrouter|llm/i.test(k));
      for (const key of keys) {
        localStorage.removeItem(key);
        removed += 1;
      }
      setMessage(`Removed ${removed} stored runtime/BYOK preference key(s) from origin-scoped localStorage. Reload the page to reset active tab memory.`);
      setConfirmDelete(false);
      onProfilesCleared(removed);
    } catch {
      setMessage('Could not access localStorage in this browser context.');
    }
  };

  return (
    <div className="space-y-6 nova-enter">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#0F172A]">AI Model Key</h1>
        <p className="mt-1 text-sm text-[#475569]">
          Search and comparisons work free with no key. To chat directly with Nova&apos;s 5 AI agents, connect your own
          provider key directly inside your browser — we never store or see it.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <div>
            <p className="text-xs text-slate-500">Published default router</p>
            <p className="font-mono text-xs text-slate-900 mt-1 break-all">
              {manifest?.llm_router?.base_url || 'https://api.otari.ai/api/v1'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Active runtime model hint</p>
            <p className="font-mono text-xs text-slate-900 mt-1">{runtimeState.modelName || 'alibaba/qwen3.8-flash'}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Key status</p>
            <p className="font-medium text-slate-900 mt-1">{runtimeState.message}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Stored browser profile keys</p>
            <p className="font-mono text-xs text-slate-900 mt-1 tabular-nums">{storedProfileKeys.length} key(s) (values hidden)</p>
          </div>
        </div>

        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 space-y-1.5">
          <p className="font-semibold">Cost &amp; storage disclosure</p>
          <p>
            Providers such as hosted Otari, OpenRouter, OpenAI, and Gemini may require billing or have limited free-tier
            quotas. Use a dedicated low-spend key. On <code className="font-mono">localhost</code>,{' '}
            <code className="font-mono">127.0.0.1</code>, or <code className="font-mono">[::1]</code>, the reference
            runtime mirrors BYOK keys to a cookie readable by other local pages.
          </p>
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="button"
            onClick={onOpenWorkspace}
            className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 min-h-[42px]"
          >
            Open runtime settings panel
          </button>
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 min-h-[42px]"
          >
            Delete stored BYOK profiles
          </button>
        </div>

        {confirmDelete && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-950 flex flex-wrap items-center justify-between gap-3">
            <span>Remove all stored runtime/BYOK profile keys from this origin&apos;s localStorage?</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={deleteStoredProfiles}
                className="rounded-lg bg-red-700 px-3 py-1.5 font-semibold text-white"
              >
                Delete profiles
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-lg border border-red-300 bg-white px-3 py-1.5 font-medium text-slate-800"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {message && (
          <p className="text-xs font-medium text-emerald-700">{message}</p>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-base font-semibold text-slate-900 mb-3">Compatible CORS-enabled router checklist</h2>
        <ul className="space-y-2 text-sm text-slate-600 list-disc pl-5">
          <li>Hosted Otari (<code className="font-mono text-xs">https://api.otari.ai/api/v1</code>) with <code className="font-mono text-xs">alibaba/qwen3.8-flash</code> (default).</li>
          <li>OpenRouter, Gemini, OpenAI, or any OpenAI-compatible router that allows browser CORS preflight requests.</li>
          <li>Self-hosted Otari or Ollama once your site&apos;s origin is included in <code className="font-mono text-xs">cors_allow_origins</code>.</li>
          <li>Missing or refused keys stop inference immediately with a clear setup error instead of faking a reply.</li>
        </ul>
      </div>
    </div>
  );
}

/* ---------- Screen 11: Security & Privacy ---------- */
export function SecurityPrivacyView() {
  const [sample, setSample] = useState('');
  const scan = useMemo(() => scanTextForSecrets(sample), [sample]);

  return (
    <div className="space-y-6 nova-enter">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#0F172A]">Security &amp; Privacy</h1>
        <p className="mt-1 text-sm text-[#475569]">
          Clear safety boundaries, honest disclosures of current limits, and a local secret scanner.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
          <div className="flex items-center gap-2 font-semibold text-sm text-slate-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            Enforced safeguards
          </div>
          <ul className="text-xs text-slate-600 space-y-1.5 list-disc pl-4 leading-relaxed">
            <li>BYOK key isolation: sent only to the visitor&apos;s chosen router, never to peers or public files.</li>
            <li>Closed peer policy: only origins in <code className="font-mono">allowed_peers</code> may be contacted.</li>
            <li>Consent before contact: external manifests and partner networks require visitor approval.</li>
            <li>Private context (<code className="font-mono">sly_data</code>) is deny-by-default across origins.</li>
            <li>Irreversible brief deletions require explicit runtime confirmation with a read-only precheck and version guard.</li>
            <li>All public JSON endpoints set CORS; <code className="font-mono">runtime/sandbox-worker.js</code> sets a strict CSP.</li>
          </ul>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 space-y-2">
          <div className="flex items-center gap-2 font-semibold text-sm text-amber-950">
            <ShieldAlert className="w-4 h-4 text-amber-700" />
            Known runtime limitations (honest disclosure)
          </div>
          <ul className="text-xs text-amber-950 space-y-1.5 list-disc pl-4 leading-relaxed">
            <li>Consent is not proof of safety: partner replies are untrusted external data.</li>
            <li>Both <code className="font-mono">write</code> and <code className="font-mono">irreversible</code> local actions must run individually and pause for explicit confirmation showing action name, origin, destination, and complete arguments. Multi-action batches containing mutations fail closed.</li>
            <li>The app-level peer consent dialog displays the exact destination origin and the complete, untruncated outgoing request before any external contact.</li>
            <li>A partner that accepts a connection but hangs leaves the chat waiting until page reload.</li>
            <li>Published HOCON/JSON network instructions are public by design — never put secrets there.</li>
            <li>Stage 1 conformance PASS does not prove live peer interoperability or partner trust.</li>
          </ul>
        </div>
      </div>

      {/* Interactive Secret Scanner */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Client-side secret scanner</h2>
        <p className="text-xs text-slate-600">
          Paste any draft manifest snippet or log text to check locally for common API key patterns before publishing. Text never leaves your browser.
        </p>
        <label htmlFor="secret-scan-input" className="sr-only">
          Text to scan for leaked API keys
        </label>
        <textarea
          id="secret-scan-input"
          rows={4}
          value={sample}
          onChange={(e) => setSample(e.target.value)}
          placeholder="Paste JSON or log snippet here…"
          className="w-full rounded-lg border border-slate-300 p-3 text-xs font-mono text-slate-900 focus:border-blue-600 focus:outline-none"
        />
        {sample.trim() && (
          <div
            className={`rounded-lg border px-3 py-2 text-xs font-medium ${
              scan.clean
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            {scan.clean
              ? 'Clean: no common API key or bearer token patterns detected.'
              : `Warning: detected ${scan.findings.map((f) => `${f.count}× ${f.label}`).join(', ')}. Do not publish this text.`}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 text-sm font-semibold text-slate-900">
          Published static hosting headers (<code className="font-mono text-xs">public/_headers</code>)
        </div>
        <pre className="p-4 text-xs font-mono text-slate-700 bg-slate-50 overflow-x-auto">
{`/agent-manifest.json
  Access-Control-Allow-Origin: *
/nova.network.json
  Access-Control-Allow-Origin: *
/links.json
  Access-Control-Allow-Origin: *
/agent-mcp.json
  Access-Control-Allow-Origin: *
/.well-known/nsdeploy.json
  Access-Control-Allow-Origin: *
/.well-known/nsdeploy-agent.json
  Access-Control-Allow-Origin: *
/data/agentic_registry.json
  Access-Control-Allow-Origin: *
/runtime/sandbox-worker.js
  Content-Security-Policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'`}
        </pre>
      </div>
    </div>
  );
}

/* ---------- Screen 12: Documentation ---------- */
export function DocumentationView() {
  const statusRows = [
    { item: 'Spec locked to official repo commit 59efd72 (MVP Profile 0.3)', status: 'Verified' },
    { item: 'Official browser runtime copied unchanged into public/runtime/', status: 'Verified' },
    { item: '5-agent HOCON graph built with official build_network.mjs --check', status: 'Verified' },
    { item: 'Real 218-site public dataset from docs/agentic_websites.md', status: 'Verified' },
    { item: 'Agent Customs & RungLab Trust Peer verified via check_partner.mjs', status: 'Verified' },
    { item: 'Unit tests for URL/manifest/secret/origin/effect validators', status: 'Verified' },
    { item: 'Official check_site.mjs full Stage 1 run with live HTTPS URL + Chrome', status: 'Unverified (run on deployed HTTPS URL)' },
    { item: 'Real LLM inference test (P2) with CONFORMANCE_*_API_KEY', status: 'Requires visitor/test API key' },
  ];

  return (
    <div className="space-y-6 nova-enter">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#0F172A]">Documentation</h1>
        <p className="mt-1 text-sm text-[#475569]">
          Pinned Open Agentic Web specification, verification commands, and honest submission readiness checklist.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Pinned authority &amp; provenance</h2>
        <ul className="text-xs text-slate-700 space-y-1.5 font-mono">
          <li>Profile: {OFFICIAL_SPEC_META.profile} ({OFFICIAL_SPEC_META.profileDate})</li>
          <li>Repo: {OFFICIAL_SPEC_META.repository}</li>
          <li>Commit: {OFFICIAL_SPEC_META.commit}</li>
          <li>Runtime base: nsdeploy {OFFICIAL_SPEC_META.runtimeCommit}</li>
          <li>Checker version: Criteria.VERSION {OFFICIAL_SPEC_META.criteriaVersion} ({OFFICIAL_SPEC_META.totalChecks} checks)</li>
        </ul>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 text-sm font-semibold text-slate-900">
          Official commands
        </div>
        <pre className="p-4 text-xs font-mono text-slate-800 bg-slate-50 overflow-x-auto">
{`# Rebuild and validate the agent network bundle
node skills/agentify-website/scripts/build_network.mjs public/nova.hocon --manifest public/agent-manifest.json
node skills/agentify-website/scripts/build_network.mjs public/nova.hocon --manifest public/agent-manifest.json --check

# Serve locally with CORS and sandbox-worker CSP
node skills/agentify-website/scripts/serve_site.mjs dist --host 127.0.0.1 --port 8083

# Verify external peer networks
node skills/agentify-website/scripts/check_partner.mjs https://montbaga.github.io/agent-customs/agent_customs --origin https://YOUR_PUBLIC_ORIGIN
node skills/agentify-website/scripts/check_partner.mjs https://agentic.runglab.dev/runglab_trust_peer --origin https://YOUR_PUBLIC_ORIGIN

# Run official Stage 1 conformance checker (Node 22+ and Chrome/Chromium 120+)
CONFORMANCE_OTARI_API_KEY=<low-spend-test-key> node conformance/check_site.mjs https://YOUR_PUBLIC_URL/`}
        </pre>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 text-sm font-semibold text-slate-900">
          Honest verification status matrix
        </div>
        <div className="divide-y divide-slate-100">
          {statusRows.map((row) => (
            <div key={row.item} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-800">{row.item}</span>
              <span
                className={`font-semibold whitespace-nowrap ${
                  row.status === 'Verified' ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {row.status}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-2 text-sm text-slate-700">
        <h2 className="text-base font-semibold text-slate-900">DevPost &amp; demo video outline</h2>
        <ol className="list-decimal pl-5 space-y-1.5 text-xs leading-relaxed">
          <li><strong>Problem:</strong> AI assistants remain trapped in proprietary silos without portable definitions or verifiable cross-site collaboration.</li>
          <li><strong>Solution:</strong> Project Nova publishes a 5-agent Neuro SAN network grounded in the official 218-site Open Agentic Web registry, running client-side via the official browser runtime with BYOK isolation.</li>
          <li><strong>Live Demo Flow (90s):</strong> Landing overview → Discovery filter &amp; live manifest probe → Network Explorer → Agent Workspace grounded query → Consent card calling Agent Customs → Irreversible brief deletion confirmation → Execution History receipt.</li>
        </ol>
      </div>
    </div>
  );
}
