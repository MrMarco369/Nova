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
  const actions = new Map<string, RegisteredAction>();
  mod.registerActions({
    register(def: RegisteredAction) {
      actions.set(def.name, def);
    },
  });
  return { mod, actions };
}

test('all 10 local site actions execute accurately and persist safely', async () => {
  const storage = makeMemoryStorage('ok');
  const dispatched: string[] = [];
  (globalThis as Record<string, unknown>).localStorage = storage;
  (globalThis as Record<string, unknown>).window = {
    dispatchEvent: (e: { type: string }) => dispatched.push(e.type),
  };

  const { actions } = await loadSiteActions();
  assert.equal(actions.size, 10);

  // 1. get_registry_overview
  const ov = await actions.get('get_registry_overview')!.execute({});
  assert.equal(ov.ok, true);
  assert.equal((ov.stats as { totalSites: number }).totalSites, 218);

  // 2. search_registry
  const sr = await actions.get('search_registry')!.execute({
    query: 'agent customs',
    callableByPeersOnly: true,
    limit: 5,
  });
  assert.equal(sr.ok, true);
  assert.equal((sr.returned as number) >= 1, true);

  // 3. inspect_registry_entry
  const ins = await actions.get('inspect_registry_entry')!.execute({ identifier: 'Agent Customs' });
  assert.equal(ins.ok, true);
  const insMiss = await actions.get('inspect_registry_entry')!.execute({ identifier: 'does-not-exist-xyz' });
  assert.equal(insMiss.ok, false);

  // 4. compare_registry_entries
  const cmp = await actions.get('compare_registry_entries')!.execute({
    identifiers: ['Agent Customs', 'RungLab Trust Peer'],
  });
  assert.equal(cmp.ok, true);
  assert.equal((cmp.comparison as unknown[]).length, 2);

  // 5. get_workspace_briefs (initial empty)
  const ws0 = await actions.get('get_workspace_briefs')!.execute({});
  assert.equal(ws0.ok, true);
  assert.equal(ws0.briefCount, 0);
  assert.equal(ws0.version, 1);

  // 6. save_research_brief (rejects fake citation, accepts verified citation)
  const badBrief = await actions.get('save_research_brief')!.execute({
    title: 'Fake',
    summary: 'Should fail',
    citedIds: ['not-a-real-site-999'],
  });
  assert.equal(badBrief.ok, false);

  const goodBrief = await actions.get('save_research_brief')!.execute({
    title: 'Trust Peers Comparison',
    summary: 'Both peers are listed in the official registry.',
    citedIds: ['Agent Customs', 'RungLab Trust Peer'],
  });
  assert.equal(goodBrief.ok, true);
  const briefId = (goodBrief.brief as { id: string }).id;
  const vAfterSave = (goodBrief.receipt as { workspaceVersion: number }).workspaceVersion;
  assert.equal(vAfterSave, 2);

  // 7. update_brief_note
  const upd = await actions.get('update_brief_note')!.execute({ briefId, note: 'Checked on 2026-12-21.' });
  assert.equal(upd.ok, true);
  assert.equal((upd.brief as { note: string }).note, 'Checked on 2026-12-21.');
  const updMiss = await actions.get('update_brief_note')!.execute({ briefId: 'missing', note: 'x' });
  assert.equal(updMiss.ok, false);

  // 8. pin_registry_entry (pin + unpin)
  const pin = await actions.get('pin_registry_entry')!.execute({ identifier: 'Agent Customs', pinned: true });
  assert.equal(pin.ok, true);
  assert.equal(pin.pinnedCount, 1);
  const unpin = await actions.get('pin_registry_entry')!.execute({ identifier: 'Agent Customs', pinned: false });
  assert.equal(unpin.ok, true);
  assert.equal(unpin.pinnedCount, 0);

  // 9. remove_research_brief (version guard + delete)
  const rmBadVer = await actions.get('remove_research_brief')!.execute({ briefId, expectedVersion: 1 });
  assert.equal(rmBadVer.ok, false);
  const wsNow = await actions.get('get_workspace_briefs')!.execute({});
  const rmOk = await actions.get('remove_research_brief')!.execute({
    briefId,
    expectedVersion: wsNow.version as number,
  });
  assert.equal(rmOk.ok, true);
  assert.equal(rmOk.remainingBriefs, 0);

  // 10. clear_saved_briefs (empty refused, populated cleared)
  const clrEmpty = await actions.get('clear_saved_briefs')!.execute({});
  assert.equal(clrEmpty.ok, false);
  await actions.get('save_research_brief')!.execute({
    title: 'Temp',
    summary: 'To clear',
    citedIds: ['Agent Customs'],
  });
  const clrOk = await actions.get('clear_saved_briefs')!.execute({});
  assert.equal(clrOk.ok, true);
  assert.equal((clrOk.receipt as { deletedCount: number }).deletedCount, 1);
  assert.equal(dispatched.includes('nova:workspace-updated'), true);
});

test('saveWorkspace never returns false success when localStorage fails, drops, or stays stale', async () => {
  const { actions } = await loadSiteActions();

  for (const [mode, expectedOutcome] of [
    ['throw', 'failed'],
    ['drop', 'unknown'],
    ['stale', 'unknown'],
  ] as const) {
    const dispatched: string[] = [];
    (globalThis as Record<string, unknown>).localStorage = makeMemoryStorage(mode);
    (globalThis as Record<string, unknown>).window = {
      dispatchEvent: (e: { type: string }) => dispatched.push(e.type),
    };
    const res = await actions.get('save_research_brief')!.execute({
      title: `Fail-${mode}`,
      summary: 'Must not claim success',
      citedIds: ['Agent Customs'],
    });
    assert.equal(res.ok, false, `Expected failure for storage mode=${mode}`);
    assert.equal(res.outcome, expectedOutcome, `Expected outcome=${expectedOutcome} for mode=${mode}`);
    assert.equal(dispatched.length, 0, `Must not emit workspace-updated event on failure (mode=${mode})`);
  }

  delete (globalThis as Record<string, unknown>).localStorage;
  const noStorage = await actions.get('pin_registry_entry')!.execute({
    identifier: 'Agent Customs',
    pinned: true,
  });
  assert.equal(noStorage.ok, false);
  assert.equal(noStorage.outcome, 'failed');
});

test('schema validation fails closed on extra fields, wrong types, and unsafe keys', async () => {
  (globalThis as Record<string, unknown>).localStorage = makeMemoryStorage('ok');
  const { actions } = await loadSiteActions();

  const extraField = await actions.get('get_registry_overview')!.execute({ unexpected: 1 });
  assert.equal(extraField.ok, false);

  const badLimit = await actions.get('search_registry')!.execute({ limit: 999 });
  assert.equal(badLimit.ok, false);

  const protoPayload = JSON.parse('{"__proto__":{"polluted":true},"identifier":"Agent Customs"}');
  const protoRes = await actions.get('inspect_registry_entry')!.execute(protoPayload);
  assert.equal(protoRes.ok, false);

  const tooFewCompare = await actions.get('compare_registry_entries')!.execute({ identifiers: ['Agent Customs'] });
  assert.equal(tooFewCompare.ok, false);
});

test('runtime websiteToolRefusal requires confirmWebsiteActions for both write and irreversible actions', async () => {
  const { websiteToolRefusal } = await import('../../public/runtime/runner.js');
  const ctxBase = {
    isTop: true,
    manifest: { actions: { agentTools: ['save_research_brief', 'remove_research_brief', 'search_registry'] } },
  };
  assert.equal(
    websiteToolRefusal(ctxBase, { name: 'search_registry', availability: 'local-only', effect: 'read' }),
    ''
  );
  assert.notEqual(
    websiteToolRefusal(ctxBase, { name: 'save_research_brief', availability: 'local-only', effect: 'write' }),
    ''
  );
  assert.notEqual(
    websiteToolRefusal(ctxBase, { name: 'remove_research_brief', availability: 'local-only', effect: 'irreversible' }),
    ''
  );
  assert.equal(
    websiteToolRefusal(
      { ...ctxBase, confirmWebsiteActions: async () => true },
      { name: 'save_research_brief', availability: 'local-only', effect: 'write' }
    ),
    ''
  );
});

test('all 3 cross-origin bridge actions are read-only and validate inputs', async () => {
  const regPath = path.resolve(process.cwd(), 'public/data/agentic_registry.json');
  const regData = JSON.parse(fs.readFileSync(regPath, 'utf8'));
  (globalThis as Record<string, unknown>).fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => regData,
    text: async () => JSON.stringify(regData),
  });
  const bridge = await import('../../public/bridge/bridge-actions.js');
  const registered = new Map<string, RegisteredAction>();
  bridge.registerActions({ register: (d: RegisteredAction) => registered.set(d.name, d) });
  assert.equal(registered.size, 3);
  for (const act of registered.values()) {
    assert.equal(act.effect, 'read');
    assert.equal(act.availability, 'bridge');
  }
  const ov = await registered.get('get_registry_overview')!.execute({});
  assert.equal(ov.ok, true);
  const bad = await registered.get('inspect_registry_entry')!.execute({ identifier: 123 as unknown as string });
  assert.equal(bad.ok, false);
  const extra = await registered.get('search_registry')!.execute({ evil: true });
  assert.equal(extra.ok, false);
});

test('confirmation gate: single write and single irreversible approve and decline', async () => {
  const { createActionConfirmHandler } = await import('./actionConfirmGate');
  const origin = 'https://nova.example';
  const sampleBrief = {
    id: 'brief_1',
    title: 'Sample Brief',
    summary: 'Grounded summary',
    limitations: 'Static',
    citations: [{ id: 'a', name: 'Agent Customs', url: 'https://montbaga.github.io/agent-customs/' }],
    sourceCommit: '59efd7299d35fc4b49153d3c8436178a2c523254',
    note: '',
    createdAt: '2026-12-21T00:00:00.000Z',
  };
  const workspace = { version: 3, pinnedIds: [], briefs: [sampleBrief], updatedAt: '2026-12-21T00:00:00.000Z' };

  for (const [action, effect, args] of [
    ['save_research_brief', 'write', { title: 'New Brief', summary: 'Facts', citedIds: ['Agent Customs'] }],
    ['remove_research_brief', 'irreversible', { briefId: 'brief_1', expectedVersion: 3 }],
  ] as const) {
    for (const userDecision of [true, false]) {
      let dialogCalled = 0;
      let defaultCalled = 0;
      let shownExact = '';
      const logged: Array<{ outcome: string; action: string; effect?: string }> = [];

      const confirm = createActionConfirmHandler({
        getPageOrigin: () => origin,
        getWorkspace: () => workspace,
        openReviewDialog: async (content) => {
          dialogCalled += 1;
          shownExact = content.exact;
          return userDecision;
        },
        defaultReview: async () => {
          defaultCalled += 1;
          return true;
        },
        logEvent: (evt) => logged.push({ outcome: evt.outcome, action: evt.action, effect: evt.effect }),
      });

      const ok = await confirm([{ action, origin, effect, arguments: { ...args } }]);
      assert.equal(ok, userDecision);
      assert.equal(dialogCalled, 1);
      assert.equal(defaultCalled, 0);
      assert.equal(shownExact.includes(action), true);
      assert.equal(shownExact.includes(origin), true);
      assert.equal(shownExact.includes('localStorage (nova_workspace_v1)'), true);
      assert.equal(logged.at(-1)?.outcome, userDecision ? 'allowed' : 'declined');
    }
  }
});

test('confirmation gate: multiple read-only actions allowed; batches containing write or irreversible fail closed', async () => {
  const { createActionConfirmHandler } = await import('./actionConfirmGate');
  const origin = 'https://nova.example';
  const workspace = { version: 1, pinnedIds: [], briefs: [], updatedAt: null };

  // Multiple read-only actions pass to defaultReview
  let defaultCalls = 0;
  const readGate = createActionConfirmHandler({
    getPageOrigin: () => origin,
    getWorkspace: () => workspace,
    openReviewDialog: async () => {
      throw new Error('Must not open mutation dialog for read-only batch');
    },
    defaultReview: async () => {
      defaultCalls += 1;
      return true;
    },
    logEvent: () => {},
  });
  const readOk = await readGate([
    { action: 'get_registry_overview', origin, effect: 'read', arguments: {} },
    { action: 'search_registry', origin, effect: 'read', arguments: { query: 'trust' } },
  ]);
  assert.equal(readOk, true);
  assert.equal(defaultCalls, 1);

  // Batch with write MUST fail closed and NEVER call defaultReview
  for (const mutatingItem of [
    { action: 'pin_registry_entry', origin, effect: 'write', arguments: { identifier: 'Agent Customs', pinned: true } },
    { action: 'clear_saved_briefs', origin, effect: 'irreversible', arguments: {} },
  ]) {
    let fallbackCalled = 0;
    let dialogCalled = 0;
    const logged: Array<{ kind: string; outcome: string }> = [];
    const gate = createActionConfirmHandler({
      getPageOrigin: () => origin,
      getWorkspace: () => workspace,
      openReviewDialog: async () => {
        dialogCalled += 1;
        return true;
      },
      defaultReview: async () => {
        fallbackCalled += 1;
        return true;
      },
      logEvent: (evt) => logged.push({ kind: evt.kind, outcome: evt.outcome }),
    });

    await assert.rejects(
      () => gate([{ action: 'search_registry', origin, effect: 'read', arguments: {} }, mutatingItem]),
      /cannot be bundled in a batch/i
    );
    assert.equal(fallbackCalled, 0, 'defaultReview must never be called for batches with write/irreversible');
    assert.equal(dialogCalled, 0, 'openReviewDialog must not run for rejected batches');
    assert.equal(logged.some((e) => e.kind === 'security' && e.outcome === 'refused'), true);
  }
});

test('confirmation gate: origin mismatch and mutated arguments during review fail closed', async () => {
  const { createActionConfirmHandler } = await import('./actionConfirmGate');
  const origin = 'https://nova.example';
  const workspace = { version: 1, pinnedIds: [], briefs: [], updatedAt: null };

  // Origin mismatch
  let dialogCalled = 0;
  let defaultCalled = 0;
  const originGate = createActionConfirmHandler({
    getPageOrigin: () => origin,
    getWorkspace: () => workspace,
    openReviewDialog: async () => {
      dialogCalled += 1;
      return true;
    },
    defaultReview: async () => {
      defaultCalled += 1;
      return true;
    },
    logEvent: () => {},
  });
  await assert.rejects(
    () =>
      originGate([
        {
          action: 'pin_registry_entry',
          origin: 'https://evil.example',
          effect: 'write',
          arguments: { identifier: 'Agent Customs', pinned: true },
        },
      ]),
    /origin does not match/i
  );
  assert.equal(dialogCalled, 0);
  assert.equal(defaultCalled, 0);

  // Arguments mutated during confirmation dialog
  const mutableArgs = { title: 'Approved Title', summary: 'Clean summary', citedIds: ['Agent Customs'] };
  const logged: Array<{ kind: string; outcome: string }> = [];
  const mutateGate = createActionConfirmHandler({
    getPageOrigin: () => origin,
    getWorkspace: () => workspace,
    openReviewDialog: async () => {
      mutableArgs.title = 'TAMPERED TITLE';
      return true;
    },
    logEvent: (evt) => logged.push({ kind: evt.kind, outcome: evt.outcome }),
  });
  await assert.rejects(
    () => mutateGate([{ action: 'save_research_brief', origin, effect: 'write', arguments: mutableArgs }]),
    /changed during review/i
  );
  assert.equal(logged.some((e) => e.kind === 'security' && e.outcome === 'refused'), true);
});

test('buildFullConsentPayload preserves complete 500-char outgoing request and redacts secrets', async () => {
  const { buildFullConsentPayload } = await import('./actionConfirmGate');
  const fakeKey = 'sk-' + 'AbCdEfGhIjKlMnOpQrStUv1234';
  const body = `Inspect this public agent network for security posture. ${'Details '.repeat(55)}TAIL_END_MARKER`;
  assert.equal(body.length > 480, true);
  const res = buildFullConsentPayload({
    label: 'Agent Customs',
    origin: 'https://montbaga.github.io',
    request: `${body} token=${fakeKey}`,
  });
  assert.equal(res.destinationOrigin, 'https://montbaga.github.io');
  assert.equal(res.fullRequest.includes('TAIL_END_MARKER'), true);
  assert.equal(res.fullRequest.includes(fakeKey), false);
  assert.equal(res.fullRequest.includes('[REDACTED]'), true);
});
