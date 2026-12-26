import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  AI_PROVIDER_PRESETS,
  RUNTIME_BYOK_STORE_KEY,
  RUNTIME_TAB_KEY_ITEM,
  RUNTIME_TAB_MODEL_ITEM,
  RUNTIME_TAB_ROUTER_ITEM,
  buildModelsProbeRequest,
  clearAllAiSettingsFromRuntime,
  deriveProviderLabel,
  detectProviderPresetFromKey,
  extractModelIdsFromResponse,
  findMatchingPreset,
  formatSafeProviderError,
  loadActiveAiSettings,
  normalizeOpenAiBaseUrl,
  saveAiSettingsToRuntime,
  validateAiBaseAndKey,
  validateAiEndpointConfig,
} from './aiSettings';

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    getItem(k: string) {
      return map.has(k) ? map.get(k)! : null;
    },
    setItem(k: string, v: string) {
      map.set(k, v);
    },
    removeItem(k: string) {
      map.delete(k);
    },
    clear() {
      map.clear();
    },
  };
}

test('AI settings: accepts any custom HTTPS OpenAI-compatible endpoint or loopback HTTP', () => {
  assert.equal(normalizeOpenAiBaseUrl('https://api.groq.com/openai/v1/chat/completions/'), 'https://api.groq.com/openai/v1');
  assert.equal(normalizeOpenAiBaseUrl('https://my-proxy.example/v1/models'), 'https://my-proxy.example/v1');

  const customHttps = validateAiEndpointConfig({
    baseUrl: 'https://api.groq.com/openai/v1/chat/completions/',
    model: 'llama-3.3-70b-versatile',
    apiKey: 'gsk_' + 'test_example_key_1234567890',
  });
  assert.equal(customHttps.ok, true);
  if (customHttps.ok) {
    assert.equal(customHttps.config.baseUrl, 'https://api.groq.com/openai/v1');
    assert.equal(customHttps.config.origin, 'https://api.groq.com');
    assert.equal(customHttps.config.isLoopback, false);
  }

  const ollamaLocal = validateAiEndpointConfig({
    baseUrl: 'http://localhost:11434/v1/',
    model: 'llama3.2',
    apiKey: '',
  });
  assert.equal(ollamaLocal.ok, true);
  if (ollamaLocal.ok) {
    assert.equal(ollamaLocal.config.isLoopback, true);
    assert.equal(ollamaLocal.config.baseUrl, 'http://localhost:11434/v1');
  }
});

test('AI settings: includes Google AI Studio (Gemini), NVIDIA NIM, and major OpenAI-compatible presets with key detection', () => {
  const presetIds = new Set(AI_PROVIDER_PRESETS.map((p) => p.id));
  for (const requiredId of [
    'otari',
    'google-ai-studio',
    'nvidia-nim',
    'openrouter',
    'openai',
    'groq',
    'anthropic',
    'mistral',
    'together',
    'deepseek',
    'xai',
    'perplexity',
    'otari-eu',
    'ollama',
  ]) {
    assert.equal(presetIds.has(requiredId), true, `Missing provider preset: ${requiredId}`);
  }

  const googlePreset = findMatchingPreset('https://generativelanguage.googleapis.com/v1beta/openai/');
  assert.equal(googlePreset?.id, 'google-ai-studio');
  assert.equal(deriveProviderLabel('https://generativelanguage.googleapis.com/v1beta/openai'), 'Google AI Studio');

  const nvidiaPreset = findMatchingPreset('https://integrate.api.nvidia.com/v1');
  assert.equal(nvidiaPreset?.id, 'nvidia-nim');
  assert.equal(deriveProviderLabel('https://integrate.api.nvidia.com/v1'), 'NVIDIA NIM');

  assert.equal(detectProviderPresetFromKey('AIza' + 'TEST_ONLY_FIXTURE_123456')?.id, 'google-ai-studio');
  assert.equal(detectProviderPresetFromKey('AQ.' + 'TEST_ONLY_FIXTURE_123456')?.id, 'google-ai-studio');
  assert.equal(detectProviderPresetFromKey('nvapi-' + 'TEST_ONLY_FIXTURE_123456')?.id, 'nvidia-nim');
  assert.equal(detectProviderPresetFromKey('gsk_' + 'TEST_ONLY_FIXTURE_123456')?.id, 'groq');
  assert.equal(detectProviderPresetFromKey('sk-ant-' + 'TEST_ONLY_FIXTURE_123456')?.id, 'anthropic');
  assert.equal(detectProviderPresetFromKey('otk_v1_eu_' + 'TEST_ONLY_FIXTURE_123456')?.id, 'otari-eu');

  const anthropicCheck = validateAiEndpointConfig({
    baseUrl: 'https://api.anthropic.com/v1',
    model: 'claude-sonnet-4-5',
    apiKey: 'sk-ant-' + 'TEST_ONLY_FIXTURE_123456',
  });
  assert.equal(anthropicCheck.ok, true);
  if (anthropicCheck.ok) {
    const probe = buildModelsProbeRequest(anthropicCheck.config);
    assert.equal(
      (probe.init.headers as Record<string, string>)['anthropic-dangerous-direct-browser-access'],
      'true'
    );
    assert.equal(
      (probe.init.headers as Record<string, string>)['anthropic-version'],
      '2023-06-01'
    );
  }

  const baseAndKey = validateAiBaseAndKey({
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    apiKey: 'AIza' + 'TEST_ONLY_FIXTURE_123456',
  });
  assert.equal(baseAndKey.ok, true);
  if (baseAndKey.ok) {
    assert.equal(baseAndKey.endpoint.baseUrl, 'https://generativelanguage.googleapis.com/v1beta/openai');
  }

  const extractedOpenAi = extractModelIdsFromResponse({
    data: [
      { id: 'models/gemini-2.5-flash' },
      { id: 'models/gemini-2.5-pro' },
      { id: 'models/gemini-2.5-flash' },
      { id: '' },
    ],
  });
  assert.deepEqual(extractedOpenAi, ['models/gemini-2.5-flash', 'models/gemini-2.5-pro']);

  const extractedOllama = extractModelIdsFromResponse({
    models: [{ name: 'llama3.2' }, { name: 'qwen2.5' }],
  });
  assert.deepEqual(extractedOllama, ['llama3.2', 'qwen2.5']);
});

test('AI settings: rejects insecure remote HTTP, embedded creds, empty model, and remote missing key', () => {
  assert.equal(
    validateAiEndpointConfig({ baseUrl: 'http://api.example.com/v1', model: 'm', apiKey: 'k' }).ok,
    false
  );
  assert.equal(
    validateAiEndpointConfig({ baseUrl: 'https://user:pass@api.example.com/v1', model: 'm', apiKey: 'k' }).ok,
    false
  );
  assert.equal(
    validateAiEndpointConfig({ baseUrl: 'https://api.example.com/v1', model: '   ', apiKey: 'k' }).ok,
    false
  );
  assert.equal(
    validateAiEndpointConfig({ baseUrl: 'https://api.example.com/v1', model: 'm', apiKey: '' }).ok,
    false
  );
  assert.equal(
    validateAiEndpointConfig({ baseUrl: 'https://api.example.com/v1', model: 'm', apiKey: 'demo' }).ok,
    false
  );
});

test('AI settings: direct browser probe uses credentials omit and stores straight into runtime BYOK keys', async () => {
  const ls = makeMemoryStorage();
  const ss = makeMemoryStorage();
  (globalThis as Record<string, unknown>).localStorage = ls;
  (globalThis as Record<string, unknown>).sessionStorage = ss;

  const syntheticKey = 'sk-custom-' + 'key-for-unit-test-1234';
  const validated = validateAiEndpointConfig({
    baseUrl: 'https://custom-ai.example/v1',
    model: 'custom/model-2026',
    apiKey: syntheticKey,
  });
  assert.equal(validated.ok, true);
  if (!validated.ok) return;

  const probe = buildModelsProbeRequest(validated.config);
  assert.equal(probe.url, 'https://custom-ai.example/v1/models');
  assert.equal(probe.init.method, 'GET');
  assert.equal(probe.init.credentials, 'omit');
  assert.equal((probe.init.headers as Record<string, string>).Authorization, `Bearer ${syntheticKey}`);

  const saved = await saveAiSettingsToRuntime(validated.config);
  assert.equal(saved.ok, true);
  assert.equal(ss.getItem(RUNTIME_TAB_ROUTER_ITEM), 'https://custom-ai.example/v1');
  assert.equal(ss.getItem(RUNTIME_TAB_MODEL_ITEM), 'custom/model-2026');
  assert.equal(ss.getItem(RUNTIME_TAB_KEY_ITEM), syntheticKey);
  assert.ok(ls.getItem(RUNTIME_BYOK_STORE_KEY));

  const reloaded = loadActiveAiSettings();
  assert.equal(reloaded.hasSavedSetup, true);
  assert.equal(reloaded.baseUrl, 'https://custom-ai.example/v1');
  assert.equal(reloaded.model, 'custom/model-2026');
  assert.equal(reloaded.apiKey, syntheticKey);

  const scrubbed = formatSafeProviderError(
    new Error(`Auth failed with key ${syntheticKey}`),
    syntheticKey
  );
  assert.equal(scrubbed.includes(syntheticKey), false);
  assert.equal(scrubbed.includes('[REDACTED]'), true);

  const removed = clearAllAiSettingsFromRuntime();
  assert.equal(removed >= 4, true);
  assert.equal(loadActiveAiSettings().hasSavedSetup, false);
});

test('Consent wording and single audience (small business owners and freelancers) match across published files', () => {
  const files = [
    'index.html',
    'metadata.json',
    'README.md',
    'public/agent-manifest.json',
    'public/nova.hocon',
    'public/nova.network.json',
  ];
  for (const rel of files) {
    const text = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    assert.equal(
      /small business owners and freelancers/i.test(text),
      true,
      `Expected single audience "small business owners and freelancers" in ${rel}`
    );
    assert.equal(
      /product teams|founders, and researchers/i.test(text),
      false,
      `Found old mixed audience text in ${rel}`
    );
    assert.equal(
      /first 140 characters/i.test(text),
      false,
      `Found stale 140-char claim in ${rel}`
    );
  }
});
