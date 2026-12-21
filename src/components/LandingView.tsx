import { ArrowRight, ExternalLink, ShieldCheck } from 'lucide-react';
import type { RegistryDataset, ScreenId } from '../lib/types';
import { OFFICIAL_SPEC_META, VERIFIED_PEERS } from '../lib/verifiedPeers';
import { formatShortCommit } from '../lib/validators';

interface LandingViewProps {
  dataset: RegistryDataset | null;
  onNavigate: (screen: ScreenId) => void;
}

const AGENTS = [
  {
    name: 'nova_coordinator',
    role: 'Front coordinator',
    summary: 'Interprets business research requests, delegates to specialized agents, combines verified findings, and reports incomplete operations.',
  },
  {
    name: 'research_agent',
    role: 'Grounded registry researcher',
    summary: 'Queries the 218-site official public registry dataset using read-only actions and cites commit provenance for every fact.',
  },
  {
    name: 'analysis_agent',
    role: 'Comparison analyst',
    summary: 'Compares 2 to 4 registry entries side-by-side without inventing prices, traffic scores, or unverified SLAs.',
  },
  {
    name: 'discovery_agent',
    role: 'Cross-origin peer specialist',
    summary: 'Finds candidate networks and routes consent-gated inspection requests to Agent Customs and RungLab Trust Peer.',
  },
  {
    name: 'verification_agent',
    role: 'Evidence & write gatekeeper',
    summary: 'Checks every cited registry ID before saving a brief and isolates irreversible delete actions behind explicit confirmation.',
  },
];

export function LandingView({ dataset, onNavigate }: LandingViewProps) {
  const total = dataset?.stats.totalSites ?? 218;
  const callable = dataset?.stats.callableByPeersHint ?? 125;
  const localNoKey = dataset?.stats.noKeyOrLocalHint ?? 39;

  return (
    <div className="space-y-12 pb-8">
      {/* Hero Section */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-10 lg:p-12">
        <div className="max-w-3xl">
          <p className="text-xs font-medium text-slate-500">
            Open Agentic Web · {OFFICIAL_SPEC_META.profile} ({OFFICIAL_SPEC_META.profileDate}) · Commit{' '}
            <span className="font-mono">{formatShortCommit(OFFICIAL_SPEC_META.commit)}</span>
          </p>
          <h1
            className="mt-4 text-3xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-tight"
            style={{ textWrap: 'balance' }}
          >
            Interoperable multi-agent business research that runs in your browser.
          </h1>
          <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl">
            Project Nova publishes a declarative 5-agent network, runs the official Open Agentic Web browser runtime,
            grounds every claim in the official {total}-site public registry, and connects to independently hosted peer
            networks only after explicit visitor consent.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('workspace')}
              aria-controls="agent-app"
              aria-expanded={false}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 transition-colors min-h-[44px] whitespace-nowrap"
            >
              Open Agent Workspace
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('discovery')}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors min-h-[44px] whitespace-nowrap"
            >
              Explore {total}-Site Registry
            </button>
            <button
              type="button"
              onClick={() => onNavigate('manifest')}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 text-sm font-medium text-blue-700 hover:underline min-h-[44px] whitespace-nowrap"
            >
              Inspect live manifest
            </button>
          </div>
        </div>

        {/* Grounded Dataset Strip */}
        <div className="mt-10 pt-8 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <p className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">{total}</p>
            <p className="mt-1 text-xs text-slate-600">Published sites indexed from official repo</p>
          </div>
          <div>
            <p className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">{callable}</p>
            <p className="mt-1 text-xs text-slate-600">Descriptions hinting peer-callable bridges</p>
          </div>
          <div>
            <p className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">{localNoKey}</p>
            <p className="mt-1 text-xs text-slate-600">Listing browser-local or no-key modes</p>
          </div>
          <div>
            <p className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">{VERIFIED_PEERS.length}</p>
            <p className="mt-1 text-xs text-slate-600">External peers verified via check_partner.mjs</p>
          </div>
        </div>
      </section>

      {/* Published Multi-Agent Network */}
      <section>
        <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900">Five specialized agents, published as data</h2>
            <p className="mt-1 text-sm text-slate-600">
              Every agent below exists in <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">/nova.network.json</code> with scoped tools and instructions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('explorer')}
            className="text-sm font-medium text-blue-700 hover:underline whitespace-nowrap"
          >
            View network graph
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {AGENTS.map((agent, idx) => (
            <div key={agent.name} className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">
                0{idx + 1}. {agent.role}
              </p>
              <h3 className="mt-1.5 font-mono text-sm font-semibold text-slate-900">{agent.name}</h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">{agent.summary}</p>
            </div>
          ))}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                <ShieldCheck className="w-4 h-4 text-blue-700" />
                Bring your own key (BYOK)
              </div>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Your API key stays inside your browser, goes only to your chosen model router, and is never sent to
                external partner sites or stored in public manifests.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('security')}
              className="mt-4 self-start text-sm font-medium text-blue-700 hover:underline"
            >
              Review security boundaries
            </button>
          </div>
        </div>
      </section>

      {/* Verified External Partners */}
      <section>
        <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900">Verified external agent partners</h2>
            <p className="mt-1 text-sm text-slate-600">
              Both peers passed the official <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">check_partner.mjs</code> validator on 2026-12-21.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('connections')}
            className="text-sm font-medium text-blue-700 hover:underline whitespace-nowrap"
          >
            Inspect verification logs
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {VERIFIED_PEERS.map((peer) => (
            <div key={peer.id} className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">{peer.label}</h3>
                  <p className="mt-0.5 text-xs text-slate-500 font-mono break-all">{peer.origin}</p>
                </div>
                <span className="text-xs font-medium text-emerald-700 whitespace-nowrap">
                  {peer.checkStatus === 'OK' ? 'Verified (0 warnings)' : 'Verified (1 warning)'}
                </span>
              </div>
              <p className="mt-3 text-sm text-slate-600 leading-relaxed">{peer.summary}</p>
              <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>{peer.sharedBridgeReads.length} shared read actions</span>
                <a
                  href={peer.siteUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
                >
                  Visit partner site
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
