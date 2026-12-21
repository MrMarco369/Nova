import { ArrowRight, Bookmark, FileText, Network, Shield } from 'lucide-react';
import type { ExecutionEvent, RegistryDataset, ScreenId, WorkspaceState } from '../lib/types';
import { VERIFIED_PEERS } from '../lib/verifiedPeers';
import { formatShortCommit } from '../lib/validators';

interface DashboardViewProps {
  dataset: RegistryDataset | null;
  workspace: WorkspaceState;
  events: ExecutionEvent[];
  runtimeState: {
    state: 'loading' | 'ready' | 'needs_key' | 'error';
    message: string;
    routerUrl?: string;
    modelName?: string;
  };
  onNavigate: (screen: ScreenId) => void;
  onRunPrompt: (prompt: string) => void;
}

export function DashboardView({
  dataset,
  workspace,
  events,
  runtimeState,
  onNavigate,
  onRunPrompt,
}: DashboardViewProps) {
  const categories = dataset ? Object.entries(dataset.stats.categoryCounts).sort((a, b) => b[1] - a[1]) : [];
  const maxCount = categories.length ? Math.max(...categories.map(([, c]) => c)) : 1;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
          <p className="mt-1 text-sm text-slate-600">
            Live workspace state combined with the static official registry snapshot (commit{' '}
            <span className="font-mono text-xs">{formatShortCommit(dataset?.source.commit || '')}</span>).
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('workspace')}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 transition-colors min-h-[40px] whitespace-nowrap"
        >
          Open workspace
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Real KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Indexed public sites</span>
            <Network className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {dataset ? dataset.stats.totalSites : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">Static dataset · docs/agentic_websites.md</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Saved research briefs</span>
            <FileText className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">{workspace.briefs.length}</p>
          <p className="mt-1 text-xs text-slate-500">Live browser storage · workspace v{workspace.version}</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Pinned registry sites</span>
            <Bookmark className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">{workspace.pinnedIds.length}</p>
          <p className="mt-1 text-xs text-slate-500">Live local shortlist</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Browser runtime status</span>
            <Shield className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-2 text-base font-semibold text-slate-900 leading-tight">
            {runtimeState.state === 'ready'
              ? 'Ready for inference'
              : runtimeState.state === 'needs_key'
              ? 'Waiting for BYOK key'
              : runtimeState.state === 'error'
              ? 'Runtime boot error'
              : 'Booting runtime…'}
          </p>
          <p className="mt-1 text-xs text-slate-500 truncate">{runtimeState.modelName || 'alibaba/qwen3.8-flash'}</p>
        </div>
      </div>

      {/* Category Distribution + Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-semibold text-slate-900">Registry distribution by category</h2>
            <span className="text-xs text-slate-500">Static dataset</span>
          </div>
          {categories.length === 0 ? (
            <p className="text-sm text-slate-500">Loading dataset breakdown…</p>
          ) : (
            <div className="space-y-3">
              {categories.map(([cat, count]) => (
                <div key={cat} className="space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-700 font-medium">{cat}</span>
                    <span className="font-mono text-xs text-slate-600 tabular-nums">{count} sites</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-blue-700 transition-all"
                      style={{ width: `${Math.max(4, Math.round((count / maxCount) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Verified peer connections</h2>
          <div className="divide-y divide-slate-100">
            {VERIFIED_PEERS.map((peer) => (
              <div key={peer.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-900">{peer.label}</span>
                  <span className="text-xs text-emerald-700 font-medium">
                    {peer.checkStatus === 'OK' ? 'Verified' : 'Verified (warn)'}
                  </span>
                </div>
                <p className="mt-0.5 text-xs font-mono text-slate-500 truncate">{peer.origin}</p>
                <p className="mt-1 text-xs text-slate-600">{peer.sharedBridgeReads.length} read-only bridge actions</p>
              </div>
            ))}
          </div>
          <div className="pt-2 border-t border-slate-100 space-y-2">
            <p className="text-xs font-medium text-slate-700">Try in Agent Workspace</p>
            <button
              type="button"
              onClick={() => onRunPrompt('Give me an overview of the Open Agentic Web registry dataset and top categories.')}
              className="w-full text-left rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 transition-colors"
            >
              Summarize dataset categories
            </button>
            <button
              type="button"
              onClick={() => onRunPrompt('Compare Agent Customs and RungLab Trust Peer using grounded registry data.')}
              className="w-full text-left rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 transition-colors"
            >
              Compare verified peer networks
            </button>
          </div>
        </div>
      </div>

      {/* Recent Real Execution Events */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Recent live execution events</h2>
            <p className="text-xs text-slate-500">Observed directly in this browser session (no fabricated events).</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
          >
            View full history
          </button>
        </div>
        {events.length === 0 ? (
          <div className="px-6 py-8 text-center text-sm text-slate-500">
            No execution events recorded yet. Open the Agent Workspace or pin a registry entry to see live events.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-2.5">Time</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Outcome</th>
                  <th className="px-6 py-2.5">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {events.slice(0, 6).map((evt) => (
                  <tr key={evt.id} className="hover:bg-slate-50">
                    <td className="px-6 py-2.5 font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums">
                      {new Date(evt.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-900 whitespace-nowrap">{evt.action}</td>
                    <td className="px-4 py-2.5 text-xs font-medium whitespace-nowrap">
                      <span
                        className={
                          evt.outcome === 'succeeded' || evt.outcome === 'allowed' || evt.outcome === 'always'
                            ? 'text-emerald-700'
                            : evt.outcome === 'error' || evt.outcome === 'refused' || evt.outcome === 'declined'
                            ? 'text-red-700'
                            : 'text-slate-700'
                        }
                      >
                        {evt.outcome}
                      </span>
                    </td>
                    <td className="px-6 py-2.5 text-xs text-slate-600 max-w-md truncate">{evt.detail}</td>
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
