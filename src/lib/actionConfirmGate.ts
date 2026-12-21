import type { ActionEffect, ConsentRecord, ExecutionEvent, WorkspaceState } from './types';
import { classifyActionEffect, redactSecrets } from './validators';

export interface ActionConfirmItem {
  action: string;
  origin: string;
  effect?: string;
  arguments?: Record<string, unknown>;
}

export interface ReviewDialogContent {
  title: string;
  sentence: string;
  confirm: string;
  decline: string;
  details: Record<string, string>;
  exact: string;
}

export interface ConsentInfo {
  label?: string;
  name?: string;
  host?: string;
  origin?: string;
  url?: string;
  request?: string;
}

export function buildPrecheck(
  workspace: WorkspaceState,
  action: string,
  args: Record<string, unknown>
):
  | { refusal: string }
  | {
      title: string;
      sentence: string;
      confirm: string;
      decline: string;
      details: Record<string, string>;
    }
  | null {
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

export function stableFreezeSnapshot(items: ActionConfirmItem[]): string {
  return JSON.stringify(
    items.map((item) => ({
      action: item.action,
      origin: item.origin,
      effect: item.effect ?? '',
      arguments: item.arguments ?? {},
    }))
  );
}

/**
 * Classifies an action proposal conservatively: unknown actions or declared
 * write/irreversible effects never downgrade to read.
 */
function resolveStrictEffect(item: ActionConfirmItem): ActionEffect {
  const byName = classifyActionEffect(item.action);
  if (item.effect === 'irreversible' || byName === 'irreversible') return 'irreversible';
  if (item.effect === 'write' || byName === 'write') return 'write';
  return 'read';
}

export interface ActionConfirmGateDeps {
  getPageOrigin: () => string;
  getWorkspace: () => WorkspaceState;
  openReviewDialog: (content: ReviewDialogContent) => Promise<boolean>;
  defaultReview?: (items: ActionConfirmItem[]) => Promise<boolean>;
  logEvent: (event: Omit<ExecutionEvent, 'id' | 'timestamp'>) => void;
}

/**
 * Builds the runtime onActionConfirm handler.
 * Enforces strict fail-closed batching: any multi-action batch containing a write
 * or irreversible action is rejected outright and never delegated to defaultReview.
 */
export function createActionConfirmHandler(deps: ActionConfirmGateDeps) {
  return async (items: ActionConfirmItem[]): Promise<boolean> => {
    const pageOrigin = deps.getPageOrigin();
    if (!Array.isArray(items) || items.length === 0) {
      return false;
    }

    // 1. Validate every item's shape and exact origin before any dialog opens.
    for (const item of items) {
      if (!item || typeof item.action !== 'string' || !item.action.trim() || item.origin !== pageOrigin) {
        deps.logEvent({
          kind: 'security',
          action: String(item?.action || 'unknown'),
          effect: resolveStrictEffect({ action: String(item?.action || ''), origin: String(item?.origin || ''), effect: item?.effect }),
          origin: String(item?.origin || 'unknown'),
          outcome: 'refused',
          detail: `Blocked action proposal from unauthorized origin "${String(item?.origin || 'unknown')}".`,
        });
        throw new Error('Blocked action proposal: origin does not match this site.');
      }
    }

    const boundSnapshot = stableFreezeSnapshot(items);

    // 2. Fail closed on multi-action batches containing any write or irreversible action.
    if (items.length > 1) {
      const mutating = items.filter((item) => {
        const eff = resolveStrictEffect(item);
        return eff === 'write' || eff === 'irreversible';
      });
      if (mutating.length > 0) {
        for (const item of mutating) {
          deps.logEvent({
            kind: 'security',
            action: item.action,
            effect: resolveStrictEffect(item),
            origin: item.origin,
            outcome: 'refused',
            detail: 'Blocked batched proposal containing a write or irreversible action. Invoke separately for explicit confirmation.',
          });
        }
        throw new Error(
          'Nothing ran. Write and irreversible actions cannot be bundled in a batch; invoke each one separately for explicit confirmation.'
        );
      }

      // Only strictly read-only multi-action batches may pass to defaultReview (or return true if none).
      const allowedReadBatch = deps.defaultReview ? await deps.defaultReview(items) : true;
      if (allowedReadBatch && stableFreezeSnapshot(items) !== boundSnapshot) {
        deps.logEvent({
          kind: 'security',
          action: items.map((i) => i.action).join(','),
          effect: 'irreversible',
          origin: pageOrigin,
          outcome: 'refused',
          detail: 'Read batch arguments changed during confirmation; execution blocked.',
        });
        throw new Error('Action proposal changed during review; nothing ran.');
      }
      for (const item of items) {
        deps.logEvent({
          kind: 'action',
          action: item.action,
          effect: 'read',
          origin: item.origin,
          outcome: allowedReadBatch ? 'allowed' : 'declined',
          detail: allowedReadBatch
            ? 'Allowed read-only multi-action batch.'
            : 'Visitor declined read-only batch; nothing ran.',
        });
      }
      return allowedReadBatch;
    }

    // 3. Single-action path.
    const item = items[0];
    const effect = resolveStrictEffect(item);
    let confirmed = false;

    if (effect === 'write' || effect === 'irreversible') {
      const check = buildPrecheck(deps.getWorkspace(), item.action, item.arguments || {});
      if (check && 'refusal' in check) {
        deps.logEvent({
          kind: 'action',
          action: item.action,
          effect,
          origin: pageOrigin,
          outcome: 'refused',
          detail: check.refusal,
        });
        throw new Error(check.refusal);
      }

      const details: Record<string, string> = check
        ? { Origin: item.origin, ...check.details }
        : {
            Origin: item.origin,
            Action: item.action,
            Effect: effect,
            Destination: 'localStorage (nova_workspace_v1)',
          };

      confirmed = await deps.openReviewDialog({
        title: check?.title || `Confirm ${effect} action: ${item.action}`,
        sentence:
          check?.sentence ||
          `Review the exact action, destination, and arguments below before allowing "${item.action}" to run.`,
        confirm: check?.confirm || 'Approve action',
        decline: check?.decline || 'Decline',
        details,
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
    } else {
      confirmed = deps.defaultReview ? await deps.defaultReview(items) : true;
    }

    // 4. Re-verify exact payload snapshot before allowing execution.
    if (confirmed && stableFreezeSnapshot(items) !== boundSnapshot) {
      deps.logEvent({
        kind: 'security',
        action: item.action,
        effect: 'irreversible',
        origin: pageOrigin,
        outcome: 'refused',
        detail: 'Proposal arguments changed during confirmation; execution blocked.',
      });
      throw new Error('Action proposal changed during review; nothing ran.');
    }

    deps.logEvent({
      kind: 'action',
      action: item.action,
      effect,
      origin: item.origin,
      outcome: confirmed ? 'allowed' : 'declined',
      detail: confirmed
        ? 'Visitor approved exact proposal snapshot.'
        : 'Visitor declined confirmation dialog; nothing ran.',
    });
    return confirmed;
  };
}

/**
 * Prepares the full, untruncated outgoing peer request for visitor review.
 * Unlike the upstream runtime's 140-char preview, nothing is trimmed before approval.
 */
export function buildFullConsentPayload(info: ConsentInfo): {
  partnerLabel: string;
  destinationOrigin: string;
  fullRequest: string;
  requestCharCount: number;
} {
  const destinationOrigin =
    info.origin ||
    (info.url ? safeOrigin(info.url) : info.host ? `https://${info.host}` : 'unknown');
  const partnerLabel = info.label || info.name || destinationOrigin;
  const fullRequest = redactSecrets(String(info.request ?? ''));
  return {
    partnerLabel,
    destinationOrigin,
    fullRequest,
    requestCharCount: fullRequest.length,
  };
}

function safeOrigin(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return 'unknown';
  }
}

export function buildConsentLogRecord(
  payload: ReturnType<typeof buildFullConsentPayload>,
  decision: ConsentRecord['decision']
): Omit<ConsentRecord, 'id' | 'timestamp'> {
  return {
    partnerLabel: payload.partnerLabel,
    destinationOrigin: payload.destinationOrigin,
    requestPreview:
      payload.fullRequest.length > 200
        ? `${payload.fullRequest.slice(0, 200)}… (${payload.requestCharCount} chars total)`
        : payload.fullRequest,
    decision,
  };
}
