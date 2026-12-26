import { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  GitCompare,
  Globe,
  LayoutGrid,
  List,
  Search,
  X,
} from 'lucide-react';
import type { AgentManifest, RegistryDataset, RegistryEntry } from '../lib/types';
import { safeExternalUrl, validateHttpsUrl, validateManifest } from '../lib/validators';

interface DiscoveryViewProps {
  dataset: RegistryDataset | null;
  pinnedIds: string[];
  initialCategory?: string;
  initialQuery?: string;
  onTogglePin: (entry: RegistryEntry) => void;
  onSaveComparisonBrief: (entries: RegistryEntry[]) => void;
  onRunPrompt: (prompt: string) => void;
  onProbeManifestLogged: (origin: string, outcome: 'succeeded' | 'error' | 'declined', detail: string) => void;
}

export function DiscoveryView({
  dataset,
  pinnedIds,
  initialCategory = 'All',
  initialQuery = '',
  onTogglePin,
  onSaveComparisonBrief,
  onRunPrompt,
  onProbeManifestLogged,
}: DiscoveryViewProps) {
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory);
  const [callableOnly, setCallableOnly] = useState(false);
  const [localOnly, setLocalOnly] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [inspected, setInspected] = useState<RegistryEntry | null>(null);
  const [proberOpen, setProberOpen] = useState(false);

  // Sync incoming search/category shortcuts from Home or Saved
  useEffect(() => {
    setCategory(initialCategory || 'All');
  }, [initialCategory]);

  useEffect(() => {
    setQuery(initialQuery || '');
  }, [initialQuery]);

  // Live external manifest prober state (explicit consent before contact)
  const [probeUrl, setProbeUrl] = useState('https://montbaga.github.io/agent-customs/agent-manifest.json');
  const [probeConsentOpen, setProbeConsentOpen] = useState(false);
  const [approvedProbe, setApprovedProbe] = useState<{ url: string; origin: string } | null>(null);
  const [probeLoading, setProbeLoading] = useState(false);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [probeResult, setProbeResult] = useState<{
    origin: string;
    url: string;
    manifest: AgentManifest;
    findings: ReturnType<typeof validateManifest>;
  } | null>(null);

  const categories = useMemo(() => {
    if (!dataset) return ['All'];
    return ['All', ...Object.keys(dataset.stats.categoryCounts).sort()];
  }, [dataset]);

  const filtered = useMemo(() => {
    if (!dataset) return [];
    const q = query.trim().toLowerCase();
    const words = q.split(/\s+/).filter(Boolean);
    return dataset.entries.filter((e) => {
      if (category !== 'All' && e.category !== category) return false;
      if (callableOnly && !e.callableByPeersHint) return false;
      if (localOnly && !e.noKeyOrLocalHint) return false;
      if (!words.length) return true;
      const hay = `${e.name} ${e.description} ${e.author} ${e.url} ${e.category}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [dataset, query, category, callableOnly, localOnly]);

  const compareEntries = useMemo(() => {
    if (!dataset) return [];
    return selectedIds
      .map((id) => dataset.entries.find((e) => e.id === id))
      .filter((e): e is RegistryEntry => Boolean(e));
  }, [dataset, selectedIds]);

  const toggleCompare = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 4) return prev;
      return [...prev, id];
    });
  };

  const requestProbe = () => {
    setProbeError(null);
    setProbeResult(null);
    const check = validateHttpsUrl(probeUrl, { allowLoopback: false });
    if (!check.ok || !check.normalized || !check.origin) {
      setProbeConsentOpen(false);
      setApprovedProbe(null);
      setProbeError(check.error || 'Please enter a valid HTTPS link.');
      return;
    }
    setApprovedProbe({ url: check.normalized, origin: check.origin });
    setProbeConsentOpen(true);
  };

  const executeProbe = async () => {
    const target = approvedProbe;
    setProbeConsentOpen(false);
    setApprovedProbe(null);
    if (!target) return;

    const check = validateHttpsUrl(target.url, { allowLoopback: false });
    if (!check.ok || !check.normalized || !check.origin || check.origin !== target.origin) {
      setProbeError('Approved URL is no longer valid. Please re-check and approve again.');
      return;
    }

    setProbeLoading(true);
    setProbeError(null);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(check.normalized, {
        method: 'GET',
        credentials: 'omit',
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} from ${check.origin}.`);
      }
      const rawText = await response.text();
      if (rawText.length > 1024 * 1024) {
        throw new Error('Manifest response exceeded the 1 MB safety limit.');
      }
      const json = JSON.parse(rawText) as AgentManifest;
      const findings = validateManifest(json);
      setProbeResult({
        origin: check.origin,
        url: check.normalized,
        manifest: json,
        findings,
      });
      onProbeManifestLogged(check.origin, 'succeeded', `Fetched and validated ${check.normalized}`);
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'AbortError'
          ? `Request to ${check.origin} timed out after 10 seconds.`
          : err instanceof Error
            ? `${err.message} (Check that the site uses HTTPS and allows browser requests.)`
            : 'Could not read that website manifest.';
      setProbeError(message);
      onProbeManifestLogged(check.origin, 'error', message);
    } finally {
      window.clearTimeout(timer);
      setProbeLoading(false);
    }
  };

  const clearFilters = () => {
    setQuery('');
    setCategory('All');
    setCallableOnly(false);
    setLocalOnly(false);
  };

  return (
    <div className="space-y-6 pb-20 nova-enter">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#0F172A]">Explore AI websites</h1>
          <p className="mt-1 text-sm text-[#475569]">
            Browse all {dataset?.stats.totalSites ?? 218} real published sites, save favorites, and select up to 4 to
            compare side by side.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setProberOpen((v) => !v)}
          className="inline-flex items-center gap-2 rounded-xl border border-[#CBD2DF] bg-white px-4 py-2 text-xs sm:text-sm font-medium text-[#0F172A] hover:bg-[#F7F8FA] min-h-[40px] whitespace-nowrap"
        >
          <Globe className="w-4 h-4 text-[#1D4ED8]" />
          Check external URL
          {proberOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {/* Collapsible External Website Checker */}
      {proberOpen && (
        <div className="nova-card p-5 space-y-3 nova-enter">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">Check any public AI website manifest</h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Reads only that website&apos;s public JSON file after you confirm. Your AI key is never sent.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <label htmlFor="probe-url-input" className="sr-only">
              External agent manifest URL
            </label>
            <input
              id="probe-url-input"
              type="url"
              value={probeUrl}
              onChange={(e) => {
                setProbeUrl(e.target.value);
                setProbeConsentOpen(false);
                setApprovedProbe(null);
              }}
              placeholder="https://partner.example/agent-manifest.json"
              className="flex-1 rounded-xl border border-[#CBD2DF] px-3.5 py-2.5 text-sm font-mono text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none min-h-[44px]"
            />
            <button
              type="button"
              disabled={probeLoading}
              onClick={requestProbe}
              className="rounded-xl bg-[#0F172A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1E293B] disabled:opacity-60 min-h-[44px] whitespace-nowrap"
            >
              {probeLoading ? 'Checking…' : 'Check site'}
            </button>
          </div>

          {probeConsentOpen && approvedProbe && (
            <div className="rounded-xl border border-amber-300 bg-[#FFFBEB] p-4 text-sm text-amber-950 space-y-2.5">
              <p className="font-semibold">Permission required before connecting</p>
              <p className="text-xs leading-relaxed">
                Send a public read-only request from your browser to{' '}
                <span className="font-mono font-semibold break-all">{approvedProbe.url}</span>? No API keys or private
                saved data will be shared.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={executeProbe}
                  className="rounded-lg bg-[#1D4ED8] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF] min-h-[38px]"
                >
                  Allow once
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const origin = approvedProbe.origin;
                    setProbeConsentOpen(false);
                    setApprovedProbe(null);
                    onProbeManifestLogged(origin, 'declined', 'Visitor declined manifest probe request.');
                  }}
                  className="rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-amber-100 min-h-[38px]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {probeError && (
            <div className="rounded-xl border border-red-200 bg-[#FEF2F2] px-4 py-3 text-xs text-red-800">
              {probeError}
            </div>
          )}

          {probeResult && (
            <div className="rounded-xl border border-[#E4E7EE] bg-[#F7F8FA] p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#0F172A]">
                  {probeResult.manifest.brand || probeResult.origin} · {probeResult.manifest.networks?.length || 0}{' '}
                  network(s)
                </span>
                <span className="font-mono text-[#64748B] break-all">{probeResult.url}</span>
              </div>
              <div className="space-y-1">
                {probeResult.findings.map((f) => (
                  <p key={f.id} className="text-xs text-[#334155]">
                    <span
                      className={`font-mono font-semibold mr-2 ${
                        f.status === 'PASS'
                          ? 'text-[#047857]'
                          : f.status === 'FAIL'
                          ? 'text-[#B91C1C]'
                          : 'text-[#B45309]'
                      }`}
                    >
                      {f.status}
                    </span>
                    {f.message}
                  </p>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Search & Plain-English Filters */}
      <div className="nova-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <label htmlFor="registry-search" className="sr-only">
              Search public registry
            </label>
            <input
              id="registry-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, topic, author, or website…"
              className="w-full rounded-xl border border-[#CBD2DF] pl-10 pr-3.5 py-2.5 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none min-h-[44px]"
            />
          </div>
          <label htmlFor="registry-category" className="sr-only">
            Filter by category
          </label>
          <select
            id="registry-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-xl border border-[#CBD2DF] pl-3.5 pr-8 py-2.5 text-sm text-[#0F172A] bg-white focus:border-[#1D4ED8] focus:outline-none min-h-[44px]"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'All' ? 'All topics' : cat}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-xl border border-[#E4E7EE] bg-[#F1F3F7] p-1 self-start md:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Card view"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors min-h-[34px] ${
                viewMode === 'grid' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Table view"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors min-h-[34px] ${
                viewMode === 'table' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Table
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs pt-1">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <label className="inline-flex items-center gap-2 cursor-pointer text-[#334155]">
              <input
                type="checkbox"
                checked={localOnly}
                onChange={(e) => setLocalOnly(e.target.checked)}
                className="rounded border-[#CBD2DF] accent-[#1D4ED8] w-4 h-4"
              />
              Works without API key (hint)
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer text-[#334155]">
              <input
                type="checkbox"
                checked={callableOnly}
                onChange={(e) => setCallableOnly(e.target.checked)}
                className="rounded border-[#CBD2DF] accent-[#1D4ED8] w-4 h-4"
              />
              Can connect to other AI sites (hint)
            </label>
            {(query || category !== 'All' || localOnly || callableOnly) && (
              <button
                type="button"
                onClick={clearFilters}
                className="font-semibold text-[#1D4ED8] hover:underline"
              >
                Reset filters
              </button>
            )}
          </div>
          <span className="text-[#64748B] tabular-nums">
            Showing {filtered.length} of {dataset?.stats.totalSites ?? 0} sites
          </span>
        </div>
      </div>

      {/* Results: Empty / Cards / Table */}
      {filtered.length === 0 ? (
        <div className="nova-card p-12 text-center space-y-3">
          <p className="text-base font-semibold text-[#0F172A]">No matching sites found</p>
          <p className="text-sm text-[#64748B]">Try removing a filter or searching a simpler keyword.</p>
          <button
            type="button"
            onClick={clearFilters}
            className="rounded-xl bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF] min-h-[38px]"
          >
            Show all {dataset?.stats.totalSites ?? 218} sites
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.slice(0, 60).map((entry) => {
            const isPinned = pinnedIds.includes(entry.id);
            const isSelected = selectedIds.includes(entry.id);
            return (
              <div
                key={entry.id}
                className={`nova-card nova-card-hover p-5 flex flex-col justify-between gap-4 ${
                  isSelected ? 'border-[#1D4ED8] ring-2 ring-[#1D4ED8]/15' : ''
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-base font-semibold text-[#0F172A] leading-snug">{entry.name}</h3>
                    <button
                      type="button"
                      onClick={() => onTogglePin(entry)}
                      aria-label={isPinned ? `Unpin ${entry.name}` : `Pin ${entry.name}`}
                      className={`shrink-0 inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors min-h-[32px] ${
                        isPinned
                          ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                          : 'border-[#E4E7EE] bg-white text-[#475569] hover:border-[#CBD2DF]'
                      }`}
                    >
                      <Bookmark className="w-3.5 h-3.5" fill={isPinned ? 'currentColor' : 'none'} />
                      {isPinned ? 'Saved' : 'Save'}
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-[#64748B]">
                    {entry.category} · {entry.author}
                  </p>
                  <p className="mt-2.5 text-sm text-[#475569] leading-relaxed line-clamp-3">{entry.description}</p>
                  {(entry.noKeyOrLocalHint || entry.callableByPeersHint) && (
                    <p className="mt-2.5 text-xs text-[#047857] font-medium">
                      {[
                        entry.noKeyOrLocalHint ? 'No-key hint' : '',
                        entry.callableByPeersHint ? 'Peer-ready hint' : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-[#E4E7EE] flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => toggleCompare(entry.id)}
                      className={`inline-flex items-center gap-1 font-semibold transition-colors ${
                        isSelected ? 'text-[#1D4ED8]' : 'text-[#334155] hover:text-[#1D4ED8]'
                      }`}
                    >
                      <GitCompare className="w-3.5 h-3.5" />
                      {isSelected ? 'Selected' : 'Compare'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspected(entry)}
                      className="font-medium text-[#475569] hover:text-[#0F172A]"
                    >
                      Details
                    </button>
                  </div>
                  <a
                    href={safeExternalUrl(entry.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[#475569] hover:text-[#0F172A]"
                  >
                    Open
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="nova-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F7F8FA] border-b border-[#E4E7EE] text-xs font-semibold text-[#475569]">
                <tr>
                  <th className="px-5 py-3">Website</th>
                  <th className="px-4 py-3">Topic</th>
                  <th className="px-4 py-3">Publisher</th>
                  <th className="px-4 py-3">No-key</th>
                  <th className="px-4 py-3">Peer-ready</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EE]">
                {filtered.slice(0, 60).map((entry) => {
                  const isPinned = pinnedIds.includes(entry.id);
                  const isSelected = selectedIds.includes(entry.id);
                  return (
                    <tr key={entry.id} className="hover:bg-[#F7F8FA] transition-colors">
                      <td className="px-5 py-3 font-semibold text-[#0F172A] min-w-[200px]">
                        <button
                          type="button"
                          onClick={() => setInspected(entry)}
                          className="text-left hover:text-[#1D4ED8] hover:underline"
                        >
                          {entry.name}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#475569] whitespace-nowrap">{entry.category}</td>
                      <td className="px-4 py-3 text-xs text-[#475569]">{entry.author}</td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        <span className={entry.noKeyOrLocalHint ? 'text-[#047857] font-medium' : 'text-[#64748B]'}>
                          {entry.noKeyOrLocalHint ? 'Yes' : 'Not stated'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        <span className={entry.callableByPeersHint ? 'text-[#047857] font-medium' : 'text-[#64748B]'}>
                          {entry.callableByPeersHint ? 'Yes' : 'Not stated'}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3 text-xs">
                          <button
                            type="button"
                            onClick={() => toggleCompare(entry.id)}
                            className={`font-semibold ${isSelected ? 'text-[#1D4ED8]' : 'text-[#334155] hover:text-[#1D4ED8]'}`}
                          >
                            {isSelected ? 'Remove' : 'Compare'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onTogglePin(entry)}
                            className={`font-semibold ${isPinned ? 'text-[#1D4ED8]' : 'text-[#334155] hover:text-[#1D4ED8]'}`}
                          >
                            {isPinned ? 'Saved' : 'Save'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {filtered.length > 60 && (
        <p className="text-xs text-[#64748B] text-center">
          Showing the first 60 of {filtered.length} matching sites for fast scrolling. Use search or topic filters to
          narrow further.
        </p>
      )}

      {/* Sticky Bottom Compare Bar */}
      {compareEntries.length > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-2xl nova-enter">
          <div className="rounded-2xl border border-[#CBD2DF] bg-[#0F172A] px-4 py-3 text-white shadow-2xl flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <GitCompare className="w-4 h-4 text-blue-300 shrink-0" />
              <span className="font-semibold tabular-nums whitespace-nowrap">
                {compareEntries.length}/4 selected
              </span>
              <span className="hidden sm:inline text-slate-300 truncate">
                {compareEntries.map((e) => e.name).join(' · ')}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 min-h-[34px]"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => setCompareOpen(true)}
                className="rounded-lg bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF] min-h-[34px] whitespace-nowrap"
              >
                Compare now
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Side-by-Side Compare Modal */}
      {compareOpen && compareEntries.length > 0 && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="compare-modal-title"
        >
          <div className="w-full max-w-4xl rounded-2xl border border-[#CBD2DF] bg-white p-6 space-y-5 max-h-[88vh] overflow-y-auto shadow-2xl nova-enter">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="compare-modal-title" className="font-display text-2xl font-bold text-[#0F172A]">
                  Side-by-side comparison
                </h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Comparing {compareEntries.length} real published site(s). Missing details are never invented.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompareOpen(false)}
                aria-label="Close comparison"
                className="rounded-lg p-2 text-[#64748B] hover:bg-[#F1F3F7]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#E4E7EE]">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-[#F7F8FA] border-b border-[#E4E7EE]">
                  <tr>
                    <th className="px-4 py-3 text-[#475569] font-semibold">Detail</th>
                    {compareEntries.map((entry) => (
                      <th key={entry.id} className="px-4 py-3 text-[#0F172A] font-semibold min-w-[160px]">
                        {entry.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7EE]">
                  <tr>
                    <td className="px-4 py-3 text-[#64748B] font-medium">Topic</td>
                    {compareEntries.map((e) => (
                      <td key={e.id} className="px-4 py-3 text-[#0F172A]">
                        {e.category}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-4 py-3 text-[#64748B] font-medium">Publisher</td>
                    {compareEntries.map((e) => (
                      <td key={e.id} className="px-4 py-3 text-[#0F172A]">
                        {e.author}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-4 py-3 text-[#64748B] font-medium">No-key / local hint</td>
                    {compareEntries.map((e) => (
                      <td
                        key={e.id}
                        className={`px-4 py-3 font-medium ${e.noKeyOrLocalHint ? 'text-[#047857]' : 'text-[#64748B]'}`}
                      >
                        {e.noKeyOrLocalHint ? 'Yes (stated)' : 'Not stated'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-4 py-3 text-[#64748B] font-medium">Peer-callable hint</td>
                    {compareEntries.map((e) => (
                      <td
                        key={e.id}
                        className={`px-4 py-3 font-medium ${e.callableByPeersHint ? 'text-[#047857]' : 'text-[#64748B]'}`}
                      >
                        {e.callableByPeersHint ? 'Yes (stated)' : 'Not stated'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-4 py-3 text-[#64748B] font-medium align-top">Description</td>
                    {compareEntries.map((e) => (
                      <td key={e.id} className="px-4 py-3 text-xs text-[#475569] leading-relaxed align-top">
                        {e.description}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-4 py-3 text-[#64748B] font-medium">Official site</td>
                    {compareEntries.map((e) => (
                      <td key={e.id} className="px-4 py-3">
                        <a
                          href={safeExternalUrl(e.url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#1D4ED8] font-medium hover:underline"
                        >
                          Visit
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setCompareOpen(false)}
                className="rounded-xl border border-[#CBD2DF] bg-white px-4 py-2 text-xs sm:text-sm font-medium text-[#0F172A] hover:bg-[#F7F8FA] min-h-[40px]"
              >
                Close
              </button>
              {compareEntries.length >= 2 && (
                <button
                  type="button"
                  onClick={() => {
                    onSaveComparisonBrief(compareEntries);
                    setCompareOpen(false);
                  }}
                  className="rounded-xl bg-[#1D4ED8] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#1E40AF] min-h-[40px]"
                >
                  Save as research brief
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Details Modal */}
      {inspected && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="entry-detail-title"
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#CBD2DF] bg-white p-6 space-y-4 max-h-[85vh] overflow-y-auto shadow-2xl nova-enter">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="entry-detail-title" className="font-display text-xl font-bold text-[#0F172A]">
                  {inspected.name}
                </h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  {inspected.category} · {inspected.author}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspected(null)}
                aria-label="Close details"
                className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F1F3F7]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-[#334155] leading-relaxed">{inspected.description}</p>
            <dl className="grid grid-cols-1 gap-2 rounded-xl bg-[#F7F8FA] border border-[#E4E7EE] p-3.5 text-xs">
              <div>
                <dt className="text-[#64748B]">Website origin</dt>
                <dd className="font-mono text-[#0F172A] break-all">{inspected.origin}</dd>
              </div>
              <div>
                <dt className="text-[#64748B]">Catalog ID</dt>
                <dd className="font-mono text-[#0F172A]">{inspected.id}</dd>
              </div>
              <div>
                <dt className="text-[#64748B]">No-key / local hint</dt>
                <dd className="text-[#0F172A] font-medium">
                  {inspected.noKeyOrLocalHint ? 'Yes (stated in listing)' : 'Not stated'}
                </dd>
              </div>
              {inspected.networkUrl && (
                <div>
                  <dt className="text-[#64748B]">Listed network URL</dt>
                  <dd className="font-mono text-[#1D4ED8] break-all">{inspected.networkUrl}</dd>
                </div>
              )}
            </dl>
            <p className="text-xs text-[#64748B]">
              Source: official catalog snapshot (<span className="font-mono">59efd72</span>). Listing details do not
              guarantee live uptime.
            </p>
            <div className="flex flex-wrap gap-2 justify-end">
              <button
                type="button"
                onClick={() => {
                  const target = inspected;
                  setInspected(null);
                  onRunPrompt(`Inspect ${target.name} (${target.id}) using grounded registry data.`);
                }}
                className="rounded-xl border border-[#CBD2DF] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#F7F8FA] min-h-[38px]"
              >
                Ask AI agents
              </button>
              {inspected.networkUrl && (
                <button
                  type="button"
                  onClick={() => {
                    try {
                      const base = safeExternalUrl(inspected.url);
                      if (!base) throw new Error('Invalid URL');
                      const guessedManifest = new URL(
                        'agent-manifest.json',
                        base.endsWith('/') ? base : `${base}/`
                      ).href;
                      setProbeUrl(guessedManifest);
                      setProbeConsentOpen(false);
                      setApprovedProbe(null);
                      setProberOpen(true);
                      setInspected(null);
                    } catch {
                      setProbeError('Could not build a valid manifest URL for this entry.');
                    }
                  }}
                  className="rounded-xl border border-[#CBD2DF] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F7F8FA] min-h-[38px]"
                >
                  Check live manifest
                </button>
              )}
              <a
                href={safeExternalUrl(inspected.url)}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF] min-h-[38px] inline-flex items-center gap-1"
              >
                Visit website
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
