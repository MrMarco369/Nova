import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  clearAllAiSettingsFromRuntime,
  getStoredAiKeyNames,
  RUNTIME_BYOK_COOKIE_NAME,
  RUNTIME_BYOK_STORE_KEY,
  RUNTIME_TAB_KEY_ITEM,
  validateAiEndpointConfig,
} from './aiSettings';
import { buildFullConsentPayload } from './actionConfirmGate';
import { briefToMarkdown } from './formatters';
import { isOriginAllowed, redactSecrets, safeExternalUrl, scanTextForSecrets } from './validators';

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(k: string) {
      return map.has(k) ? map.get(k)! : null;
    },
    setItem(k: string, v: string) {
      map.set(k, String(v));
    },
    removeItem(k: string) {
      map.delete(k);
    },
    clear() {
      map.clear();
    },
  };
}

test('security: clearAllAiSettingsFromRuntime expires loopback BYOK cookie and keeps unrelated keys', () => {
  const origLocal = globalThis.localStorage;
  const origSession = globalThis.sessionStorage;
  const origDoc = (globalThis as { document?: unknown }).document;
  const origLoc = (globalThis as { location?: unknown }).location;

  const ls = makeMemoryStorage();
  const ss = makeMemoryStorage();
  const cookieWrites: string[] = [];
  let cookieJar = `${RUNTIME_BYOK_COOKIE_NAME}=encoded_profile_data; theme=light`;

  ls.setItem(RUNTIME_BYOK_STORE_KEY, '{"version":1,"profiles":[{"key":"test"}]}');
  ls.setItem('consents', 'keep-this-user-pref');
  ls.setItem('options_panel', 'keep-this-too');
  ss.setItem(RUNTIME_TAB_KEY_ITEM, 'tab-key-value');

  Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true });
  Object.defineProperty(globalThis, 'sessionStorage', { value: ss, configurable: true });
  Object.defineProperty(globalThis, 'location', { value: { protocol: 'http:' }, configurable: true });
  Object.defineProperty(globalThis, 'document', {
    value: {
      get cookie() {
        return cookieJar;
      },
      set cookie(val: string) {
        cookieWrites.push(val);
        if (val.startsWith(`${RUNTIME_BYOK_COOKIE_NAME}=;`) && val.includes('Max-Age=0')) {
          cookieJar = 'theme=light';
        }
      },
    },
    configurable: true,
  });

  try {
    const names = getStoredAiKeyNames();
    assert.equal(names.includes(RUNTIME_BYOK_STORE_KEY), true);
    assert.equal(names.includes(RUNTIME_TAB_KEY_ITEM), true);
    assert.equal(names.includes(RUNTIME_BYOK_COOKIE_NAME), true);
    assert.equal(names.includes('consents'), false);
    assert.equal(names.includes('options_panel'), false);

    const removed = clearAllAiSettingsFromRuntime();
    assert.equal(removed >= 3, true);
    assert.equal(ls.getItem(RUNTIME_BYOK_STORE_KEY), null);
    assert.equal(ss.getItem(RUNTIME_TAB_KEY_ITEM), null);
    assert.equal(ls.getItem('consents'), 'keep-this-user-pref');
    assert.equal(ls.getItem('options_panel'), 'keep-this-too');
    assert.equal(
      cookieWrites.some((w) => w.startsWith(`${RUNTIME_BYOK_COOKIE_NAME}=; Path=/; Max-Age=0`)),
      true
    );
    assert.equal(cookieJar.includes(RUNTIME_BYOK_COOKIE_NAME), false);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { value: origLocal, configurable: true });
    Object.defineProperty(globalThis, 'sessionStorage', { value: origSession, configurable: true });
    Object.defineProperty(globalThis, 'document', { value: origDoc, configurable: true });
    Object.defineProperty(globalThis, 'location', { value: origLoc, configurable: true });
  }
});

test('security: AI base URL rejects query strings and fragments to prevent key leakage in URLs', () => {
  const withQuery = validateAiEndpointConfig({
    baseUrl: 'https://api.openai.com/v1?api_key=should_not_be_here',
    model: 'gpt-4o-mini',
    apiKey: 'fake_placeholder_key_value_1234',
  });
  assert.equal(withQuery.ok, false);

  const withHash = validateAiEndpointConfig({
    baseUrl: 'https://api.openai.com/v1#fragment',
    model: 'gpt-4o-mini',
    apiKey: 'fake_placeholder_key_value_1234',
  });
  assert.equal(withHash.ok, false);
});

test('security: secret scanner and redactor catch modern OpenAI-compatible provider key prefixes', () => {
  const syntheticTokens = [
    'sk-' + 'TESTONLY0123456789abcd',
    'gsk_' + 'TESTONLY0123456789abcd',
    'nvapi-' + 'TESTONLY0123456789abcd',
    'AQ.' + 'TESTONLY0123456789abcd',
    'hf_' + 'TESTONLY0123456789abcdef',
    'pplx-' + 'TESTONLY0123456789abcdef',
    'xai-' + 'TESTONLY0123456789abcdef',
    'AKIA' + '0123456789ABCDEF',
  ];

  for (const tok of syntheticTokens) {
    const scan = scanTextForSecrets(`header ${tok} trailing`);
    assert.equal(scan.clean, false, `Expected pattern to detect prefix ${tok.slice(0, 6)}`);
    const cleaned = redactSecrets(`header ${tok} trailing`);
    assert.equal(cleaned.includes(tok), false, `Expected redaction for prefix ${tok.slice(0, 6)}`);
    assert.equal(cleaned.includes('[REDACTED]'), true);
  }
});

test('security: URL, origin, consent payload, and Markdown exporter block javascript:/data: schemes', () => {
  assert.equal(safeExternalUrl('javascript:alert(1)'), undefined);
  assert.equal(safeExternalUrl('data:text/html,<script>alert(1)</script>'), undefined);
  assert.equal(safeExternalUrl('https://user:pass@example.com'), undefined);
  assert.equal(safeExternalUrl('https://montbaga.github.io/agent-customs/'), 'https://montbaga.github.io/agent-customs/');

  const jsOrigin = isOriginAllowed('javascript:alert(1)', ['null'], { mode: 'open' });
  assert.equal(jsOrigin.allowed, false);

  const badConsent = buildFullConsentPayload({
    peerLabel: '   ',
    peerOrigin: 'javascript:alert(1)',
    requestText: 'test',
  });
  assert.equal(badConsent.destinationOrigin, 'unknown');
  assert.equal(badConsent.partnerLabel, 'unknown');

  const dataConsent = buildFullConsentPayload({
    peerLabel: 'Evil',
    peerOrigin: 'data:text/html,hi',
    requestText: 'test',
  });
  assert.equal(dataConsent.destinationOrigin, 'unknown');

  const md = briefToMarkdown({
    id: 'brief_1',
    title: 'Test',
    summary: 'Summary',
    limitations: 'None',
    sourceCommit: '59efd7299d35fc4b49153d3c8436178a2c523254',
    note: '',
    createdAt: '2026-12-26T00:00:00Z',
    citations: [{ id: 'bad-1', name: 'Bad', url: 'javascript:alert(1)' }],
  });
  assert.equal(md.includes('javascript:'), false);
  assert.equal(md.includes('invalid-url'), true);
});

test('security: bridge-actions enforces read-only surface, maxLength limits, and blocks prototype keys', async () => {
  const bridgePath = path.resolve(process.cwd(), 'public/bridge/bridge-actions.js');
  const mod = (await import(bridgePath)) as {
    registerActions: (actions: {
      register: (def: { name: string; effect: string; availability: string; execute: (args: unknown) => Promise<Record<string, unknown>> }) => void;
    }) => void;
  };
  const registered = new Map<string, { name: string; effect: string; availability: string; execute: (args: unknown) => Promise<Record<string, unknown>> }>();
  mod.registerActions({
    register(def) {
      registered.set(def.name, def);
    },
  });

  assert.deepEqual([...registered.keys()].sort(), ['compare_sites', 'search_registry']);
  assert.equal(registered.has('save_report'), false);
  assert.equal(registered.has('delete_report'), false);

  const search = registered.get('search_registry')!;
  const hugeQuery = await search.execute({ query: 'a'.repeat(500) });
  assert.equal(hugeQuery.ok, false);

  const protoPayload = JSON.parse('{"__proto__":{"polluted":true}}');
  const protoRes = await search.execute(protoPayload);
  assert.equal(protoRes.ok, false);

  const compare = registered.get('compare_sites')!;
  const hugeId = await compare.execute({ identifiers: ['a'.repeat(400), 'agent-customs-004'] });
  assert.equal(hugeId.ok, false);
});

test('security: site-actions blocks saving secrets, blocks callerOrigin mismatch, and sanitizes stored briefs', async () => {
  const origFetch = globalThis.fetch;
  const origLocal = globalThis.localStorage;
  const origWindow = (globalThis as { window?: unknown }).window;

  const ls = makeMemoryStorage();
  const sampleRegistry = {
    source: {
      repository: 'https://github.com/cognizant-ai-labs/agentic-web',
      file: 'docs/agentic_websites.md',
      commit: '59efd7299d35fc4b49153d3c8436178a2c523254',
      commitDate: '2026-12-21T02:14:47Z',
      profile: 'MVP Profile 0.3',
    },
    stats: { totalSites: 1 },
    entries: [
      {
        id: 'agent-customs-004',
        name: 'Agent Customs',
        url: 'https://montbaga.github.io/agent-customs/',
        origin: 'https://montbaga.github.io',
        author: 'Monty Bagati',
        category: 'Trust & Security',
        description: 'Inspection peer.',
        callableByPeersHint: true,
        noKeyOrLocalHint: false,
        networkUrl: 'https://montbaga.github.io/agent-customs/agent_customs',
      },
    ],
  };

  Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true });
  Object.defineProperty(globalThis, 'window', {
    value: { location: { origin: 'https://nova.example' }, dispatchEvent: () => true },
    configurable: true,
  });
  globalThis.fetch = (async () =>
    new Response(JSON.stringify(sampleRegistry), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof fetch;

  try {
    const actionsPath = path.resolve(process.cwd(), 'public/site-actions.js');
    const mod = (await import(actionsPath)) as {
      registerActions: (actions: {
        register: (def: { name: string; execute: (args: unknown, ctx?: Record<string, unknown>) => Promise<Record<string, unknown>> }) => void;
      }) => void;
    };
    const registered = new Map<string, { name: string; execute: (args: unknown, ctx?: Record<string, unknown>) => Promise<Record<string, unknown>> }>();
    mod.registerActions({
      register(def) {
        registered.set(def.name, def);
      },
    });

    const save = registered.get('save_report')!;
    const crossCaller = await save.execute(
      { title: 'X', summary: 'Y', citedIds: ['agent-customs-004'] },
      { callerOrigin: 'https://evil.example', confirmSaveReport: async () => true }
    );
    assert.equal(crossCaller.ok, false);
    assert.equal(crossCaller.outcome, 'refused');

    const secretSummary = `Found key ${'gsk_' + 'TESTONLY0123456789abcd'}`;
    const secretSave = await save.execute(
      { title: 'Leak check', summary: secretSummary, citedIds: ['agent-customs-004'] },
      { origin: 'https://nova.example', confirmSaveReport: async () => true }
    );
    assert.equal(secretSave.ok, false);
    assert.equal(secretSave.outcome, 'refused');
    assert.equal(ls.getItem('nova_workspace_v1'), null);

    // Corrupted / javascript: citation stored directly in localStorage should be ignored safely on delete lookup.
    ls.setItem(
      'nova_workspace_v1',
      JSON.stringify({
        version: 2,
        pinnedIds: [],
        briefs: [
          { bad: true },
          {
            id: 'brief_ok',
            title: 'Valid',
            summary: 'Valid',
            citations: [{ id: 'c1', name: 'Evil', url: 'javascript:alert(1)' }],
          },
        ],
      })
    );
    const del = registered.get('delete_report')!;
    const delRes = await del.execute({ reportId: 'brief_ok' });
    assert.equal(delRes.ok, true);
    assert.equal(delRes.remainingReports, 0);
  } finally {
    globalThis.fetch = origFetch;
    Object.defineProperty(globalThis, 'localStorage', { value: origLocal, configurable: true });
    Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true });
  }
});

test('security: public/_headers sets safe baseline headers without blocking CORS or bridge framing', () => {
  const headers = fs.readFileSync(path.resolve(process.cwd(), 'public/_headers'), 'utf8');
  assert.equal(headers.includes('X-Content-Type-Options: nosniff'), true);
  assert.equal(headers.includes('Referrer-Policy: strict-origin-when-cross-origin'), true);
  assert.equal(headers.includes('Permissions-Policy:'), true);
  assert.equal(headers.includes('Access-Control-Allow-Origin: *'), true);
  assert.equal(headers.includes("default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'"), true);
  assert.equal(/X-Frame-Options/i.test(headers), false);
  assert.equal(/frame-ancestors/i.test(headers), false);
});
