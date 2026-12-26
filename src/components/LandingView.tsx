import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  Check,
  ExternalLink,
  GitCompare,
  Lock,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { RegistryDataset, RegistryEntry, ScreenId } from '../lib/types';
import { OFFICIAL_SPEC_META, VERIFIED_PEERS } from '../lib/verifiedPeers';
import { formatShortCommit, safeExternalUrl } from '../lib/validators';

interface LandingViewProps {
  dataset: RegistryDataset | null;
  pinnedIds: string[];
  onNavigate: (screen: ScreenId) => void;
  onExploreCategory: (category: string, query?: string) => void;
  onTogglePin: (entry: RegistryEntry) => void;
  onSaveComparisonBrief: (entries: RegistryEntry[]) => void;
  onRunPrompt: (prompt: string) => void;
}

const WORKED_PROMPT = 'Compare Agent Customs and RungLab Trust Peer using grounded registry data.';

const AGENT_TEAM = [
  {
    id: 'nova_coordinator',
    title: 'Main Coordinator',
    short: 'Understands your question and hands each part to the right specialist.',
    detail:
      'Coordinates all four specialist agents, checks every answer for missing facts, and never fakes results if an API key is missing or an external site refuses a request.',
    tools: ['research_agent', 'analysis_agent', 'discovery_agent', 'verification_agent'],
  },
  {
    id: 'research_agent',
    title: 'Site Researcher',
    short: 'Searches all 218 real public websites using read-only catalog lookup.',
    detail:
      'Reads verified descriptions, authors, categories, and source URLs from the official catalog snapshot. Cannot modify your saved items or contact outside sites.',
    tools: ['get_registry_overview', 'search_registry', 'inspect_registry_entry'],
  },
  {
    id: 'analysis_agent',
    title: 'Comparison Analyst',
    short: 'Compares 2 to 4 sites side by side using only facts actually published.',
    detail:
      'Builds structured side-by-side comparisons and clearly marks missing details like pricing or uptime instead of inventing scores or estimates.',
    tools: ['compare_registry_entries', 'inspect_registry_entry'],
  },
  {
    id: 'discovery_agent',
    title: 'Partner Connector',
    short: 'Connects to verified partner sites only after you approve the request.',
    detail:
      'Works strictly within a closed list of two verified partner sites. Shows you the full outgoing request text before anything leaves your browser.',
    tools: ['agent_customs (consent required)', 'runglab_trust_peer (consent required)'],
  },
  {
    id: 'verification_agent',
    title: 'Safety Guard',
    short: 'Double-checks citations and asks before saving or deleting your briefs.',
    detail:
      'Confirms every saved link exists in the real catalog. Blocks batched changes and forces a clear individual confirmation dialog for every write or delete.',
    tools: ['get_workspace_briefs', 'save_research_brief', 'update_brief_note', 'pin_registry_entry', 'remove_research_brief', 'clear_saved_briefs'],
  },
];

export function LandingView({
  dataset,
  pinnedIds,
  onNavigate,
  onExploreCategory,
  onTogglePin,
  onSaveComparisonBrief,
  onRunPrompt,
}: LandingViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAgentId, setSelectedAgentId] = useState<string>('nova_coordinator');

  const total = dataset?.stats.totalSites ?? 218;
  const localNoKey = dataset?.stats.noKeyOrLocalHint ?? 39;
  const callable = dataset?.stats.callableByPeersHint ?? 125;

  const liveResults = useMemo(() => {
    if (!dataset) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const words = q.split(/\s+/).filter(Boolean);
    return dataset.entries
      .filter((entry) => {
        const hay = `${entry.name} ${entry.description} ${entry.category} ${entry.author} ${entry.url}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .slice(0, 6);
  }, [dataset, searchQuery]);

  const totalMatches = useMemo(() => {
    if (!dataset) return 0;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return 0;
    const words = q.split(/\s+/).filter(Boolean);
    return dataset.entries.filter((entry) => {
      const hay = `${entry.name} ${entry.description} ${entry.category} ${entry.author} ${entry.url}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    }).length;
  }, [dataset, searchQuery]);

  const featuredEntries = useMemo(() => {
    if (!dataset) return [];
    const ac = dataset.entries.find((e) => e.id === 'agent-customs-004');
    const rl = dataset.entries.find((e) => e.id === 'runglab-trust-peer-027');
    return [ac, rl].filter((x): x is RegistryEntry => Boolean(x));
  }, [dataset]);

  const topCategories = useMemo(() => {
    if (!dataset) return [];
    return Object.entries(dataset.stats.categoryCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
  }, [dataset]);

  const activeAgent = AGENT_TEAM.find((a) => a.id === selectedAgentId) ?? AGENT_TEAM[0];

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      onNavigate('discovery');
      return;
    }
    onExploreCategory('All', q);
  };

  return (
    <div className="space-y-12 pb-10 nova-enter">
      {/* HERO: Calm, unmistakable, instantly useful with ZERO API key */}
      <section className="pt-4 sm:pt-10 pb-2 text-center">
        <p className="text-xs font-medium text-[#475569]">
          Open Agentic Web Directory <span aria-hidden="true">·</span> {total} published sites{' '}
          <span aria-hidden="true">·</span> Free instant search
        </p>

        <h1
          className="mt-4 mx-auto max-w-4xl text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-[#0F172A] leading-[1.06]"
          style={{ textWrap: 'balance' }}
        >
          Find, compare, and trust AI websites without the guesswork.
        </h1>

        <p className="mt-5 mx-auto max-w-2xl text-base sm:text-lg text-[#475569] leading-relaxed">
          Search real published AI sites right now — no API key or signup needed. Every save, delete, and external
          connection shows exact details and asks your permission first.
        </p>

        {/* Giant Search Box (Hick's Law: Single Primary Focus) */}
        <form onSubmit={handleSearchSubmit} className="mt-8 mx-auto max-w-2xl">
          <div className="relative flex items-center rounded-2xl border border-[#CBD2DF] bg-white p-1.5 shadow-[0_12px_36px_-18px_rgba(15,23,42,0.18)] focus-within:border-[#1D4ED8] focus-within:ring-4 focus-within:ring-[#1D4ED8]/10 transition-all">
            <Search className="w-5 h-5 text-[#64748B] ml-3.5 shrink-0" />
            <label htmlFor="home-instant-search" className="sr-only">
              Search 218 published AI websites
            </label>
            <input
              id="home-instant-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search AI sites, topics, or names…"
              className="flex-1 min-w-0 bg-transparent px-3 py-3 text-sm sm:text-base text-[#0F172A] placeholder:text-[#64748B] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="p-2 text-[#64748B] hover:text-[#0F172A] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              className="shrink-0 rounded-xl bg-[#1D4ED8] px-5 py-3 text-sm font-semibold text-white hover:bg-[#1E40AF] transition-colors min-h-[44px] whitespace-nowrap"
            >
              Search
            </button>
          </div>

          {/* Quiet Plain-Text Quick Searches */}
          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-[#64748B]">
            <span>Try:</span>
            <button
              type="button"
              onClick={() => setSearchQuery('security')}
              className="font-medium text-[#334155] hover:text-[#1D4ED8] underline underline-offset-4 decoration-[#CBD2DF] hover:decoration-[#1D4ED8] transition-colors"
            >
              Trust &amp; security
            </button>
            <button
              type="button"
              onClick={() => setSearchQuery('research')}
              className="font-medium text-[#334155] hover:text-[#1D4ED8] underline underline-offset-4 decoration-[#CBD2DF] hover:decoration-[#1D4ED8] transition-colors"
            >
              Research tools
            </button>
            <button
              type="button"
              onClick={() => setSearchQuery('no key')}
              className="font-medium text-[#334155] hover:text-[#1D4ED8] underline underline-offset-4 decoration-[#CBD2DF] hover:decoration-[#1D4ED8] transition-colors"
            >
              No-key tools
            </button>
            <button
              type="button"
              onClick={() => onExploreCategory('All', '')}
              className="font-medium text-[#1D4ED8] hover:underline underline-offset-4 transition-colors"
            >
              Browse all {total} sites →
            </button>
          </div>
        </form>

        {/* Instant Live Results Panel (Zero Key, 100% Real Catalog Data) */}
        {searchQuery.trim() && (
          <div className="mt-6 mx-auto max-w-4xl text-left nova-card p-5 sm:p-6 nova-enter">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#E4E7EE]">
              <p className="text-sm font-semibold text-[#0F172A] tabular-nums">
                {totalMatches === 0
                  ? `No sites match "${searchQuery.trim()}"`
                  : `Showing ${liveResults.length} of ${totalMatches} real matching site${totalMatches === 1 ? '' : 's'}`}
              </p>
              {totalMatches > 0 && (
                <button
                  type="button"
                  onClick={() => onExploreCategory('All', searchQuery.trim())}
                  className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                >
                  Open all {totalMatches} in Explore →
                </button>
              )}
            </div>

            {liveResults.length === 0 ? (
              <p className="pt-4 text-sm text-[#64748B]">
                Try a broader keyword like <strong>trust</strong>, <strong>finance</strong>, <strong>code</strong>, or{' '}
                <strong>agent</strong>.
              </p>
            ) : (
              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                {liveResults.map((entry) => {
                  const isPinned = pinnedIds.includes(entry.id);
                  return (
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
                            className={`shrink-0 inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                              isPinned
                                ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                                : 'border-[#CBD2DF] bg-white text-[#334155] hover:border-[#94A3B8]'
                            }`}
                          >
                            <Bookmark className="w-3 h-3" fill={isPinned ? 'currentColor' : 'none'} />
                            {isPinned ? 'Saved' : 'Save'}
                          </button>
                        </div>
                        <p className="mt-1 text-xs text-[#64748B]">
                          {entry.category} · {entry.author}
                          {entry.noKeyOrLocalHint ? ' · No-key hint' : ''}
                        </p>
                        <p className="mt-2 text-xs text-[#475569] line-clamp-2 leading-relaxed">{entry.description}</p>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs pt-2 border-t border-[#E4E7EE]">
                        <button
                          type="button"
                          onClick={() =>
                            onRunPrompt(`Inspect ${entry.name} (${entry.id}) using grounded registry data.`)
                          }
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
                          Open site
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Grounded Dataset Numbers Strip */}
        <div className="mt-10 mx-auto max-w-4xl pt-8 border-t border-[#E4E7EE] grid grid-cols-2 sm:grid-cols-4 gap-6 text-center">
          <div>
            <p className="font-display text-3xl font-bold text-[#0F172A] tabular-nums">{total}</p>
            <p className="mt-1 text-xs text-[#64748B]">Real published sites</p>
          </div>
          <div>
            <p className="font-display text-3xl font-bold text-[#0F172A] tabular-nums">{localNoKey}</p>
            <p className="mt-1 text-xs text-[#64748B]">No-key / local hints</p>
          </div>
          <div>
            <p className="font-display text-3xl font-bold text-[#0F172A] tabular-nums">{callable}</p>
            <p className="mt-1 text-xs text-[#64748B]">Peer-callable hints</p>
          </div>
          <div>
            <p className="font-display text-3xl font-bold text-[#0F172A] tabular-nums">{VERIFIED_PEERS.length}</p>
            <p className="mt-1 text-xs text-[#64748B]">Verified partner sites</p>
          </div>
        </div>
      </section>

      {/* 3 SIMPLE HUMAN STEPS (Zero Jargon, Maximum Clarity) */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="nova-card p-6 sm:p-7 flex flex-col justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#1D4ED8] tabular-nums">01</p>
            <h2 className="mt-2 font-display text-xl font-semibold text-[#0F172A]">Search instantly for free</h2>
            <p className="mt-2 text-sm text-[#475569] leading-relaxed">
              Every website in our directory comes from the official public list. Filter by category, save favorites,
              and read descriptions immediately with zero API key.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('discovery')}
            className="self-start inline-flex items-center gap-1.5 text-sm font-semibold text-[#1D4ED8] hover:underline"
          >
            Browse directory
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="nova-card p-6 sm:p-7 flex flex-col justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#1D4ED8] tabular-nums">02</p>
            <h2 className="mt-2 font-display text-xl font-semibold text-[#0F172A]">Compare real facts clearly</h2>
            <p className="mt-2 text-sm text-[#475569] leading-relaxed">
              Select up to 4 sites to compare side by side. Save your findings as a research brief with verified links
              — never invented ratings or fake traffic numbers.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="self-start inline-flex items-center gap-1.5 text-sm font-semibold text-[#1D4ED8] hover:underline"
          >
            View saved briefs
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="nova-card p-6 sm:p-7 flex flex-col justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#047857] tabular-nums">03</p>
            <h2 className="mt-2 font-display text-xl font-semibold text-[#0F172A]">Approve every action first</h2>
            <p className="mt-2 text-sm text-[#475569] leading-relaxed">
              Your AI key stays strictly inside your browser. Any save, delete, or outside partner request shows the
              complete text and waits for your yes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('security')}
            className="self-start inline-flex items-center gap-1.5 text-sm font-semibold text-[#047857] hover:underline"
          >
            See safety guarantees
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* LIVE INTERACTIVE COMPARISON PREVIEW (Real Data!) */}
      <section className="nova-card overflow-hidden">
        <div className="p-6 sm:p-8 border-b border-[#E4E7EE] flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#1D4ED8] inline-flex items-center gap-1.5">
              <GitCompare className="w-3.5 h-3.5" />
              Real example comparison
            </p>
            <h2 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#0F172A]">
              Agent Customs vs RungLab Trust Peer
            </h2>
            <p className="mt-1 text-sm text-[#475569]">
              Pulled directly from official catalog snapshot{' '}
              <code className="text-xs font-mono text-[#334155]">
                {formatShortCommit(OFFICIAL_SPEC_META.commit)}
              </code>
              . Missing details are honestly marked.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {featuredEntries.length === 2 && (
              <button
                type="button"
                onClick={() => onSaveComparisonBrief(featuredEntries)}
                className="rounded-xl border border-[#CBD2DF] bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#0F172A] hover:bg-[#F7F8FA] transition-colors min-h-[42px] whitespace-nowrap"
              >
                Save this brief
              </button>
            )}
            <button
              type="button"
              onClick={() => onRunPrompt(WORKED_PROMPT)}
              aria-controls="agent-app"
              aria-expanded={false}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0F172A] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-[#1E293B] transition-colors min-h-[42px] whitespace-nowrap"
            >
              Ask AI workspace
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E4E7EE] bg-[#F7F8FA] text-xs font-semibold text-[#475569]">
                <th className="px-6 py-3.5 w-48">Comparison point</th>
                <th className="px-6 py-3.5 text-[#0F172A]">Agent Customs</th>
                <th className="px-6 py-3.5 text-[#0F172A]">RungLab Trust Peer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E7EE] text-sm">
              <tr>
                <td className="px-6 py-3.5 text-[#64748B] font-medium">Publisher</td>
                <td className="px-6 py-3.5 text-[#0F172A]">Monty Bagati</td>
                <td className="px-6 py-3.5 text-[#0F172A]">RungLab</td>
              </tr>
              <tr>
                <td className="px-6 py-3.5 text-[#64748B] font-medium">Focus area</td>
                <td className="px-6 py-3.5 text-[#0F172A]">Trust &amp; Security</td>
                <td className="px-6 py-3.5 text-[#0F172A]">Trust &amp; Security</td>
              </tr>
              <tr>
                <td className="px-6 py-3.5 text-[#64748B] font-medium">Works without API key?</td>
                <td className="px-6 py-3.5 text-[#64748B]">Not stated in listing</td>
                <td className="px-6 py-3.5 text-[#047857] font-medium inline-flex items-center gap-1.5">
                  <Check className="w-4 h-4 shrink-0" />
                  Yes (workbench mode)
                </td>
              </tr>
              <tr>
                <td className="px-6 py-3.5 text-[#64748B] font-medium">Can connect to other AI sites?</td>
                <td className="px-6 py-3.5 text-[#047857] font-medium">Yes (read-only checks)</td>
                <td className="px-6 py-3.5 text-[#047857] font-medium">Yes (3 read-only checks)</td>
              </tr>
              <tr>
                <td className="px-6 py-3.5 text-[#64748B] font-medium">Official website</td>
                <td className="px-6 py-3.5">
                  <a
                    href="https://montbaga.github.io/agent-customs/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#1D4ED8] font-medium hover:underline break-all"
                  >
                    montbaga.github.io/agent-customs
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  </a>
                </td>
                <td className="px-6 py-3.5">
                  <a
                    href="https://agentic.runglab.dev/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#1D4ED8] font-medium hover:underline break-all"
                  >
                    agentic.runglab.dev
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  </a>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* EXPLORE BY CATEGORY (Instant Visual Discovery) */}
      {topCategories.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#0F172A]">Browse by topic</h2>
              <p className="mt-1 text-sm text-[#475569]">Jump straight into any real category from the catalog.</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('discovery')}
              className="text-sm font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap"
            >
              View all categories →
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {topCategories.map(([cat, count]) => (
              <button
                key={cat}
                type="button"
                onClick={() => onExploreCategory(cat)}
                className="nova-card nova-card-hover p-4 text-left flex flex-col justify-between gap-2 min-h-[88px]"
              >
                <span className="text-sm font-semibold text-[#0F172A] leading-snug">{cat}</span>
                <span className="text-xs text-[#64748B] tabular-nums">{count} sites →</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* INTERACTIVE 5-AGENT TEAM */}
      <section className="nova-card p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A]">
              How your 5 AI assistants work together
            </h2>
            <p className="mt-1 text-sm text-[#475569]">
              Click any role below to see exactly what it can — and cannot — do.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('explorer')}
            className="text-sm font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap"
          >
            View live network map →
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-5 flex flex-col gap-2">
            {AGENT_TEAM.map((agent, idx) => {
              const active = agent.id === selectedAgentId;
              return (
                <button
                  key={agent.id}
                  type="button"
                  onClick={() => setSelectedAgentId(agent.id)}
                  className={`w-full text-left rounded-xl border px-4 py-3.5 transition-all ${
                    active
                      ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#0F172A]'
                      : 'border-[#E4E7EE] bg-white hover:bg-[#F7F8FA] text-[#334155]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#0F172A]">
                      0{idx + 1}. {agent.title}
                    </span>
                    <span className="font-mono text-[11px] text-[#64748B] truncate">{agent.id}</span>
                  </div>
                  <p className="mt-1 text-xs text-[#475569] leading-relaxed">{agent.short}</p>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7 rounded-xl border border-[#E4E7EE] bg-[#F7F8FA] p-6 flex flex-col justify-between gap-5">
            <div>
              <p className="font-mono text-xs font-medium text-[#1D4ED8]">{activeAgent.id}</p>
              <h3 className="mt-1.5 font-display text-2xl font-bold text-[#0F172A]">{activeAgent.title}</h3>
              <p className="mt-3 text-sm sm:text-base text-[#334155] leading-relaxed">{activeAgent.detail}</p>
            </div>

            <div className="pt-4 border-t border-[#E4E7EE] space-y-2.5">
              <p className="text-xs font-semibold text-[#475569]">Allowed tools for this role</p>
              <div className="flex flex-wrap gap-2">
                {activeAgent.tools.map((tool) => (
                  <code
                    key={tool}
                    className="rounded-lg border border-[#E4E7EE] bg-white px-2.5 py-1 text-xs font-mono text-[#0F172A]"
                  >
                    {tool}
                  </code>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* VERIFIED PARTNERS & PRIVACY ASSURANCE */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {VERIFIED_PEERS.map((peer) => (
          <div key={peer.id} className="nova-card p-6 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#0F172A]">{peer.label}</h3>
                  <p className="mt-0.5 text-xs font-mono text-[#64748B] break-all">{peer.origin}</p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#047857] whitespace-nowrap">
                  <ShieldCheck className="w-4 h-4" />
                  Verified peer
                </span>
              </div>
              <p className="mt-3 text-sm text-[#475569] leading-relaxed">{peer.summary}</p>
            </div>
            <div className="pt-4 border-t border-[#E4E7EE] flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="text-[#64748B]">{peer.sharedBridgeReads.length} read-only shared checks</span>
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => onNavigate('connections')}
                  className="font-semibold text-[#1D4ED8] hover:underline"
                >
                  Test live link
                </button>
                <a
                  href={safeExternalUrl(peer.siteUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[#334155] hover:text-[#0F172A]"
                >
                  Visit
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>
        ))}
      </section>

      {/* Honest BYOK Privacy Note */}
      <section className="rounded-2xl border border-[#CBD2DF] bg-[#0F172A] p-6 sm:p-8 text-white flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-blue-300">
            <Lock className="w-3.5 h-3.5" />
            Privacy by design
          </div>
          <h2 className="mt-2 font-display text-xl sm:text-2xl font-bold">
            Want to chat directly with the 5-agent team?
          </h2>
          <p className="mt-2 text-sm text-slate-300 leading-relaxed">
            Catalog search and comparisons work immediately with zero key. To run live AI conversations, add your own
            provider key in settings — it stays strictly inside your browser and is never shared with external sites.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-[#0F172A] hover:bg-slate-100 transition-colors min-h-[44px] whitespace-nowrap"
          >
            Add AI key
          </button>
          <button
            type="button"
            onClick={() => onNavigate('workspace')}
            aria-controls="agent-app"
            aria-expanded={false}
            className="rounded-xl bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1E40AF] transition-colors min-h-[44px] whitespace-nowrap"
          >
            Open workspace
          </button>
        </div>
      </section>
    </div>
  );
}
