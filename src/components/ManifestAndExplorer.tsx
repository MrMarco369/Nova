import { useState } from 'react';
import { Check, CheckCircle2, Copy, AlertTriangle, XCircle, RefreshCw } from 'lucide-react';
import type { AgentManifest, NetworkToolNode, ResolvedNetwork } from '../lib/types';
import { validateManifest } from '../lib/validators';

interface ManifestInspectorProps {
  manifest: AgentManifest | null;
  onReload: () => void;
}

export function ManifestInspectorView({ manifest, onReload }: ManifestInspectorProps) {
  const [showRaw, setShowRaw] = useState(true);
  const [copied, setCopied] = useState(false);
  const findings = manifest ? validateManifest(manifest) : [];
  const passCount = findings.filter((f) => f.status === 'PASS').length;
  const warnCount = findings.filter((f) => f.status === 'WARN').length;
  const failCount = findings.filter((f) => f.status === 'FAIL').length;

  const handleCopy = async () => {
    if (!manifest) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(manifest, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="space-y-6 nova-enter">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#0F172A]">Manifest Inspector</h1>
          <p className="mt-1 text-sm text-[#475569]">
            Live check of Project Nova&apos;s published{' '}
            <code className="text-xs bg-[#F1F3F7] px-1.5 py-0.5 rounded font-mono">/agent-manifest.json</code> against
            MVP Profile 0.3 rules.
          </p>
        </div>
        <button
          type="button"
          onClick={onReload}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD2DF] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F7F8FA] min-h-[42px] whitespace-nowrap"
        >
          <RefreshCw className="w-4 h-4" />
          Re-check live file
        </button>
      </div>

      {!manifest ? (
        <div className="nova-card p-10 text-center text-sm text-[#64748B]">Loading /agent-manifest.json…</div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-4">
            <div className="nova-card p-4">
              <p className="text-xs text-[#64748B]">Passed</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#047857] tabular-nums">{passCount}</p>
            </div>
            <div className="nova-card p-4">
              <p className="text-xs text-[#64748B]">Warnings</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#B45309] tabular-nums">{warnCount}</p>
            </div>
            <div className="nova-card p-4">
              <p className="text-xs text-[#64748B]">Errors</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#B91C1C] tabular-nums">{failCount}</p>
            </div>
          </div>

          <div className="nova-card divide-y divide-[#E4E7EE]">
            {findings.map((f) => (
              <div key={f.id} className="px-5 py-3.5 flex items-start gap-3">
                {f.status === 'PASS' ? (
                  <CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0 mt-0.5" />
                ) : f.status === 'WARN' ? (
                  <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#0F172A]">
                    <span className="font-mono text-xs text-[#64748B] mr-2">
                      {f.code} {f.id}
                    </span>
                    <span
                      className={
                        f.status === 'PASS'
                          ? 'text-[#047857]'
                          : f.status === 'WARN'
                          ? 'text-[#B45309]'
                          : 'text-[#B91C1C]'
                      }
                    >
                      {f.status}
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-[#475569]">{f.message}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="nova-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E4E7EE] flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#0F172A]">Published JSON document</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#334155] hover:text-[#0F172A]"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#047857]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy JSON'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowRaw((v) => !v)}
                  className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                >
                  {showRaw ? 'Hide JSON' : 'Show JSON'}
                </button>
              </div>
            </div>
            {showRaw && (
              <pre className="p-4 text-xs font-mono text-[#0F172A] bg-[#F7F8FA] overflow-x-auto max-h-[480px]">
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
  const [selectedName, setSelectedName] = useState<string>('coordinator');

  const selectedAgent = agents.find((a) => a.name === selectedName) || agents[0] || null;

  const specialistPositions: Record<string, { x: number; y: number }> = {
    finder: { x: 165, y: 185 },
    checker: { x: 385, y: 185 },
    reporter: { x: 605, y: 185 },
  };

  return (
    <div className="space-y-6 nova-enter">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#0F172A]">Network Map</h1>
        <p className="mt-1 text-sm text-[#475569]">
          Click any agent below to inspect its real instructions and assigned tools ({agents.length} AI agents,{' '}
          {toolboxes.length} website actions, 2 verified partner sites).
        </p>
      </div>

      {/* SVG Topology */}
      <div className="nova-card p-5 overflow-x-auto">
        <svg
          viewBox="0 0 770 295"
          className="w-full min-w-[600px] h-auto"
          role="img"
          aria-label="Project Nova 4-agent network graph"
        >
          {Object.entries(specialistPositions).map(([name, pos]) => (
            <line
              key={name}
              x1={385}
              y1={76}
              x2={pos.x}
              y2={pos.y - 26}
              stroke="#CBD2DF"
              strokeWidth={1.75}
            />
          ))}
          <line x1={385} y1={211} x2={285} y2={250} stroke="#047857" strokeWidth={1.5} strokeDasharray="4 3" />
          <line x1={385} y1={211} x2={485} y2={250} stroke="#047857" strokeWidth={1.5} strokeDasharray="4 3" />

          <g onClick={() => setSelectedName('coordinator')} className="cursor-pointer">
            <rect
              x={275}
              y={24}
              width={220}
              height={52}
              rx={12}
              fill={selectedName === 'coordinator' ? '#0F766E' : '#F0FDFA'}
              stroke="#0F766E"
              strokeWidth={1.5}
            />
            <text
              x={385}
              y={47}
              textAnchor="middle"
              fill={selectedName === 'coordinator' ? '#FFFFFF' : '#115E59'}
              fontSize={12}
              fontWeight={600}
              fontFamily="JetBrains Mono, monospace"
            >
              coordinator
            </text>
            <text
              x={385}
              y={64}
              textAnchor="middle"
              fill={selectedName === 'coordinator' ? '#CCFBF1' : '#475569'}
              fontSize={10}
            >
              Front coordinator
            </text>
          </g>

          {Object.entries(specialistPositions).map(([name, pos]) => {
            const active = selectedName === name;
            return (
              <g key={name} onClick={() => setSelectedName(name)} className="cursor-pointer">
                <rect
                  x={pos.x - 85}
                  y={pos.y - 26}
                  width={170}
                  height={52}
                  rx={11}
                  fill={active ? '#0F172A' : '#FFFFFF'}
                  stroke={active ? '#0F172A' : '#CBD2DF'}
                  strokeWidth={1.5}
                />
                <text
                  x={pos.x}
                  y={pos.y - 3}
                  textAnchor="middle"
                  fill={active ? '#FFFFFF' : '#0F172A'}
                  fontSize={12}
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

          <g>
            <rect x={190} y={248} width={190} height={36} rx={9} fill="#ECFDF5" stroke="#047857" strokeWidth={1.2} />
            <text x={285} y={270} textAnchor="middle" fill="#065F46" fontSize={10} fontWeight={600}>
              Agent Customs (external peer)
            </text>
          </g>
          <g>
            <rect x={390} y={248} width={190} height={36} rx={9} fill="#ECFDF5" stroke="#047857" strokeWidth={1.2} />
            <text x={485} y={270} textAnchor="middle" fill="#065F46" fontSize={10} fontWeight={600}>
              RungLab Trust Peer (external)
            </text>
          </g>
        </svg>
      </div>

      {selectedAgent && (
        <div className="nova-card p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-mono text-base font-bold text-[#0F172A]">{selectedAgent.name}</h2>
              <p className="mt-1 text-sm text-[#475569]">{selectedAgent.function?.description}</p>
            </div>
            <span className="text-xs text-[#64748B]">
              Model hint: <code className="font-mono">{network?.llm_config?.model_name || 'alibaba/qwen3.8-flash'}</code>{' '}
              · max_steps: <span className="font-mono">{network?.max_steps ?? 12}</span>
            </span>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-[#334155] mb-2">Assigned tools &amp; delegation targets</h3>
            <ul className="flex flex-wrap gap-2">
              {(selectedAgent.tools || []).map((tool) => (
                <li
                  key={tool}
                  className="font-mono text-xs text-[#0F172A] bg-[#F1F3F7] border border-[#E4E7EE] rounded-lg px-2.5 py-1 break-all"
                >
                  {tool}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-[#334155] mb-2">
              Published instructions (public by design — never contains secrets)
            </h3>
            <pre className="rounded-xl border border-[#E4E7EE] bg-[#F7F8FA] p-4 text-xs font-mono text-[#334155] whitespace-pre-wrap overflow-x-auto max-h-[300px]">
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
