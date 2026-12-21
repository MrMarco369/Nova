import { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, KeyRound, RefreshCw } from 'lucide-react';
import type { ConsentRecord, ExecutionEvent, WorkspaceState } from '../lib/types';
import { classifyActionEffect, redactSecrets } from '../lib/validators';

interface RuntimePanelProps {
  workspace: WorkspaceState;
  pendingPrompt: string | null;
  onPendingPromptConsumed: () => void;
  onLogEvent: (event: Omit<ExecutionEvent, 'id' | 'timestamp'>) => void;
  onLogConsent: (record: Omit<ConsentRecord, 'id' | 'timestamp'>) => void;
  onRuntimeStatusChange: (status: {
    state: 'loading' | 'ready' | 'needs_key' | 'error';
    message: string;
    routerUrl?: string;
    modelName?: string;
  }) => void;
  onOpenSettings: () => void;
  visible: boolean;
}

interface ActionConfirmItem {
  action: string;
  origin: string;
  effect: string;
  arguments: Record<string, unknown>;
}

interface ConsentInfo {
  label?: string;
  name?: string;
  host?: string;
  origin?: string;
  url?: string;
  request?: string;
}

interface RuntimeEngine {
  mockLLM?: boolean;
  publisherFundedLLM?: boolean;
  byokKey?: string;
  byokUrl?: string;
  byokModel?: string;
  onActionConfirm?: (items: ActionConfirmItem[]) => Promise<boolean>;
  onConsent?: (info: ConsentInfo) => Promise<string | void>;
}

function readPrecheck(workspace: WorkspaceState, action: string, args: Record<string, unknown>) {
  if (action === 'save_research_brief') {
    const title = typeof args.title === 'string' ? args.title.trim() : '';
    const cited = Array.isArray(args.citedIds) ? args.citedIds : [];
    if (!title || cited.length === 0) {
      return { refusal: 'Saving a brief requires a non-empty title and at least one cited registry ID.' };
    }
    return {
      title: 'Save research brief?',
      sentence: `This will write "${title.slice(0, 80)}" to browser localStorage on this origin.`,
      confirm: 'Approve write',
      decline: 'Decline',
      details: {
        Action: action,
        Effect: 'write (reversible)',
        Destination: 'localStorage (nova_workspace_v1)',
        'Cited entries': String(cited.length),
        'Workspace version': `v${workspace.version}`,
      },
    };
  }
  if (action === 'update_brief_note') {
    const target = workspace.briefs.find((b) => b.id === args.briefId);
    if (!target) {
      return { refusal: `Brief "${String(args.briefId || '')}" was not found.` };
    }
    return {
      title: 'Update brief analyst note?',
      sentence: `This will update the note on "${target.title}" in browser localStorage.`,
      confirm: 'Approve write',
      decline: 'Decline',
      details: {
        Action: action,
        Effect: 'write (reversible)',
        Destination: 'localStorage (nova_workspace_v1)',
        'Brief title': target.title,
        'Workspace version': `v${workspace.version}`,
      },
    };
  }
  if (action === 'pin_registry_entry') {
    const identifier = typeof args.identifier === 'string' ? args.identifier.trim() : '';
    if (!identifier || typeof args.pinned !== 'boolean') {
      return { refusal: 'Pin action requires a non-empty identifier and boolean pinned flag.' };
    }
    return {
      title: args.pinned ? 'Pin registry site?' : 'Unpin registry site?',
      sentence: `This will ${args.pinned ? 'add' : 'remove'} "${identifier}" ${args.pinned ? 'to' : 'from'} your local shortlist.`,
      confirm: 'Approve write',
      decline: 'Decline',
      details: {
        Action: action,
        Effect: 'write (reversible)',
        Destination: 'localStorage (nova_workspace_v1)',
        Target: identifier,
        'Workspace version': `v${workspace.version}`,
      },
    };
  }
  if (action === 'remove_research_brief') {
    const expected = args.expectedVersion;
    if (typeof expected === 'number' && expected !== workspace.version) {
      return { refusal: `Workspace changed (expected v${expected}, current v${workspace.version}). Reload briefs first.` };
    }
    const target = workspace.briefs.find((b) => b.id === args.briefId);
    if (!target) {
      return { refusal: `Brief "${String(args.briefId || '')}" was not found.` };
    }
    return {
      title: 'Delete saved research brief?',
      sentence: `This permanently deletes "${target.title}" from local browser storage. This action cannot be undone.`,
      confirm: 'Delete brief',
      decline: 'Keep brief',
      details: {
        Action: action,
        Effect: 'irreversible',
        Destination: 'localStorage (nova_workspace_v1)',
        'Brief title': target.title,
        Citations: `${target.citations.length} registry entry(ies)`,
        'Workspace version': `v${workspace.version}`,
      },
    };
  }
  if (action === 'clear_saved_briefs') {
    const expected = args.expectedVersion;
    if (typeof expected === 'number' && expected !== workspace.version) {
      return { refusal: `Workspace changed (expected v${expected}, current v${workspace.version}). Reload briefs first.` };
    }
    if (workspace.briefs.length === 0) {
      return { refusal: 'There are no saved research briefs to clear.' };
    }
    return {
      title: 'Clear all saved research briefs?',
      sentence: `This permanently deletes all ${workspace.briefs.length} saved research brief(s). Pinned registry sites will remain.`,
      confirm: 'Clear all briefs',
      decline: 'Keep briefs',
      details: {
        Action: action,
        Effect: 'irreversible',
        Destination: 'localStorage (nova_workspace_v1)',
        'Briefs to delete': String(workspace.briefs.length),
        'Pinned sites kept': String(workspace.pinnedIds.length),
        'Workspace version': `v${workspace.version}`,
      },
    };
  }
  return null;
}

function stableFreezeSnapshot(items: ActionConfirmItem[]): string {
  return JSON.stringify(
    items.map((item) => ({
      action: item.action,
      origin: item.origin,
      effect: item.effect,
      arguments: item.arguments,
    }))
  );
}

function openReviewDialog(content: {
  title: string;
  sentence: string;
  confirm: string;
  decline: string;
  details: Record<string, string>;
  exact: string;
}): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'assistant-review';
    dialog.setAttribute('aria-labelledby', 'nova-review-title');

    const h2 = document.createElement('h2');
    h2.id = 'nova-review-title';
    h2.textContent = content.title;
    h2.className = 'text-lg font-semibold text-slate-900';
    h2.tabIndex = -1;

    const p = document.createElement('p');
    p.textContent = content.sentence;
    p.className = 'mt-2 text-sm text-slate-600';

    const dl = document.createElement('dl');
    for (const [label, value] of Object.entries(content.details)) {
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = value;
      dl.append(dt, dd);
    }

    const details = document.createElement('details');
    details.open = true;
    const summary = document.createElement('summary');
    summary.textContent = 'Exact action proposal & complete arguments';
    summary.className = 'cursor-pointer font-medium';
    const pre = document.createElement('pre');
    pre.textContent = content.exact;
    details.append(summary, pre);

    const actions = document.createElement('div');
    actions.className = 'assistant-review-actions';

    const declineBtn = document.createElement('button');
    declineBtn.type = 'button';
    declineBtn.className = 'assistant-review-decline';
    declineBtn.textContent = content.decline;
    declineBtn.addEventListener('click', () => dialog.close('decline'));

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = 'assistant-review-confirm';
    confirmBtn.textContent = content.confirm;
    confirmBtn.addEventListener('click', () => dialog.close('confirm'));

    actions.append(declineBtn, confirmBtn);
    dialog.append(h2, p, dl, details, actions);
    dialog.addEventListener('close', () => {
      const ok = dialog.returnValue === 'confirm';
      dialog.remove();
      resolve(ok);
    });
    document.body.append(dialog);
    dialog.showModal();
    h2.focus();
  });
}

export function RuntimePanel({
  workspace,
  pendingPrompt,
  onPendingPromptConsumed,
  onLogEvent,
  onLogConsent,
  onRuntimeStatusChange,
  onOpenSettings,
  visible,
}: RuntimePanelProps) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'needs_key' | 'error'>('loading');
  const [statusText, setStatusText] = useState('Connecting the official Open Agentic Web browser runtime…');
  const [bootAttempt, setBootAttempt] = useState(0);
  const bootedRef = useRef(false);
  const workspaceRef = useRef(workspace);
  const logEventRef = useRef(onLogEvent);
  const logConsentRef = useRef(onLogConsent);
  const statusCbRef = useRef(onRuntimeStatusChange);

  useEffect(() => {
    workspaceRef.current = workspace;
  }, [workspace]);

  useEffect(() => {
    logEventRef.current = onLogEvent;
    logConsentRef.current = onLogConsent;
    statusCbRef.current = onRuntimeStatusChange;
  }, [onLogEvent, onLogConsent, onRuntimeStatusChange]);

  useEffect(() => {
    if (bootedRef.current && bootAttempt === 0) return;
    let cancelled = false;
    bootedRef.current = true;

    async function bootOfficialRuntime() {
      setStatus('loading');
      setStatusText('Loading official browser runtime from /runtime/index.js…');
      statusCbRef.current({ state: 'loading', message: 'Booting official browser runtime' });

      try {
        const originBase = new URL('/', window.location.href).href;
        const runtimeUrl = new URL('/runtime/index.js', window.location.href).href;
        const workerUrl = new URL('/runtime/sandbox-worker.js', window.location.href).href;
        const mod = (await import(/* @vite-ignore */ runtimeUrl)) as {
          boot: (
            selector: string,
            options: { originUrl: string; sandboxWorkerUrl: string }
          ) => Promise<{ engine: RuntimeEngine }>;
        };

        if (cancelled) return;
        const container = document.querySelector('#agent-app');
        if (!container) {
          throw new Error('Runtime mount container #agent-app was not found.');
        }

        const booted = await mod.boot('#agent-app', {
          originUrl: originBase,
          sandboxWorkerUrl: workerUrl,
        });
        if (cancelled) return;

        const engine = booted.engine;
        const defaultReview = engine.onActionConfirm;
        const defaultConsent = engine.onConsent;

        engine.onActionConfirm = async (items: ActionConfirmItem[]) => {
          const pageOrigin = window.location.origin;
          if (!Array.isArray(items) || items.length === 0) {
            return false;
          }

          // Fail closed on unexpected origins or bundled irreversible proposals.
          for (const item of items) {
            if (!item || typeof item.action !== 'string' || item.origin !== pageOrigin) {
              logEventRef.current({
                kind: 'security',
                action: String(item?.action || 'unknown'),
                effect: classifyActionEffect(String(item?.action || '')),
                origin: String(item?.origin || 'unknown'),
                outcome: 'refused',
                detail: `Blocked action proposal from unauthorized origin "${String(item?.origin || 'unknown')}".`,
              });
              throw new Error('Blocked action proposal: origin does not match this site.');
            }
          }

          const boundSnapshot = stableFreezeSnapshot(items);

          if (items.length > 1) {
            for (const item of items) {
              if (classifyActionEffect(item.action) === 'irreversible') {
                logEventRef.current({
                  kind: 'security',
                  action: item.action,
                  effect: 'irreversible',
                  origin: item.origin,
                  outcome: 'refused',
                  detail: 'Blocked bundled confirmation containing an irreversible local action.',
                });
                throw new Error('Nothing ran. Irreversible actions require their own confirmation dialog.');
              }
            }
          }

          let confirmed = false;
          if (items.length === 1) {
            const item = items[0];
            const effect = classifyActionEffect(item.action);
            if (effect === 'write' || effect === 'irreversible') {
              const check = readPrecheck(workspaceRef.current, item.action, item.arguments || {});
              if (check && 'refusal' in check) {
                const reason = check.refusal || 'Action refused by precheck.';
                logEventRef.current({
                  kind: 'action',
                  action: item.action,
                  effect,
                  origin: pageOrigin,
                  outcome: 'refused',
                  detail: reason,
                });
                throw new Error(reason);
              }
              const cleanDetails: Record<string, string> = check
                ? Object.fromEntries(
                    Object.entries(check.details).filter((pair): pair is [string, string] => typeof pair[1] === 'string')
                  )
                : {
                    Action: item.action,
                    Effect: effect,
                    Origin: item.origin,
                    Destination: 'localStorage (nova_workspace_v1)',
                  };
              confirmed = await openReviewDialog({
                title: check?.title || `Confirm ${effect} action: ${item.action}`,
                sentence:
                  check?.sentence ||
                  `Review the exact action, destination, and arguments below before allowing "${item.action}" to run.`,
                confirm: check?.confirm || 'Approve action',
                decline: check?.decline || 'Decline',
                details: { Origin: item.origin, ...cleanDetails },
                exact: redactSecrets(
                  JSON.stringify(
                    {
                      action: item.action,
                      effect,
                      origin: item.origin,
                      destination: 'localStorage (nova_workspace_v1)',
                      arguments: item.arguments || {},
                    },
                    null,
                    2
                  )
                ),
              });
            } else if (defaultReview) {
              confirmed = await defaultReview(items);
            }
          } else if (defaultReview) {
            confirmed = await defaultReview(items);
          }

          // Re-verify the approved proposal snapshot matches the original arguments byte-for-byte.
          if (confirmed && stableFreezeSnapshot(items) !== boundSnapshot) {
            logEventRef.current({
              kind: 'security',
              action: items.map((i) => i.action).join(','),
              effect: 'irreversible',
              origin: pageOrigin,
              outcome: 'refused',
              detail: 'Proposal arguments changed during confirmation; execution blocked.',
            });
            throw new Error('Action proposal changed during review; nothing ran.');
          }

          for (const item of items) {
            logEventRef.current({
              kind: 'action',
              action: item.action,
              effect: classifyActionEffect(item.action),
              origin: item.origin,
              outcome: confirmed ? 'allowed' : 'declined',
              detail: confirmed
                ? 'Visitor approved exact proposal snapshot.'
                : 'Visitor declined confirmation dialog; nothing ran.',
            });
          }
          return confirmed;
        };

        engine.onConsent = async (info: ConsentInfo) => {
          const decisionRaw = defaultConsent ? await defaultConsent(info) : 'decline';
          const decision = decisionRaw === 'allow' || decisionRaw === 'always' ? decisionRaw : 'decline';
          const destOrigin = info.origin || (info.host ? `https://${info.host}` : 'unknown');
          const partnerLabel = info.label || info.name || destOrigin;
          onLogConsentRefSafe(logConsentRef.current, {
            partnerLabel,
            destinationOrigin: destOrigin,
            requestPreview: redactSecrets(String(info.request || '').slice(0, 140)),
            decision,
          });
          logEventRef.current({
            kind: 'consent',
            action: 'peer_contact_consent',
            origin: destOrigin,
            outcome: decision === 'allow' ? 'allowed' : decision === 'always' ? 'always' : 'declined',
            detail: `${partnerLabel}: visitor chose "${decision}".`,
          });
          return decisionRaw;
        };

        // Mark custom chat input/send with data-agent-check for official conformance checker compatibility
        const inputEl = document.querySelector('#ns-input');
        if (inputEl && !inputEl.hasAttribute('data-agent-check')) {
          inputEl.setAttribute('data-agent-check', 'input');
        }
        const sendEl = document.querySelector('#ns-send');
        if (sendEl && !sendEl.hasAttribute('data-agent-check')) {
          sendEl.setAttribute('data-agent-check', 'send');
        }

        const firstBot = document.querySelector('#ns-msgs .ns-msg.bot');
        const needsKey =
          !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === 'demo');

        if (!needsKey && firstBot) {
          firstBot.textContent =
            'I am Project Nova Coordinator. Ask me to search or compare the 218-site Open Agentic Web registry, save evidence-backed briefs, or request an independent inspection from Agent Customs or RungLab Trust Peer (with your consent).';
        }

        const routerUrl = engine.byokUrl || 'https://api.otari.ai/api/v1';
        const modelName = engine.byokModel || 'alibaba/qwen3.8-flash';
        if (needsKey) {
          setStatus('needs_key');
          setStatusText('Official runtime booted. Add your own AI provider key in AI model settings below to run agents.');
          statusCbRef.current({
            state: 'needs_key',
            message: 'BYOK key required before inference',
            routerUrl,
            modelName,
          });
        } else {
          setStatus('ready');
          setStatusText('Official runtime connected to Project Nova (nova_coordinator).');
          statusCbRef.current({
            state: 'ready',
            message: 'Connected to nova_coordinator',
            routerUrl,
            modelName,
          });
        }

        logEventRef.current({
          kind: 'runtime',
          action: 'boot_runtime',
          origin: window.location.origin,
          outcome: 'succeeded',
          detail: needsKey
            ? 'Official runtime initialized; waiting for visitor BYOK key.'
            : `Official runtime initialized using ${modelName}.`,
        });
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : 'Unable to boot official browser runtime.';
        setStatus('error');
        setStatusText(`Runtime could not start: ${msg}. All registry browsing and inspection screens remain usable.`);
        statusCbRef.current({ state: 'error', message: msg });
        logEventRef.current({
          kind: 'runtime',
          action: 'boot_runtime',
          origin: window.location.origin,
          outcome: 'error',
          detail: redactSecrets(msg),
        });
      }
    }

    bootOfficialRuntime();
    return () => {
      cancelled = true;
    };
  }, [bootAttempt]);

  useEffect(() => {
    if (!pendingPrompt || !visible) return;
    const input = document.querySelector<HTMLInputElement | HTMLTextAreaElement>('#ns-input');
    if (input) {
      input.value = pendingPrompt;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
    }
    onPendingPromptConsumed();
  }, [pendingPrompt, visible, onPendingPromptConsumed]);

  return (
    <div className={visible ? 'block' : 'hidden'}>
      <div
        role="status"
        className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
          status === 'ready'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
            : status === 'needs_key'
            ? 'border-amber-200 bg-amber-50 text-amber-900'
            : status === 'error'
            ? 'border-red-200 bg-red-50 text-red-900'
            : 'border-slate-200 bg-slate-50 text-slate-700'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {status === 'ready' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
          ) : status === 'needs_key' ? (
            <KeyRound className="w-4 h-4 shrink-0 text-amber-700" />
          ) : status === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0 text-red-700" />
          ) : (
            <RefreshCw className="w-4 h-4 shrink-0 animate-spin text-slate-600" />
          )}
          <span className="leading-snug">{statusText}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {status === 'needs_key' && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
            >
              Open model settings
            </button>
          )}
          {status === 'error' && (
            <button
              type="button"
              onClick={() => {
                bootedRef.current = false;
                setBootAttempt((n) => n + 1);
              }}
              className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-800 hover:bg-red-50 whitespace-nowrap"
            >
              Retry boot
            </button>
          )}
        </div>
      </div>

      {/* Official browser runtime slots */}
      <div id="agent-app" className="min-w-0">
        <div data-ns-slot="header" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 min-w-0">
          <div className="lg:col-span-2 min-w-0" data-ns-slot="chat" />
          <div className="min-w-0" data-ns-slot="agents" />
        </div>
        <div data-ns-slot="settings" />
      </div>
    </div>
  );
}

function onLogConsentRefSafe(
  fn: (record: Omit<ConsentRecord, 'id' | 'timestamp'>) => void,
  record: Omit<ConsentRecord, 'id' | 'timestamp'>
) {
  fn(record);
}
