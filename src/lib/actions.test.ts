import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

interface RegisteredAction {
  name: string;
  effect: string;
  availability: string;
  callerOrigins?: string[];
  inputSchema: Record<string, unknown>;
  execute: (args?: Record<string, unknown>, ctx?: Record<string, unknown>) => Promise<Record<string, unknown>>;
}

function makeMemoryStorage(mode: 'ok' | 'throw' | 'drop' | 'stale' = 'ok') {
  const store = new Map<string, string>();
  return {
    getItem(key: string) {
      if (mode === 'drop') return null;
      if (mode === 'stale') return JSON.stringify({ version: 0, pinnedIds: [], briefs: [], updatedAt: null });
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      if (mode === 'throw') {
        throw new Error('QuotaExceededError: storage full');
      }
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
    _dump() {
      return store;
    },
  };
}

function readSavedBriefs(storage: ReturnType<typeof makeMemoryStorage>) {
  const raw = storage.getItem('nova_workspace_v1');
  if (!raw) return { version: 1, briefs: [] as Array<Record<string, unknown>> };
  return JSON.parse(raw) as { version: number; briefs: Array<Record<string, unknown>> };
}

async function loadSiteActions() {
  const regPath = path.resolve(process.cwd(), 'public/data/agentic_registry.json');
  const regData = JSON.parse(fs.readFileSync(regPath, 'utf8'));
  (globalThis as Record<string, unknown>).fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => regData,
    text: async () => JSON.stringify(regData),
  });
  const mod = await import('../../public/site-actions.js');
  mod.clearSaveDedupeCacheForTests();
  const actions = new Map<string, RegisteredAction>();
  mod.registerActions({
    register(def: RegisteredAction) {
      actions.set(def.name, def);
    },
  });
  return { mod, actions };
}

test('PROOF 1: Approve saves exactly once (duplicate retry cannot double-save)', async () => {
  const storage = makeMemoryStorage('ok');
  const dispatched: string[] = [];
  (globalThis as Record<string, unknown>).localStorage = storage;
  (globalThis as Record<string, unknown>).window = {
    location: { origin: 'https://nova.example' },
    dispatchEvent: (e: { type: string }) => dispatched.push(e.type),
  };

  const { actions } = await loadSiteActions();
  assert.deepEqual([...actions.keys()], ['search_registry', 'compare_sites', 'save_report', 'delete_report']);

  let promptCount = 0;
  let capturedProposal: Record<string, unknown> | null = null;
  const confirmApprove = async (proposal: Record<string, unknown>) => {
    promptCount += 1;
    capturedProposal = proposal;
    return true;
  };

  const args = {
    title: 'Trust Peers Comparison',
    summary: 'Verified summary grounded in the official 2026-12-21 registry snapshot.',
    citedIds: ['Agent Customs', 'RungLab Trust Peer'],
    nextStep: 'Ask permission before contacting either site.',
    requestKey: 'req-approve-once-001',
  };

  const first = await actions.get('save_report')!.execute(args, {
    origin: 'https://nova.example',
    confirmSaveReport: confirmApprove,
  });
  assert.equal(first.ok, true);
  assert.equal(first.saved, true);
  assert.equal(first.outcome, 'succeeded');
  assert.equal(promptCount, 1);
  assert.ok(capturedProposal);
  assert.equal((capturedProposal as { title: string }).title, args.title);
  assert.equal((capturedProposal as { summary: string }).summary, args.summary);
  assert.equal(readSavedBriefs(storage).briefs.length, 1);
  assert.equal(dispatched.includes('nova:workspace-updated'), true);

  // Duplicate retry of the exact same approved proposal MUST NOT save a second time.
  const second = await actions.get('save_report')!.execute(args, {
    origin: 'https://nova.example',
    confirmSaveReport: confirmApprove,
  });
  assert.equal(second.ok, true);
  assert.equal(second.saved, false);
  assert.equal(second.duplicatePrevented, true);
  assert.equal(promptCount, 1);
  assert.equal(readSavedBriefs(storage).briefs.length, 1);
});

test('PROOF 2: Deny saves nothing', async () => {
  const storage = makeMemoryStorage('ok');
  const dispatched: string[] = [];
  (globalThis as Record<string, unknown>).localStorage = storage;
  (globalThis as Record<string, unknown>).window = {
    location: { origin: 'https://nova.example' },
    dispatchEvent: (e: { type: string }) => dispatched.push(e.type),
  };

  const { actions } = await loadSiteActions();
  let promptCount = 0;

  const res = await actions.get('save_report')!.execute(
    {
      title: 'Should Not Save',
      summary: 'Visitor denies this proposal.',
      citedIds: ['Agent Customs'],
      requestKey: 'req-deny-001',
    },
    {
      origin: 'https://nova.example',
      confirmSaveReport: async () => {
        promptCount += 1;
        return false;
      },
    }
  );

  assert.equal(res.ok, false);
  assert.equal(res.saved, false);
  assert.equal(res.outcome, 'cancelled');
  assert.equal(promptCount, 1);
  assert.equal(storage.getItem('nova_workspace_v1'), null);
  assert.equal(readSavedBriefs(storage).briefs.length, 0);
  assert.equal(dispatched.length, 0);
});

test('PROOF 3: Save requested by agent or bridge cannot skip confirmation and shows FULL content', async () => {
  const storage = makeMemoryStorage('ok');
  (globalThis as Record<string, unknown>).localStorage = storage;
  (globalThis as Record<string, unknown>).window = {
    location: { origin: 'https://nova.example' },
    dispatchEvent: () => {},
  };
  delete (globalThis as Record<string, unknown>).document;

  const { actions } = await loadSiteActions();

  // 3a. Agent / headless call with NO confirmation handler MUST fail closed.
  const noConfirmer = await actions.get('save_report')!.execute({
    title: 'Bypass Attempt No Dialog',
    summary: 'Must be refused without a confirmation handler.',
    citedIds: ['Agent Customs'],
  });
  assert.equal(noConfirmer.ok, false);
  assert.equal(noConfirmer.saved, false);
  assert.equal(noConfirmer.outcome, 'refused');
  assert.equal(storage.getItem('nova_workspace_v1'), null);

  // 3b. Bridge call flag MUST be refused even when a confirmer is supplied.
  let bridgeConfirmCalled = 0;
  const fromBridge = await actions.get('save_report')!.execute(
    {
      title: 'Bypass Attempt Bridge',
      summary: 'Must be refused from bridge.',
      citedIds: ['Agent Customs'],
    },
    {
      origin: 'https://nova.example',
      fromBridge: true,
      confirmSaveReport: async () => {
        bridgeConfirmCalled += 1;
        return true;
      },
    }
  );
  assert.equal(fromBridge.ok, false);
  assert.equal(fromBridge.saved, false);
  assert.equal(fromBridge.outcome, 'refused');
  assert.equal(bridgeConfirmCalled, 0);

  // 3c. Cross-origin call MUST be refused before confirmation runs.
  let crossOriginConfirmCalled = 0;
  const crossOrigin = await actions.get('save_report')!.execute(
    {
      title: 'Bypass Attempt Cross Origin',
      summary: 'Must be refused from other origin.',
      citedIds: ['Agent Customs'],
    },
    {
      origin: 'https://evil.example',
      confirmSaveReport: async () => {
        crossOriginConfirmCalled += 1;
        return true;
      },
    }
  );
  assert.equal(crossOrigin.ok, false);
  assert.equal(crossOrigin.saved, false);
  assert.equal(crossOrigin.outcome, 'refused');
  assert.equal(crossOriginConfirmCalled, 0);

  // 3d. Throwing confirmer or non-boolean truthy value MUST fail closed.
  const thrown = await actions.get('save_report')!.execute(
    { title: 'Throw Test', summary: 'Confirmer throws.', citedIds: ['Agent Customs'] },
    {
      origin: 'https://nova.example',
      confirmSaveReport: async () => {
        throw new Error('Dialog crashed');
      },
    }
  );
  assert.equal(thrown.ok, false);
  assert.equal(thrown.saved, false);
  assert.equal(thrown.outcome, 'cancelled');

  const truthyNonBool = await actions.get('save_report')!.execute(
    { title: 'Truthy Test', summary: 'Must require strict true.', citedIds: ['Agent Customs'] },
    {
      origin: 'https://nova.example',
      confirmSaveReport: async () => 'yes' as unknown as boolean,
    }
  );
  assert.equal(truthyNonBool.ok, false);
  assert.equal(truthyNonBool.saved, false);
  assert.equal(storage.getItem('nova_workspace_v1'), null);

  // 3e. Confirmer receives FULL untruncated summary (>500 chars) including tail marker.
  const longSummary = `Full report proof text. ${'Verified registry note. '.repeat(25)}END_OF_REPORT_MARKER`;
  assert.equal(longSummary.length > 500, true);
  let shownSummary = '';
  const approvedFull = await actions.get('save_report')!.execute(
    {
      title: 'Full Content Check',
      summary: longSummary,
      citedIds: ['Agent Customs'],
      requestKey: 'req-full-content-001',
    },
    {
      origin: 'https://nova.example',
      confirmSaveReport: async (proposal: Record<string, unknown>) => {
        shownSummary = String(proposal.summary ?? '');
        return true;
      },
    }
  );
  assert.equal(approvedFull.ok, true);
  assert.equal(shownSummary, longSummary);
  assert.equal(shownSummary.includes('END_OF_REPORT_MARKER'), true);

  // 3f. Cross-origin bridge registers ONLY read-only search_registry and compare_sites (never save_report / delete_report).
  const bridge = await import('../../public/bridge/bridge-actions.js');
  const bridgeActions = new Map<string, RegisteredAction>();
  bridge.registerActions({ register: (d: RegisteredAction) => bridgeActions.set(d.name, d) });
  assert.deepEqual([...bridgeActions.keys()], ['search_registry', 'compare_sites']);
  assert.equal(bridgeActions.has('save_report'), false);
  assert.equal(bridgeActions.has('delete_report'), false);
  for (const act of bridgeActions.values()) {
    assert.equal(act.effect, 'read');
    assert.equal(act.availability, 'bridge');
  }
});

test('PROOF 4: Delete asks ONCE (not twice), and save asks ONCE via internal handler', async () => {
  const { createActionConfirmHandler } = await import('./actionConfirmGate');
  const storage = makeMemoryStorage('ok');
  const origin = 'https://nova.example';
  (globalThis as Record<string, unknown>).localStorage = storage;
  (globalThis as Record<string, unknown>).window = {
    location: { origin },
    dispatchEvent: () => {},
  };

  const { actions } = await loadSiteActions();

  // Save once with internal confirmation handler (counts = 1).
  let saveDialogCount = 0;
  const saved = await actions.get('save_report')!.execute(
    {
      title: 'Report To Delete',
      summary: 'Created to test single delete confirmation.',
      citedIds: ['Agent Customs'],
      requestKey: 'req-delete-check-001',
    },
    {
      origin,
      confirmSaveReport: async () => {
        saveDialogCount += 1;
        return true;
      },
    }
  );
  assert.equal(saved.ok, true);
  assert.equal(saveDialogCount, 1);
  const reportId = (saved.report as { id: string }).id;
  const workspaceSnapshot = JSON.parse(storage.getItem('nova_workspace_v1')!);

  // 4a. Decline delete -> dialog called ONCE, report remains saved.
  let declineDialogCount = 0;
  const declineGate = createActionConfirmHandler({
    getPageOrigin: () => origin,
    getWorkspace: () => workspaceSnapshot,
    openReviewDialog: async () => {
      declineDialogCount += 1;
      return false;
    },
    defaultReview: async () => {
      throw new Error('defaultReview must not run for delete_report');
    },
    logEvent: () => {},
  });
  const declined = await declineGate([
    {
      action: 'delete_report',
      origin,
      effect: 'irreversible',
      arguments: { reportId, expectedVersion: workspaceSnapshot.version },
    },
  ]);
  assert.equal(declined, false);
  assert.equal(declineDialogCount, 1);
  assert.equal(readSavedBriefs(storage).briefs.length, 1);

  // 4b. Approve delete -> gate dialog called ONCE, then delete_report.execute runs with NO second dialog.
  let approveDialogCount = 0;
  const approveGate = createActionConfirmHandler({
    getPageOrigin: () => origin,
    getWorkspace: () => workspaceSnapshot,
    openReviewDialog: async (content) => {
      approveDialogCount += 1;
      assert.equal(content.exact.includes('delete_report'), true);
      assert.equal(content.exact.includes(reportId), true);
      return true;
    },
    defaultReview: async () => {
      throw new Error('defaultReview must not run for delete_report');
    },
    logEvent: () => {},
  });

  // Also set window.__novaConfirmSave to assert delete_report NEVER triggers the save dialog.
  (globalThis as Record<string, unknown>).window = {
    location: { origin },
    dispatchEvent: () => {},
    __novaConfirmSave: async () => {
      throw new Error('delete_report must never call save dialog');
    },
  };

  const approved = await approveGate([
    {
      action: 'delete_report',
      origin,
      effect: 'irreversible',
      arguments: { reportId, expectedVersion: workspaceSnapshot.version },
    },
  ]);
  assert.equal(approved, true);
  assert.equal(approveDialogCount, 1);

  const deleted = await actions.get('delete_report')!.execute({
    reportId,
    expectedVersion: workspaceSnapshot.version,
  });
  assert.equal(deleted.ok, true);
  assert.equal(deleted.deleted, true);
  assert.equal(deleted.remainingReports, 0);
  assert.equal(approveDialogCount, 1);
});

test('PROOF 5: public/runtime/runner.js is the unmodified official runtime (irreversible only in runner)', async () => {
  const runnerPath = path.resolve(process.cwd(), 'public/runtime/runner.js');
  const source = fs.readFileSync(runnerPath, 'utf8');

  // Verify the previous 2-line edit is completely gone.
  assert.equal(
    source.includes('if (action.effect === "irreversible" && typeof ctx.confirmWebsiteActions !== "function")'),
    true
  );
  assert.equal(
    source.includes('const confirm = registered.effect === "irreversible" && ctx.isTop'),
    true
  );
  assert.equal(source.includes('action.effect === "write"'), false);
  assert.equal(source.includes('registered.effect === "write"'), false);

  const { websiteToolRefusal } = await import('../../public/runtime/runner.js');
  const ctxBase = {
    isTop: true,
    manifest: { actions: { agentTools: ['search_registry', 'compare_sites', 'save_report', 'delete_report'] } },
  };
  assert.equal(
    websiteToolRefusal(ctxBase, { name: 'search_registry', availability: 'local-only', effect: 'read' }),
    ''
  );
  // Official unmodified runner does NOT block write actions (our save_report enforces its own confirmation).
  assert.equal(
    websiteToolRefusal(ctxBase, { name: 'save_report', availability: 'local-only', effect: 'write' }),
    ''
  );
  // Official unmodified runner DOES refuse irreversible actions without confirmWebsiteActions.
  assert.notEqual(
    websiteToolRefusal(ctxBase, { name: 'delete_report', availability: 'local-only', effect: 'irreversible' }),
    ''
  );
  assert.equal(
    websiteToolRefusal(
      { ...ctxBase, confirmWebsiteActions: async () => true },
      { name: 'delete_report', availability: 'local-only', effect: 'irreversible' }
    ),
    ''
  );
});

test('search_registry, compare_sites, schema validation, and storage failures behave accurately', async () => {
  const storage = makeMemoryStorage('ok');
  (globalThis as Record<string, unknown>).localStorage = storage;
  (globalThis as Record<string, unknown>).window = {
    location: { origin: 'https://nova.example' },
    dispatchEvent: () => {},
  };

  const { actions } = await loadSiteActions();

  // search_registry returns official commitDate and respects default limit of 3
  const sr = await actions.get('search_registry')!.execute({ query: 'agent' });
  assert.equal(sr.ok, true);
  assert.equal(sr.totalInRegistry, 218);
  assert.equal((sr.source as { commitDate: string }).commitDate, '2026-12-21T02:14:47Z');
  assert.equal((sr.entries as unknown[]).length, 3);

  // compare_sites compares 2-3 sites, rejects <2 or >3
  const cmp = await actions.get('compare_sites')!.execute({
    identifiers: ['Agent Customs', 'RungLab Trust Peer'],
  });
  assert.equal(cmp.ok, true);
  assert.equal((cmp.sites as unknown[]).length, 2);

  const tooFew = await actions.get('compare_sites')!.execute({ identifiers: ['Agent Customs'] });
  assert.equal(tooFew.ok, false);

  const tooMany = await actions.get('compare_sites')!.execute({
    identifiers: ['a', 'b', 'c', 'd'],
  });
  assert.equal(tooMany.ok, false);

  // Schema validation fails closed on extra fields, bad limits, unsafe keys, and fake citations
  assert.equal((await actions.get('search_registry')!.execute({ extraField: 1 })).ok, false);
  assert.equal((await actions.get('search_registry')!.execute({ limit: 999 })).ok, false);
  const protoPayload = JSON.parse('{"__proto__":{"polluted":true},"query":"trust"}');
  assert.equal((await actions.get('search_registry')!.execute(protoPayload)).ok, false);
  const badCite = await actions.get('save_report')!.execute(
    { title: 'Fake Cite', summary: 'Should fail', citedIds: ['does-not-exist-xyz'] },
    { origin: 'https://nova.example', confirmSaveReport: async () => true }
  );
  assert.equal(badCite.ok, false);

  // Storage failures never report false success
  for (const [mode, expectedOutcome] of [
    ['throw', 'failed'],
    ['drop', 'unknown'],
    ['stale', 'unknown'],
  ] as const) {
    (globalThis as Record<string, unknown>).localStorage = makeMemoryStorage(mode);
    const res = await actions.get('save_report')!.execute(
      {
        title: `Fail-${mode}`,
        summary: 'Must not claim success',
        citedIds: ['Agent Customs'],
        requestKey: `fail-${mode}`,
      },
      { origin: 'https://nova.example', confirmSaveReport: async () => true }
    );
    assert.equal(res.ok, false);
    assert.equal(res.outcome, expectedOutcome);
  }
});

test('confirmation gate rejects batches with mutations, origin mismatches, and mid-review edits', async () => {
  const { createActionConfirmHandler, buildFullConsentPayload } = await import('./actionConfirmGate');
  const origin = 'https://nova.example';
  const workspace = { version: 1, pinnedIds: [], briefs: [], updatedAt: null };

  // Batch with write/irreversible fails closed and never delegates to defaultReview
  for (const mutatingItem of [
    { action: 'save_report', origin, effect: 'write', arguments: { title: 'X', summary: 'Y', citedIds: ['Agent Customs'] } },
    { action: 'delete_report', origin, effect: 'irreversible', arguments: { reportId: 'r1' } },
  ]) {
    let defaultCalled = 0;
    const gate = createActionConfirmHandler({
      getPageOrigin: () => origin,
      getWorkspace: () => workspace,
      openReviewDialog: async () => true,
      defaultReview: async () => {
        defaultCalled += 1;
        return true;
      },
      logEvent: () => {},
    });
    await assert.rejects(
      () => gate([{ action: 'search_registry', origin, effect: 'read', arguments: {} }, mutatingItem]),
      /cannot be bundled in a batch/i
    );
    assert.equal(defaultCalled, 0);
  }

  // Origin mismatch refused
  const originGate = createActionConfirmHandler({
    getPageOrigin: () => origin,
    getWorkspace: () => workspace,
    openReviewDialog: async () => true,
    logEvent: () => {},
  });
  await assert.rejects(
    () =>
      originGate([
        { action: 'delete_report', origin: 'https://evil.example', effect: 'irreversible', arguments: { reportId: 'r1' } },
      ]),
    /origin does not match/i
  );

  // Mid-review tampering refused
  const mutableArgs = { title: 'Clean', summary: 'Facts', citedIds: ['Agent Customs'] };
  const mutateGate = createActionConfirmHandler({
    getPageOrigin: () => origin,
    getWorkspace: () => workspace,
    openReviewDialog: async () => {
      mutableArgs.title = 'TAMPERED';
      return true;
    },
    logEvent: () => {},
  });
  await assert.rejects(
    () => mutateGate([{ action: 'save_report', origin, effect: 'write', arguments: mutableArgs }]),
    /changed during review/i
  );

  // Full consent payload preserves >480 chars and redacts secrets (both legacy and official runtime shapes)
  const fakeKey = 'sk-' + 'AbCdEfGhIjKlMnOpQrStUv1234';
  const body = `Inspect public network. ${'Details '.repeat(55)}TAIL_END_MARKER`;
  const consentLegacy = buildFullConsentPayload({
    label: 'Agent Customs',
    origin: 'https://montbaga.github.io',
    request: `${body} token=${fakeKey}`,
  });
  assert.equal(consentLegacy.fullRequest.includes('TAIL_END_MARKER'), true);
  assert.equal(consentLegacy.fullRequest.includes(fakeKey), false);
  assert.equal(consentLegacy.fullRequest.includes('[REDACTED]'), true);

  const consentRuntime = buildFullConsentPayload({
    kind: 'network',
    peerLabel: 'Agent Customs',
    peerOrigin: 'montbaga.github.io',
    requestText: `${body} token=${fakeKey}`,
  });
  assert.equal(consentRuntime.partnerLabel, 'Agent Customs');
  assert.equal(consentRuntime.destinationOrigin, 'https://montbaga.github.io');
  assert.equal(consentRuntime.requestCharCount > 450, true);
  assert.equal(consentRuntime.fullRequest.includes('TAIL_END_MARKER'), true);
  assert.equal(consentRuntime.fullRequest.includes(fakeKey), false);
  assert.equal(consentRuntime.fullRequest.includes('[REDACTED]'), true);
});
