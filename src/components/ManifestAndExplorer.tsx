import { useState } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, RefreshCw } from 'lucide-react';
import type { AgentManifest, NetworkToolNode, ResolvedNetwork } from '../lib/types';
import { validateManifest } from '../lib/validators';

interface ManifestInspectorProps {
  manifest: AgentManifest | null;
  onReload: () => void;
}

export function ManifestInspectorView({ manifest, onReload }: ManifestInspectorProps) {
  const [showRaw, setShowRaw] = useState(true);
  const findings = manifest ? validateManifest(manifest) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Manifest Inspector</h1>
          <p className="mt-1 text-sm text-slate-600">
            Live inspection of Project Nova&apos;s published <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">/agent-manifest.json</code> against MVP Profile 0.3 rules.
          </p>
        </div>
        <button
          type="button"
          onClick={onReload}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 min-h-[40px] whitespace-nowrap"
        >
          <RefreshCw className="w-4 h-4" />
          Re-fetch live file
        </button>
      </div>

      {!manifest ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading /agent-manifest.json…
        </div>
      ) : (
        <>
          <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
            {findings.map((f) => (
              <div key={f.id} className="px-5 py-3.5 flex items-start gap-3">
                {f.status === 'PASS' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                ) : f.status === 'WARN' ? (
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">
                    <span className="font-mono text-xs text-slate-500 mr-2">{f.code} {f.id}</span>
                    <span
                      className={
                        f.status === 'PASS'
                          ? 'text-emerald-700'
                          : f.status === 'WARN'
                          ? 'text-amber-700'
                          : 'text-red-700'
                      }
                    >
                      {f.status}
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">{f.message}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">Published JSON document</span>
              <button
                type="button"
                onClick={() => setShowRaw((v) => !v)}
                className="text-xs font-medium text-blue-700 hover:underline"
              >
                {showRaw ? 'Hide JSON' : 'Show JSON'}
              </button>
            </div>
            {showRaw && (
              <pre className="p-4 text-xs font-mono text-slate-800 bg-slate-50 overflow-x-auto max-h-[480px]">
                {JSON.stringify(manifest, null, 2)}
              </pre>
            )}
          </div>
        </>
      )}
    </div>
  );
}

interface NetworkExplorerProps {
  network: ResolvedNetwork | null;
}

export function NetworkExplorerView({ network }: NetworkExplorerProps) {
  const agents: NetworkToolNode[] = (network?.tools || []).filter((t) => !t.toolbox);
  const toolboxes: NetworkToolNode[] = (network?.tools || []).filter((t) => Boolean(t.toolbox));
  const [selectedName, setSelectedName] = useState<string>('nova_coordinator');

  const selectedAgent =
    agents.find((a) => a.name === selectedName) || agents[0] || null;

  const specialistPositions: Record<string, { x: number; y: number }> = {
    research_agent: { x: 115, y: 185 },
    analysis_agent: { x: 295, y: 185 },
    discovery_agent: { x: 475, y: 185 },
    verification_agent: { x: 655, y: 185 },
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Agent Network Explorer</h1>
        <p className="mt-1 text-sm text-slate-600">
          Interactive topology loaded directly from <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">/nova.network.json</code>{' '}
          ({agents.length} LLM agents, {toolboxes.length} website toolbox actions, 2 verified external peers).
        </p>
      </div>

      {/* SVG Topology */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 overflow-x-auto">
        <svg viewBox="0 0 770 295" className="w-full min-w-[600px] h-auto" role="img" aria-label="Project Nova multi-agent network graph">
          {/* Coordinator to Specialists */}
          {Object.entries(specialistPositions).map(([name, pos]) => (
            <line
              key={name}
              x1={385}
              y1={76}
              x2={pos.x}
              y2={pos.y - 26}
              stroke="#94A3B8"
              strokeWidth={1.5}
            />
          ))}
          {/* Discovery to External Peers */}
          <line x1={475} y1={211} x2={380} y2={250} stroke="#0F766E" strokeWidth={1.5} strokeDasharray="4 3" />
          <line x1={475} y1={211} x2={570} y2={250} stroke="#0F766E" strokeWidth={1.5} strokeDasharray="4 3" />

          {/* Front Coordinator Node */}
          <g
            onClick={() => setSelectedName('nova_coordinator')}
            className="cursor-pointer"
          >
            <rect
              x={275}
              y={24}
              width={220}
              height={52}
              rx={10}
              fill={selectedName === 'nova_coordinator' ? '#1D4ED8' : '#EFF6FF'}
              stroke="#1D4ED8"
              strokeWidth={1.5}
            />
            <text
              x={385}
              y={47}
              textAnchor="middle"
              fill={selectedName === 'nova_coordinator' ? '#FFFFFF' : '#1E3A8A'}
              fontSize={12}
              fontWeight={600}
              fontFamily="JetBrains Mono, monospace"
            >
              nova_coordinator
            </text>
            <text
              x={385}
              y={64}
              textAnchor="middle"
              fill={selectedName === 'nova_coordinator' ? '#DBEAFE' : '#475569'}
              fontSize={10}
            >
              front_man · delegates &amp; synthesizes
            </text>
          </g>

          {/* Specialist Nodes */}
          {Object.entries(specialistPositions).map(([name, pos]) => {
            const active = selectedName === name;
            return (
              <g key={name} onClick={() => setSelectedName(name)} className="cursor-pointer">
                <rect
                  x={pos.x - 80}
                  y={pos.y - 26}
                  width={160}
                  height={52}
                  rx={9}
                  fill={active ? '#0F172A' : '#FFFFFF'}
                  stroke={active ? '#0F172A' : '#CBD5E1'}
                  strokeWidth={1.5}
                />
                <text
                  x={pos.x}
                  y={pos.y - 3}
                  textAnchor="middle"
                  fill={active ? '#FFFFFF' : '#0F172A'}
                  fontSize={11}
                  fontWeight={600}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {name}
                </text>
                <text
                  x={pos.x}
                  y={pos.y + 14}
                  textAnchor="middle"
                  fill={active ? '#CBD5E1' : '#64748B'}
                  fontSize={10}
                >
                  {agents.find((a) => a.name === name)?.tools?.length || 0} tools assigned
                </text>
              </g>
            );
          })}

          {/* Verified External Peers */}
          <g>
            <rect x={285} y={248} width={190} height={36} rx={7} fill="#F0FDFA" stroke="#0F766E" strokeWidth={1.2} />
            <text x={380} y={270} textAnchor="middle" fill="#115E59" fontSize={10} fontWeight={600}>
              Agent Customs (external peer)
            </text>
          </g>
          <g>
            <rect x={485} y={248} width={190} height={36} rx={7} fill="#F0FDFA" stroke="#0F766E" strokeWidth={1.2} />
            <text x={580} y={270} textAnchor="middle" fill="#115E59" fontSize={10} fontWeight={600}>
              RungLab Trust Peer (external)
            </text>
          </g>
        </svg>
      </div>

      {/* Selected Agent Inspector */}
      {selectedAgent && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-mono text-base font-bold text-slate-900">{selectedAgent.name}</h2>
              <p className="mt-1 text-sm text-slate-600">{selectedAgent.function?.description}</p>
            </div>
            <span className="text-xs text-slate-500">
              Model hint: <code className="font-mono">{network?.llm_config?.model_name || 'alibaba/qwen3.8-flash'}</code> · max_steps:{' '}
              <span className="font-mono">{network?.max_steps ?? 12}</span>
            </span>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-slate-700 mb-2">Assigned tools &amp; delegation targets</h3>
            <ul className="flex flex-wrap gap-2">
              {(selectedAgent.tools || []).map((tool) => (
                <li
                  key={tool}
                  className="font-mono text-xs text-slate-800 bg-slate-100 rounded px-2 py-1 break-all"
                >
                  {tool}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-slate-700 mb-2">Published instructions (expanded, public by spec §2.2)</h3>
            <pre className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs font-mono text-slate-700 whitespace-pre-wrap overflow-x-auto max-h-[300px]">
              {Object.entries(network?.commondefs?.replacement_strings || {}).reduce(
                (text, [key, value]) => text.split(`{${key}}`).join(value),
                selectedAgent.instructions || ''
              )}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
