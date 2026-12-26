import { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, KeyRound, RefreshCw } from 'lucide-react';
import type { ConsentRecord, ExecutionEvent, WorkspaceState } from '../lib/types';
import { redactSecrets } from '../lib/validators';
import {
  buildConsentLogRecord,
  buildFullConsentPayload,
  createActionConfirmHandler,
  type ActionConfirmItem,
  type ConsentInfo,
  type ReviewDialogContent,
} from '../lib/actionConfirmGate';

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
  reloadNonce?: number;
}

interface RuntimeEngine {
  mockLLM?: boolean;
  publisherFundedLLM?: boolean;
  byokKey?: string;
  routerOverride?: string;
  modelOverride?: string;
  top?: { llm?: { baseUrl?: string } };
  onActionConfirm?: (items: ActionConfirmItem[]) => Promise<boolean>;
  onConsent?: (info: ConsentInfo) => Promise<string | void>;
}

function openReviewDialog(content: ReviewDialogContent): Promise<boolean> {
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
    pre.className = 'max-h-60 overflow-auto';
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

function openFullConsentDialog(payload: ReturnType<typeof buildFullConsentPayload>): Promise<'allow' | 'decline'> {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'assistant-review';
    dialog.setAttribute('aria-labelledby', 'nova-consent-title');

    const h2 = document.createElement('h2');
    h2.id = 'nova-consent-title';
    h2.textContent = `Allow external contact with ${payload.partnerLabel}?`;
    h2.className = 'text-lg font-semibold text-slate-900';
    h2.tabIndex = -1;

    const p = document.createElement('p');
    p.textContent =
      'Review the exact destination origin and the complete outgoing request below. Nothing is truncated. Your API key and private workspace state are never sent to external partners.';
    p.className = 'mt-2 text-sm text-slate-600';

    const dl = document.createElement('dl');
    const fields: Record<string, string> = {
      Partner: payload.partnerLabel,
      'Destination origin': payload.destinationOrigin,
      'Request length': `${payload.requestCharCount} character(s)`,
    };
    for (const [label, value] of Object.entries(fields)) {
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = value;
      dl.append(dt, dd);
    }

    const details = document.createElement('details');
    details.open = true;
    const summary = document.createElement('summary');
    summary.textContent = 'Complete outgoing request (full text)';
    summary.className = 'cursor-pointer font-medium';
    const pre = document.createElement('pre');
    pre.textContent = payload.fullRequest || '(empty request)';
    pre.className = 'max-h-60 overflow-auto whitespace-pre-wrap break-words';
    details.append(summary, pre);

    const actions = document.createElement('div');
    actions.className = 'assistant-review-actions';

    const declineBtn = document.createElement('button');
    declineBtn.type = 'button';
    declineBtn.className = 'assistant-review-decline';
    declineBtn.textContent = 'Decline';
    declineBtn.addEventListener('click', () => dialog.close('decline'));

    const allowBtn = document.createElement('button');
    allowBtn.type = 'button';
    allowBtn.className = 'assistant-review-confirm';
    allowBtn.textContent = 'Allow once';
    allowBtn.addEventListener('click', () => dialog.close('allow'));

    actions.append(declineBtn, allowBtn);
    dialog.append(h2, p, dl, details, actions);
    dialog.addEventListener('close', () => {
      const decision = dialog.returnValue === 'allow' ? 'allow' : 'decline';
      dialog.remove();
      resolve(decision);
    });
    document.body.append(dialog);
    dialog.showModal();
    h2.focus();
  });
}

interface SaveReportProposal {
  action: string;
  destination: string;
  title: string;
  summary: string;
  limitations: string;
  nextStep?: string;
  note?: string;
  citations: Array<{ id: string; name: string; url: string }>;
  sourceCommit: string;
  sourceDate: string;
}

declare global {
  interface Window {
    __novaConfirmSave?: (proposal: SaveReportProposal) => Promise<boolean>;
  }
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
  reloadNonce = 0,
}: RuntimePanelProps) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'needs_key' | 'error'>('loading');
  const [statusText, setStatusText] = useState('Connecting the official Open Agentic Web browser runtime…');
  const [bootAttempt, setBootAttempt] = useState(0);
  const bootedRef = useRef(false);
  const lastReloadRef = useRef(reloadNonce);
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

  // Install mandatory full-content save approval handler used directly by public/site-actions.js save_report.
  // With runner.js kept 100% unmodified, save_report enforces its own single confirmation dialog.
  useEffect(() => {
    window.__novaConfirmSave = async (proposal: SaveReportProposal): Promise<boolean> => {
      if (
        !proposal ||
        typeof proposal !== 'object' ||
        typeof proposal.title !== 'string' ||
        typeof proposal.summary !== 'string' ||
        !Array.isArray(proposal.citations)
      ) {
        return false;
      }
      const details: Record<string, string> = {
        Action: String(proposal.action || 'save_report'),
        Destination: String(proposal.destination || 'localStorage (nova_workspace_v1)'),
        Title: proposal.title,
        'Source date': String(proposal.sourceDate || ''),
        'Source commit': String(proposal.sourceCommit || '').slice(0, 7),
        Sources: `${proposal.citations.length} cited site(s)`,
      };
      const approved = await openReviewDialog({
        title: 'Approve saving this report?',
        sentence:
          'Review the full report content below. Nothing is saved to your browser until you click Approve and save.',
        confirm: 'Approve and save',
        decline: "Don't save",
        details,
        exact: redactSecrets(JSON.stringify(proposal, null, 2)),
      });
      logEventRef.current({
        kind: 'action',
        action: 'save_report',
        effect: 'write',
        origin: window.location.origin,
        outcome: approved ? 'allowed' : 'declined',
        detail: approved
          ? `Visitor approved saving "${proposal.title}" after reviewing full content.`
          : `Visitor declined saving "${proposal.title}"; nothing was written.`,
      });
      return approved;
    };
    return () => {
      delete window.__novaConfirmSave;
    };
  }, []);

  useEffect(() => {
    if (reloadNonce !== lastReloadRef.current) {
      lastReloadRef.current = reloadNonce;
      bootedRef.current = false;
      setBootAttempt((n) => n + 1);
    }
  }, [reloadNonce]);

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
        // Reset runtime slots cleanly before re-booting after AI settings change.
        container.querySelectorAll('[data-ns-slot]').forEach((slot) => slot.replaceChildren());
        container.querySelectorAll('.ns-action-status').forEach((el) => el.remove());

        const booted = await mod.boot('#agent-app', {
          originUrl: originBase,
          sandboxWorkerUrl: workerUrl,
        });
        if (cancelled) return;

        const engine = booted.engine;
        const defaultReview = engine.onActionConfirm;

        engine.onActionConfirm = createActionConfirmHandler({
          getPageOrigin: () => window.location.origin,
          getWorkspace: () => workspaceRef.current,
          openReviewDialog,
          defaultReview,
          logEvent: (evt) => logEventRef.current(evt),
        });

        // Show app-level full-text consent dialog before any external peer call (no 140-char truncation).
        engine.onConsent = async (info: ConsentInfo) => {
          const payload = buildFullConsentPayload(info || {});
          const decision = await openFullConsentDialog(payload);
          onLogConsentRefSafe(logConsentRef.current, buildConsentLogRecord(payload, decision));
          logEventRef.current({
            kind: 'consent',
            action: 'peer_contact_consent',
            origin: payload.destinationOrigin,
            outcome: decision === 'allow' ? 'allowed' : 'declined',
            detail: `${payload.partnerLabel}: visitor chose "${decision}" after viewing full ${payload.requestCharCount}-char request.`,
          });
          return decision;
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
        const isLoopbackRouter = (() => {
          try {
            const h = new URL(engine.routerOverride || engine.top?.llm?.baseUrl || '').hostname;
            return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(h.toLowerCase());
          } catch {
            return false;
          }
        })();
        const needsKey =
          !engine.mockLLM &&
          !engine.publisherFundedLLM &&
          !isLoopbackRouter &&
          (!engine.byokKey || engine.byokKey === 'demo');

        if (!needsKey && firstBot) {
          firstBot.textContent =
            'I am Project Nova Coordinator for small business owners and freelancers. Tell me the job you need done: I will find up to 3 matching agent-ready sites, compare them, ask your permission showing the full request before checking partner sites, and write a short report with proof.';
        }

        const routerUrl = engine.routerOverride || engine.top?.llm?.baseUrl || 'https://api.otari.ai/api/v1';
        const modelName = engine.modelOverride || 'alibaba/qwen3.8-flash';
        if (needsKey) {
          setStatus('needs_key');
          setStatusText('Official runtime booted. Add any OpenAI-compatible endpoint & key in AI Model Settings to run agents.');
          statusCbRef.current({
            state: 'needs_key',
            message: 'BYOK key required before inference',
            routerUrl,
            modelName,
          });
        } else {
          setStatus('ready');
          setStatusText(`Official runtime connected to Project Nova (coordinator) via ${routerUrl}.`);
          statusCbRef.current({
            state: 'ready',
            message: `Connected (${modelName})`,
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
        className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-sm ${
          status === 'ready'
            ? 'border-emerald-200 bg-[#ECFDF5] text-emerald-950'
            : status === 'needs_key'
            ? 'border-amber-200 bg-[#FFFBEB] text-amber-950'
            : status === 'error'
            ? 'border-red-200 bg-[#FEF2F2] text-red-950'
            : 'border-[#E4E7EE] bg-white text-[#334155]'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {status === 'ready' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#047857]" />
          ) : status === 'needs_key' ? (
            <KeyRound className="w-4 h-4 shrink-0 text-[#B45309]" />
          ) : status === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0 text-[#B91C1C]" />
          ) : (
            <RefreshCw className="w-4 h-4 shrink-0 animate-spin text-[#475569]" />
          )}
          <span className="leading-snug">{statusText}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {status === 'needs_key' && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="rounded-xl bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E293B] transition-colors whitespace-nowrap min-h-[36px]"
            >
              Add AI key
            </button>
          )}
          {status === 'error' && (
            <button
              type="button"
              onClick={() => {
                bootedRef.current = false;
                setBootAttempt((n) => n + 1);
              }}
              className="rounded-xl border border-red-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#B91C1C] hover:bg-red-50 whitespace-nowrap min-h-[36px]"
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
