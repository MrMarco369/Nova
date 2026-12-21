import { useMemo, useState } from 'react';
import { Bookmark, ExternalLink, Globe, Search, X } from 'lucide-react';
import type { AgentManifest, RegistryDataset, RegistryEntry } from '../lib/types';
import { validateHttpsUrl, validateManifest } from '../lib/validators';

interface DiscoveryViewProps {
  dataset: RegistryDataset | null;
  pinnedIds: string[];
  onTogglePin: (entry: RegistryEntry) => void;
  onSaveComparisonBrief: (entries: RegistryEntry[]) => void;
  onProbeManifestLogged: (origin: string, outcome: 'succeeded' | 'error' | 'declined', detail: string) => void;
}

export function DiscoveryView({
  dataset,
  pinnedIds,
  onTogglePin,
  onSaveComparisonBrief,
  onProbeManifestLogged,
}: DiscoveryViewProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [callableOnly, setCallableOnly] = useState(false);
  const [localOnly, setLocalOnly] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [inspected, setInspected] = useState<RegistryEntry | null>(null);

  // Live external manifest prober state (explicit consent before contact)
  const [probeUrl, setProbeUrl] = useState('https://montbaga.github.io/agent-customs/agent-manifest.json');
  const [probeConsentOpen, setProbeConsentOpen] = useState(false);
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
    return dataset.entries.filter((e) => {
      if (category !== 'All' && e.category !== category) return false;
      if (callableOnly && !e.callableByPeersHint) return false;
      if (localOnly && !e.noKeyOrLocalHint) return false;
      if (!q) return true;
      return (
        e.name.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q) ||
        e.author.toLowerCase().includes(q) ||
        e.url.toLowerCase().includes(q)
      );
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
    const check = validateHttpsUrl(probeUrl, { allowLoopback: true });
    if (!check.ok) {
      setProbeError(check.error || 'Invalid URL.');
      return;
    }
    setProbeConsentOpen(true);
  };

  const executeProbe = async () => {
    setProbeConsentOpen(false);
    const check = validateHttpsUrl(probeUrl, { allowLoopback: true });
    if (!check.ok || !check.normalized || !check.origin) return;

    setProbeLoading(true);
    setProbeError(null);
    try {
      const response = await fetch(check.normalized, {
        method: 'GET',
        credentials: 'omit',
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} from ${check.origin}.`);
      }
      const json = (await response.json()) as AgentManifest;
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
        err instanceof Error
          ? `${err.message} (Verify HTTPS, JSON syntax, and Access-Control-Allow-Origin headers.)`
          : 'Failed to fetch external manifest.';
      setProbeError(message);
      onProbeManifestLogged(check.origin, 'error', message);
    } finally {
      setProbeLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Agent Discovery</h1>
        <p className="mt-1 text-sm text-slate-600">
          Search the official {dataset?.stats.totalSites ?? 218}-site Open Agentic Web registry, compare entries, or
          probe any public HTTPS <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">agent-manifest.json</code>{' '}
          with consent.
        </p>
      </div>

      {/* Live External Manifest Prober */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Globe className="w-4 h-4 text-blue-700" />
          Live external manifest prober (consent required)
        </div>
        <p className="mt-1 text-xs text-slate-600">
          Fetches only the public JSON file with <code className="font-mono">credentials: "omit"</code> — your BYOK API key is never sent.
        </p>
        <div className="mt-3 flex flex-col sm:flex-row gap-2">
          <label htmlFor="probe-url-input" className="sr-only">
            External agent manifest URL
          </label>
          <input
            id="probe-url-input"
            type="url"
            value={probeUrl}
            onChange={(e) => setProbeUrl(e.target.value)}
            placeholder="https://partner.example/agent-manifest.json"
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-blue-600 focus:outline-none min-h-[42px]"
          />
          <button
            type="button"
            disabled={probeLoading}
            onClick={requestProbe}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60 min-h-[42px] whitespace-nowrap"
          >
            {probeLoading ? 'Fetching…' : 'Probe manifest'}
          </button>
        </div>

        {probeConsentOpen && (
          <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
            <p className="font-semibold">Confirm external request</p>
            <p className="mt-1 text-xs leading-relaxed">
              This will send a public unauthenticated GET request from your browser to{' '}
              <span className="font-mono font-semibold">{validateHttpsUrl(probeUrl, { allowLoopback: true }).origin}</span>{' '}
              to read its published manifest. No API keys or private data will be sent.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={executeProbe}
                className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 min-h-[36px]"
              >
                Allow request
              </button>
              <button
                type="button"
                onClick={() => {
                  const origin = validateHttpsUrl(probeUrl, { allowLoopback: true }).origin || probeUrl;
                  setProbeConsentOpen(false);
                  onProbeManifestLogged(origin, 'declined', 'Visitor declined manifest probe request.');
                }}
                className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 min-h-[36px]"
              >
                Decline
              </button>
            </div>
          </div>
        )}

        {probeError && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            {probeError}
          </div>
        )}

        {probeResult && (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-900">
                {probeResult.manifest.brand || probeResult.origin} · {probeResult.manifest.networks?.length || 0} network(s)
              </span>
              <span className="font-mono text-slate-500 break-all">{probeResult.url}</span>
            </div>
            <div className="space-y-1">
              {probeResult.findings.map((f) => (
                <p key={f.id} className="text-xs text-slate-700">
                  <span
                    className={`font-mono font-semibold mr-2 ${
                      f.status === 'PASS' ? 'text-emerald-700' : f.status === 'FAIL' ? 'text-red-700' : 'text-amber-700'
                    }`}
                  >
                    {f.status} {f.code}
                  </span>
                  {f.message}
                </p>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <label htmlFor="registry-search" className="sr-only">
              Search public registry
            </label>
            <input
              id="registry-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, description, author, or URL…"
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none min-h-[42px]"
            />
          </div>
          <label htmlFor="registry-category" className="sr-only">
            Filter by category
          </label>
          <select
            id="registry-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 bg-white min-h-[42px]"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'All' ? 'All categories' : cat}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700">
              <input
                type="checkbox"
                checked={callableOnly}
                onChange={(e) => setCallableOnly(e.target.checked)}
                className="rounded border-slate-300 text-blue-700"
              />
              Peer-callable hints only
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700">
              <input
                type="checkbox"
                checked={localOnly}
                onChange={(e) => setLocalOnly(e.target.checked)}
                className="rounded border-slate-300 text-blue-700"
              />
              Local/no-key hints only
            </label>
          </div>
          <span className="text-slate-500 tabular-nums">
            Showing {filtered.length} of {dataset?.stats.totalSites ?? 0} entries
          </span>
        </div>
      </div>

      {/* Comparison Tray */}
      {compareEntries.length > 0 && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-blue-950">
              Comparing {compareEntries.length} selected site(s) (max 4)
            </p>
            <div className="flex items-center gap-2">
              {compareEntries.length >= 2 && (
                <button
                  type="button"
                  onClick={() => onSaveComparisonBrief(compareEntries)}
                  className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 min-h-[36px]"
                >
                  Save as research brief
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="rounded-lg border border-blue-300 bg-white px-3 py-1.5 text-xs font-medium text-blue-900 hover:bg-blue-100 min-h-[36px]"
              >
                Clear
              </button>
            </div>
          </div>
          <div className="overflow-x-auto rounded-lg border border-blue-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Site</th>
                  <th className="px-3 py-2">Category</th>
                  <th className="px-3 py-2">Author</th>
                  <th className="px-3 py-2">Peer-callable hint</th>
                  <th className="px-3 py-2">Local/no-key hint</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {compareEntries.map((entry) => (
                  <tr key={entry.id}>
                    <td className="px-3 py-2 font-medium text-slate-900">{entry.name}</td>
                    <td className="px-3 py-2 text-slate-600">{entry.category}</td>
                    <td className="px-3 py-2 text-slate-600">{entry.author}</td>
                    <td className="px-3 py-2 text-slate-700">{entry.callableByPeersHint ? 'Yes (hint)' : 'Not stated'}</td>
                    <td className="px-3 py-2 text-slate-700">{entry.noKeyOrLocalHint ? 'Yes (hint)' : 'Not stated'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Registry List */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          No published sites match your filters. Try clearing the search box or switching to All categories.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.slice(0, 60).map((entry) => {
            const isPinned = pinnedIds.includes(entry.id);
            const isSelected = selectedIds.includes(entry.id);
            return (
              <div key={entry.id} className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900">{entry.name}</h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {entry.category} · {entry.author}
                        {entry.callableByPeersHint ? ' · Peer-callable hint' : ''}
                        {entry.noKeyOrLocalHint ? ' · Local/no-key hint' : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onTogglePin(entry)}
                      aria-label={isPinned ? `Unpin ${entry.name}` : `Pin ${entry.name}`}
                      className={`shrink-0 rounded-lg border p-2 transition-colors min-h-[36px] min-w-[36px] ${
                        isPinned
                          ? 'border-blue-300 bg-blue-50 text-blue-700'
                          : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                      }`}
                    >
                      <Bookmark className="w-4 h-4" fill={isPinned ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-slate-600 leading-relaxed line-clamp-3">{entry.description}</p>
                </div>

                <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setInspected(entry)}
                      className="font-medium text-blue-700 hover:underline"
                    >
                      Details
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleCompare(entry.id)}
                      className={`font-medium hover:underline ${isSelected ? 'text-slate-900' : 'text-slate-600'}`}
                    >
                      {isSelected ? 'Remove compare' : 'Compare'}
                    </button>
                  </div>
                  <a
                    href={entry.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900"
                  >
                    Open site
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {filtered.length > 60 && (
        <p className="text-xs text-slate-500 text-center">
          Showing the first 60 of {filtered.length} matching sites for smooth mobile scrolling. Narrow your search to see specific entries.
        </p>
      )}

      {/* Details Modal */}
      {inspected && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="entry-detail-title"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="entry-detail-title" className="text-lg font-bold text-slate-900">
                  {inspected.name}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {inspected.category} · {inspected.author}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspected(null)}
                aria-label="Close details"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed">{inspected.description}</p>
            <dl className="grid grid-cols-1 gap-2 rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs">
              <div>
                <dt className="text-slate-500">Origin</dt>
                <dd className="font-mono text-slate-900 break-all">{inspected.origin}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Registry ID</dt>
                <dd className="font-mono text-slate-900">{inspected.id}</dd>
              </div>
              {inspected.networkUrl && (
                <div>
                  <dt className="text-slate-500">Listed Network URL</dt>
                  <dd className="font-mono text-blue-700 break-all">{inspected.networkUrl}</dd>
                </div>
              )}
            </dl>
            <p className="text-xs text-slate-500">
              Source: official <span className="font-mono">docs/agentic_websites.md</span> (commit{' '}
              <span className="font-mono">59efd72</span>). Listing metadata does not guarantee live uptime or conformance.
            </p>
            <div className="flex flex-wrap gap-2 justify-end">
              {inspected.networkUrl && (
                <button
                  type="button"
                  onClick={() => {
                    const guessedManifest = new URL('agent-manifest.json', inspected.url.endsWith('/') ? inspected.url : inspected.url + '/').href;
                    setProbeUrl(guessedManifest);
                    setInspected(null);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 min-h-[38px]"
                >
                  Load into prober
                </button>
              )}
              <a
                href={inspected.url}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800 min-h-[38px] inline-flex items-center gap-1"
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
