import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyActionEffect,
  isOriginAllowed,
  redactSecrets,
  scanTextForSecrets,
  validateHttpsUrl,
  validateManifest,
} from './validators';

test('validateHttpsUrl accepts HTTPS and rejects HTTP unless loopback allowed', () => {
  assert.equal(validateHttpsUrl('https://montbaga.github.io/agent-customs/').ok, true);
  assert.equal(validateHttpsUrl('http://example.com/').ok, false);
  assert.equal(validateHttpsUrl('http://127.0.0.1:8083/', { allowLoopback: true }).ok, true);
  assert.equal(validateHttpsUrl('http://127.0.0.1:8083/', { allowLoopback: false }).ok, false);
  assert.equal(validateHttpsUrl('https://user:pass@example.com/').ok, false);
  assert.equal(validateHttpsUrl('not-a-url').ok, false);
});

test('validateManifest passes valid MVP 0.3 manifest and catches missing fields', () => {
  const valid = validateManifest({
    networks: [{ name: 'nova', front_man: 'coordinator', hocon: './nova.network.json' }],
    llm_router: { base_url: 'https://api.otari.ai/api/v1', mock: false },
    allowed_peers: ['https://montbaga.github.io'],
    peer_policy: { mode: 'closed', deny_origins: [] },
  });
  assert.equal(valid.every((f) => f.status === 'PASS'), true);

  const missing = validateManifest({ networks: [] });
  assert.equal(missing.some((f) => f.code === 'M3' && f.status === 'FAIL'), true);
  assert.equal(missing.some((f) => f.code === 'M5' && f.status === 'FAIL'), true);
});

test('scanTextForSecrets and redactSecrets detect common API keys', () => {
  const fakeKey = 'sk-' + 'AbCdEfGhIjKlMnOpQrStUv1234';
  const scan = scanTextForSecrets(`header: Authorization: Bearer ${fakeKey}`);
  assert.equal(scan.clean, false);
  assert.equal(scan.findings.length >= 1, true);
  const redacted = redactSecrets(`key=${fakeKey}`);
  assert.equal(redacted.includes(fakeKey), false);
  assert.equal(redacted.includes('[REDACTED]'), true);
});

test('isOriginAllowed enforces closed peer policy and deny_origins', () => {
  const policy = { mode: 'closed', deny_origins: ['https://evil.example'] };
  const allowed = ['https://montbaga.github.io'];
  assert.equal(isOriginAllowed('https://montbaga.github.io/foo', allowed, policy).allowed, true);
  assert.equal(isOriginAllowed('https://unknown.example/foo', allowed, policy).allowed, false);
  assert.equal(isOriginAllowed('https://evil.example/foo', allowed, policy).allowed, false);
});

test('classifyActionEffect separates read, write, irreversible, and unknown defaults', () => {
  assert.equal(classifyActionEffect('search_registry'), 'read');
  assert.equal(classifyActionEffect('compare_sites'), 'read');
  assert.equal(classifyActionEffect('save_report'), 'write');
  assert.equal(classifyActionEffect('delete_report'), 'irreversible');
  assert.equal(classifyActionEffect('unknown_custom_action'), 'irreversible');
});
