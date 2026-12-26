import { useMemo, useState } from 'react';
import { ArrowRight, Bookmark, Download, ExternalLink, FileText, Trash2 } from 'lucide-react';
import type { ExecutionEvent, RegistryDataset, RegistryEntry, ScreenId, WorkspaceState } from '../lib/types';
import { briefToMarkdown, downloadTextFile } from '../lib/formatters';
import { safeExternalUrl } from '../lib/validators';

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
  onExploreCategory: (category: string) => void;
  onTogglePin: (entry: RegistryEntry) => void;
  onDeleteBrief: (id: string) => void;
  onRunPrompt: (prompt: string) => void;
}

export function DashboardView({
  dataset,
  workspace,
  events,
  runtimeState,
  onNavigate,
  onExploreCategory,
  onTogglePin,
  onDeleteBrief,
  onRunPrompt,
}: DashboardViewProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const pinnedEntries = useMemo(() => {
    if (!dataset) return [];
    return workspace.pinnedIds
      .map((id) => dataset.entries.find((e) => e.id === id))
      .filter((e): e is RegistryEntry => Boolean(e));
  }, [dataset, workspace.pinnedIds]);

  const categories = dataset
    ? Object.entries(dataset.stats.categoryCounts).sort((a, b) => b[1] - a[1])
    : [];
  const maxCount = categories.length ? Math.max(...categories.map(([, c]) => c)) : 1;

  return (
    <div className="space-y-8 nova-enter">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#0F172A]">Saved &amp; insights</h1>
          <p className="mt-1 text-sm text-[#475569]">
            Everything you save stays privately inside this browser. Export any brief as a clean Markdown note.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('discovery')}
          className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1E40AF] transition-colors min-h-[42px] whitespace-nowrap"
        >
          Find more sites
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Concise Live Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="nova-card p-5">
          <p className="text-xs text-[#64748B]">Saved websites</p>
          <p className="mt-1.5 font-display text-3xl font-bold text-[#0F172A] tabular-nums">
            {workspace.pinnedIds.length}
          </p>
        </div>
        <div className="nova-card p-5">
          <p className="text-xs text-[#64748B]">Research briefs</p>
          <p className="mt-1.5 font-display text-3xl font-bold text-[#0F172A] tabular-nums">
            {workspace.briefs.length}
          </p>
        </div>
        <div className="nova-card p-5">
          <p className="text-xs text-[#64748B]">Catalog sites</p>
          <p className="mt-1.5 font-display text-3xl font-bold text-[#0F172A] tabular-nums">
            {dataset ? dataset.stats.totalSites : '—'}
          </p>
        </div>
        <div className="nova-card p-5">
          <p className="text-xs text-[#64748B]">AI assistant</p>
          <p className="mt-2 text-sm font-semibold text-[#0F172A] leading-snug">
            {runtimeState.state === 'ready'
              ? 'Connected'
              : runtimeState.state === 'needs_key'
              ? 'Needs API key'
              : runtimeState.state === 'error'
              ? 'Needs attention'
              : 'Starting…'}
          </p>
        </div>
      </div>

      {/* Saved Websites */}
      <section className="nova-card p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-[#0F172A] inline-flex items-center gap-2">
            <Bookmark className="w-4 h-4 text-[#1D4ED8]" />
            Saved websites ({pinnedEntries.length})
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('discovery')}
            className="text-xs font-semibold text-[#1D4ED8] hover:underline"
          >
            Browse directory →
          </button>
        </div>

        {pinnedEntries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#CBD2DF] bg-[#F7F8FA] p-6 text-center space-y-2">
            <p className="text-sm font-medium text-[#0F172A]">No websites saved yet</p>
            <p className="text-xs text-[#64748B]">
              Click &ldquo;Save&rdquo; on any website in Explore or Home search to keep it here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pinnedEntries.map((entry) => (
              <div
                key={entry.id}
                className="rounded-xl border border-[#E4E7EE] bg-[#F7F8FA] p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#0F172A]">{entry.name}</h3>
                    <button
                      type="button"
                      onClick={() => onTogglePin(entry)}
                      className="text-xs font-medium text-[#64748B] hover:text-[#B91C1C]"
                    >
                      Remove
                    </button>
                  </div>
                  <p className="mt-0.5 text-xs text-[#64748B]">
                    {entry.category} · {entry.author}
                  </p>
                </div>
                <div className="flex items-center justify-between text-xs pt-2 border-t border-[#E4E7EE]">
                  <button
                    type="button"
                    onClick={() => onRunPrompt(`Inspect ${entry.name} (${entry.id}) using grounded registry data.`)}
                    className="font-semibold text-[#1D4ED8] hover:underline"
                  >
                    Ask AI agents
                  </button>
                  <a
                    href={safeExternalUrl(entry.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#475569] hover:text-[#0F172A]"
                  >
                    Visit
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Saved Research Briefs */}
      <section className="nova-card p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-[#0F172A] inline-flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#1D4ED8]" />
            Saved research briefs ({workspace.briefs.length})
          </h2>
        </div>

        {workspace.briefs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#CBD2DF] bg-[#F7F8FA] p-6 text-center space-y-2">
            <p className="text-sm font-medium text-[#0F172A]">No research briefs yet</p>
            <p className="text-xs text-[#64748B]">
              Compare 2 or more sites and click &ldquo;Save as research brief&rdquo; to store a cited summary here.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {workspace.briefs.map((brief) => (
              <div key={brief.id} className="rounded-xl border border-[#E4E7EE] bg-[#F7F8FA] p-4 space-y-2.5">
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
                      onClick={() =>
                        downloadTextFile(
                          `${brief.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}.md`,
                          briefToMarkdown(brief)
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-[#CBD2DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F1F3F7]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(brief.id)}
                      aria-label={`Delete brief ${brief.title}`}
                      className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">{brief.summary}</p>
                <p className="text-xs text-[#64748B]">
                  Sources: {brief.citations.map((c) => c.name).join(' · ')}
                </p>
                {confirmDeleteId === brief.id && (
                  <div className="pt-2.5 border-t border-[#E4E7EE] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[#B91C1C]">Delete this brief permanently?</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteBrief(brief.id);
                          setConfirmDeleteId(null);
                        }}
                        className="rounded-lg bg-[#B91C1C] px-3 py-1.5 font-semibold text-white hover:bg-red-800"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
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

      {/* Interactive Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 nova-card p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0F172A]">Catalog topics</h2>
            <p className="text-xs text-[#64748B]">Click any topic bar to jump straight to those sites.</p>
          </div>
          {categories.length === 0 ? (
            <p className="text-sm text-[#64748B]">Loading topics…</p>
          ) : (
            <div className="space-y-3">
              {categories.map(([cat, count]) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onExploreCategory(cat)}
                  className="w-full text-left group space-y-1.5"
                >
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#334155] font-medium group-hover:text-[#1D4ED8] transition-colors">
                      {cat}
                    </span>
                    <span className="font-mono text-xs text-[#64748B] tabular-nums">{count} sites</span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-[#F1F3F7] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#1D4ED8] group-hover:bg-[#1E40AF] transition-all"
                      style={{ width: `${Math.max(4, Math.round((count / maxCount) * 100))}%` }}
                    />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="nova-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-[#0F172A]">Recent activity</h2>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-semibold text-[#1D4ED8] hover:underline"
            >
              See all
            </button>
          </div>
          {events.length === 0 ? (
            <p className="text-xs text-[#64748B] leading-relaxed">
              Your real actions (saving sites, running checks, approving partner calls) appear here automatically.
            </p>
          ) : (
            <div className="divide-y divide-[#E4E7EE]">
              {events.slice(0, 6).map((evt) => (
                <div key={evt.id} className="py-2.5 first:pt-0 last:pb-0 space-y-0.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-medium text-[#0F172A] truncate">{evt.action}</span>
                    <span className="text-[#64748B] tabular-nums shrink-0">
                      {new Date(evt.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="text-xs text-[#475569] line-clamp-1">{evt.detail}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
