import { redactSecrets, validateHttpsUrl } from './validators';

export interface AiEndpointConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
}

export interface ValidatedAiConfig extends AiEndpointConfig {
  origin: string;
  isLoopback: boolean;
}

export interface AiProviderPreset {
  id: string;
  label: string;
  shortNote: string;
  baseUrl: string;
  model: string;
  suggestedModels: string[];
  keyOptional: boolean;
  keyPrefixes: string[];
  keyPrefixLabel: string;
  keyUrl?: string;
  directBrowserCors: 'verified' | 'proxy_note' | 'local';
  hint: string;
}

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: 'otari',
    label: 'Otari (default)',
    shortNote: 'Default router',
    baseUrl: 'https://api.otari.ai/api/v1',
    model: 'alibaba/qwen3.8-flash',
    suggestedModels: ['alibaba/qwen3.8-flash'],
    keyOptional: false,
    keyPrefixes: ['otk_'],
    keyPrefixLabel: 'otk_…',
    keyUrl: 'https://otari.ai',
    directBrowserCors: 'verified',
    hint: 'Published default OpenAI-compatible router (US gateway). Use Otari (EU) if your key starts with otk_v1_eu_.',
  },
  {
    id: 'google-ai-studio',
    label: 'Google AI Studio (Gemini)',
    shortNote: 'Free tier · CORS OK',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
    suggestedModels: ['gemini-2.5-flash', 'gemini-2.5-pro', 'models/gemini-3.8-flash'],
    keyOptional: false,
    keyPrefixes: ['AIza', 'AQ.'],
    keyPrefixLabel: 'AIza… or AQ.…',
    keyUrl: 'https://aistudio.google.com/apikey',
    directBrowserCors: 'verified',
    hint: 'Official Gemini OpenAI-compatible endpoint. Browser CORS verified; supports AIza… and AQ.… keys straight from your browser.',
  },
  {
    id: 'nvidia-nim',
    label: 'NVIDIA NIM',
    shortNote: 'nvapi- · CORS note',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    model: 'meta/llama-3.3-70b-instruct',
    suggestedModels: [
      'meta/llama-3.3-70b-instruct',
      'nvidia/llama-3.1-nemotron-70b-instruct',
      'deepseek-ai/deepseek-r1',
    ],
    keyOptional: false,
    keyPrefixes: ['nvapi-'],
    keyPrefixLabel: 'nvapi-…',
    keyUrl: 'https://build.nvidia.com/explore/discover',
    directBrowserCors: 'proxy_note',
    hint: 'Official NVIDIA NIM endpoint. Honest disclosure: NVIDIA currently omits Access-Control-Allow-Origin headers on integrate.api.nvidia.com, so direct browser calls may be blocked by CORS. If blocked, enter your own CORS-enabled gateway URL below or run NVIDIA models through OpenRouter.',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    shortNote: 'Free tier · 200+ models',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini',
    suggestedModels: [
      'openai/gpt-4o-mini',
      'google/gemini-2.5-flash',
      'nvidia/llama-3.1-nemotron-70b-instruct',
    ],
    keyOptional: false,
    keyPrefixes: ['sk-or-'],
    keyPrefixLabel: 'sk-or-…',
    keyUrl: 'https://openrouter.ai/settings/keys',
    directBrowserCors: 'verified',
    hint: 'Browser CORS verified; supports OpenAI, Gemini, Claude, Llama, and NVIDIA NIM models with one key.',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    shortNote: 'Direct API · CORS OK',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    suggestedModels: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-5-mini'],
    keyOptional: false,
    keyPrefixes: ['sk-proj-', 'sk-svcacct-'],
    keyPrefixLabel: 'sk-proj-…',
    keyUrl: 'https://platform.openai.com/api-keys',
    directBrowserCors: 'verified',
    hint: 'Direct OpenAI API endpoint with browser CORS support.',
  },
  {
    id: 'groq',
    label: 'Groq',
    shortNote: 'Free tier · Fast',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    suggestedModels: ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'llama-3.1-8b-instant'],
    keyOptional: false,
    keyPrefixes: ['gsk_'],
    keyPrefixLabel: 'gsk_…',
    keyUrl: 'https://console.groq.com/keys',
    directBrowserCors: 'verified',
    hint: 'High-speed Groq OpenAI-compatible API with free tier and browser CORS.',
  },
  {
    id: 'anthropic',
    label: 'Anthropic (Claude)',
    shortNote: 'sk-ant- · Direct',
    baseUrl: 'https://api.anthropic.com/v1',
    model: 'claude-sonnet-4-5',
    suggestedModels: ['claude-sonnet-4-5', 'claude-haiku-4-5'],
    keyOptional: false,
    keyPrefixes: ['sk-ant-'],
    keyPrefixLabel: 'sk-ant-…',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    directBrowserCors: 'verified',
    hint: 'Direct Anthropic OpenAI-compatible endpoint; the official runtime automatically adds browser-access headers.',
  },
  {
    id: 'mistral',
    label: 'Mistral AI',
    shortNote: 'CORS OK',
    baseUrl: 'https://api.mistral.ai/v1',
    model: 'mistral-small-latest',
    suggestedModels: ['mistral-small-latest', 'mistral-medium-latest'],
    keyOptional: false,
    keyPrefixes: [],
    keyPrefixLabel: 'Provider key',
    keyUrl: 'https://console.mistral.ai/api-keys',
    directBrowserCors: 'verified',
    hint: 'Official Mistral AI endpoint with browser CORS support.',
  },
  {
    id: 'together',
    label: 'Together AI',
    shortNote: 'Open models · CORS OK',
    baseUrl: 'https://api.together.xyz/v1',
    model: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
    suggestedModels: [
      'meta-llama/Llama-3.3-70B-Instruct-Turbo',
      'Qwen/Qwen2.5-72B-Instruct-Turbo',
    ],
    keyOptional: false,
    keyPrefixes: [],
    keyPrefixLabel: 'Provider key',
    keyUrl: 'https://api.together.ai/settings/api-keys',
    directBrowserCors: 'verified',
    hint: 'Together AI serverless endpoint with full browser CORS support.',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    shortNote: 'CORS OK',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    suggestedModels: ['deepseek-chat', 'deepseek-reasoner'],
    keyOptional: false,
    keyPrefixes: [],
    keyPrefixLabel: 'Provider key',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    directBrowserCors: 'verified',
    hint: 'Official DeepSeek OpenAI-compatible endpoint with browser CORS support.',
  },
  {
    id: 'xai',
    label: 'xAI (Grok)',
    shortNote: 'xai- · CORS OK',
    baseUrl: 'https://api.x.ai/v1',
    model: 'grok-3-mini',
    suggestedModels: ['grok-3-mini', 'grok-3'],
    keyOptional: false,
    keyPrefixes: ['xai-'],
    keyPrefixLabel: 'xai-…',
    keyUrl: 'https://console.x.ai',
    directBrowserCors: 'verified',
    hint: 'Official xAI Grok endpoint with browser CORS support.',
  },
  {
    id: 'perplexity',
    label: 'Perplexity',
    shortNote: 'pplx- · CORS OK',
    baseUrl: 'https://api.perplexity.ai',
    model: 'sonar',
    suggestedModels: ['sonar', 'sonar-pro'],
    keyOptional: false,
    keyPrefixes: ['pplx-'],
    keyPrefixLabel: 'pplx-…',
    keyUrl: 'https://www.perplexity.ai/settings/api',
    directBrowserCors: 'verified',
    hint: 'Official Perplexity API endpoint with browser CORS support.',
  },
  {
    id: 'otari-eu',
    label: 'Otari (EU)',
    shortNote: 'otk_v1_eu_ gateway',
    baseUrl: 'https://eu.api.otari.ai/api/v1',
    model: 'alibaba/qwen3.8-flash',
    suggestedModels: ['alibaba/qwen3.8-flash'],
    keyOptional: false,
    keyPrefixes: ['otk_v1_eu_'],
    keyPrefixLabel: 'otk_v1_eu_…',
    keyUrl: 'https://otari.ai',
    directBrowserCors: 'verified',
    hint: 'Use this EU gateway for Otari keys starting with otk_v1_eu_ to avoid HTTP 421 region mismatch.',
  },
  {
    id: 'ollama',
    label: 'Ollama (Local)',
    shortNote: 'No key needed',
    baseUrl: 'http://localhost:11434/v1',
    model: 'llama3.2',
    suggestedModels: ['llama3.2', 'qwen2.5'],
    keyOptional: true,
    keyPrefixes: [],
    keyPrefixLabel: 'Optional',
    directBrowserCors: 'local',
    hint: 'Runs on your own computer; API key optional. Allow this origin in OLLAMA_ORIGINS if needed.',
  },
];

// Official unmodified runtime storage keys from public/runtime/byok.js
export const RUNTIME_BYOK_STORE_KEY = 'nsweb-byok-profiles-v1';
export const RUNTIME_BYOK_COOKIE_NAME = 'nsweb_byok_profiles_v1';
export const RUNTIME_TAB_KEY_ITEM = 'nsweb-byok-tab-key';
export const RUNTIME_LOOSE_KEY_ITEM = 'nsweb-byok-key';
export const RUNTIME_TAB_MODEL_ITEM = 'nsweb-byok-model';
export const RUNTIME_TAB_ROUTER_ITEM = 'nsweb-byok-router';

const EXACT_LOCAL_BYOK_KEYS = [RUNTIME_BYOK_STORE_KEY];
const EXACT_TAB_BYOK_KEYS = [
  RUNTIME_TAB_KEY_ITEM,
  RUNTIME_LOOSE_KEY_ITEM,
  RUNTIME_TAB_MODEL_ITEM,
  RUNTIME_TAB_ROUTER_ITEM,
];

function isByokLocalKey(key: string): boolean {
  return EXACT_LOCAL_BYOK_KEYS.includes(key) || /^nsweb-byok/i.test(key);
}

function isLoopbackHost(hostname: string): boolean {
  const clean = hostname.toLowerCase().replace(/\.$/, '');
  return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(clean);
}

/**
 * Normalizes any OpenAI-compatible base URL by trimming spaces, removing trailing slashes,
 * and stripping an accidental /chat/completions or /models suffix so the runtime never
 * builds double paths like /v1/chat/completions/chat/completions.
 */
export function normalizeOpenAiBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  return trimmed
    .replace(/\/+$/, '')
    .replace(/\/chat\/completions$/i, '')
    .replace(/\/models$/i, '')
    .replace(/\/+$/, '');
}

/**
 * Returns the matching built-in preset for a base URL, if any.
 */
export function findMatchingPreset(baseUrl: string): AiProviderPreset | null {
  const normalized = normalizeOpenAiBaseUrl(baseUrl).toLowerCase();
  if (!normalized) return null;
  return AI_PROVIDER_PRESETS.find((preset) => preset.baseUrl.toLowerCase() === normalized) ?? null;
}

/**
 * Detects a known provider preset from an API key prefix (longest prefix wins, matching runtime ui.js).
 * Never stores or logs the key itself.
 */
export function detectProviderPresetFromKey(apiKey: string): AiProviderPreset | null {
  const trimmed = (apiKey || '').trim();
  if (!trimmed) return null;
  let bestPreset: AiProviderPreset | null = null;
  let bestLength = 0;
  for (const preset of AI_PROVIDER_PRESETS) {
    for (const prefix of preset.keyPrefixes) {
      if (trimmed.startsWith(prefix) && prefix.length > bestLength) {
        bestPreset = preset;
        bestLength = prefix.length;
      }
    }
  }
  return bestPreset;
}

/**
 * Validates baseUrl and apiKey (allowing model to be blank yet) so visitors can
 * fetch available models from GET /models before selecting one.
 */
export function validateAiBaseAndKey(input: {
  baseUrl: string;
  apiKey: string;
}):
  | { ok: true; endpoint: { baseUrl: string; apiKey: string; origin: string; isLoopback: boolean } }
  | { ok: false; error: string } {
  const baseUrl = normalizeOpenAiBaseUrl(input.baseUrl || '');
  const apiKey = (input.apiKey || '').trim();

  if (!baseUrl) {
    return { ok: false, error: 'Enter an OpenAI-compatible base URL (for example https://api.openai.com/v1).' };
  }

  const urlCheck = validateHttpsUrl(baseUrl, { allowLoopback: true });
  if (!urlCheck.ok || !urlCheck.origin) {
    return { ok: false, error: urlCheck.error || 'Base URL must use HTTPS (or http:// on localhost).' };
  }

  const parsed = new URL(baseUrl);
  if (parsed.search || parsed.hash) {
    return { ok: false, error: 'Base URL must not contain query parameters (?...) or fragments (#...). Put the API key in the API key field instead.' };
  }
  const loopback = isLoopbackHost(parsed.hostname);

  if (!loopback && (!apiKey || apiKey === 'demo')) {
    return { ok: false, error: 'Enter an API key for this remote provider first, then click Load models.' };
  }

  return {
    ok: true,
    endpoint: {
      baseUrl,
      apiKey,
      origin: urlCheck.origin,
      isLoopback: loopback,
    },
  };
}

/**
 * Validates any custom OpenAI-compatible endpoint (base URL, model name, API key).
 * Allows HTTPS anywhere and HTTP only on loopback hosts (localhost, 127.0.0.1, [::1]).
 */
export function validateAiEndpointConfig(
  input: AiEndpointConfig
): { ok: true; config: ValidatedAiConfig } | { ok: false; error: string } {
  const baseAndKey = validateAiBaseAndKey({ baseUrl: input.baseUrl, apiKey: input.apiKey });
  if (!baseAndKey.ok) {
    return baseAndKey;
  }

  const model = (input.model || '').trim();
  if (!model) {
    return { ok: false, error: 'Select or enter a model name (for example gpt-4o-mini or gemini-2.5-flash).' };
  }
  if (model.length > 160 || /[\r\n]/.test(model)) {
    return { ok: false, error: 'Model name must be a single line under 160 characters.' };
  }

  return {
    ok: true,
    config: {
      ...baseAndKey.endpoint,
      model,
    },
  };
}

/**
 * Extracts unique model IDs from a provider /models response ({ data: [{ id }] } or { models: [...] }).
 */
export function extractModelIdsFromResponse(json: unknown): string[] {
  if (!json || typeof json !== 'object') return [];
  const obj = json as { data?: unknown; models?: unknown };
  const rows = Array.isArray(obj.data) ? obj.data : Array.isArray(obj.models) ? obj.models : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const rec = row as { id?: unknown; name?: unknown };
    const rawId = typeof rec.id === 'string' ? rec.id : typeof rec.name === 'string' ? rec.name : '';
    const cleaned = rawId.trim();
    if (!cleaned || cleaned.length > 160 || /[\r\n]/.test(cleaned) || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
    if (out.length >= 300) break;
  }
  return out;
}

/**
 * Builds a direct browser-to-provider GET /models connectivity probe request.
 * Uses credentials: 'omit' so no site cookies are sent and never routes through our server.
 */
export function buildModelsProbeRequest(config: {
  baseUrl: string;
  apiKey: string;
  origin: string;
}): {
  url: string;
  init: RequestInit;
} {
  const headers: Record<string, string> = {};
  if (config.apiKey) {
    headers.Authorization = `Bearer ${config.apiKey}`;
  }
  if (config.origin === 'https://api.anthropic.com') {
    headers['anthropic-dangerous-direct-browser-access'] = 'true';
    headers['anthropic-version'] = '2023-06-01';
  }
  return {
    url: `${config.baseUrl}/models`,
    init: {
      method: 'GET',
      credentials: 'omit',
      headers,
    },
  };
}

/**
 * Reads the currently saved runtime BYOK endpoint from sessionStorage/localStorage
 * (matching public/runtime/byok.js precedence).
 */
export function loadActiveAiSettings(
  defaultBaseUrl = 'https://api.otari.ai/api/v1',
  defaultModel = 'alibaba/qwen3.8-flash'
): AiEndpointConfig & { hasSavedSetup: boolean } {
  try {
    const tabRouter = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(RUNTIME_TAB_ROUTER_ITEM) : null;
    if (tabRouter !== null) {
      return {
        baseUrl: tabRouter || defaultBaseUrl,
        model: sessionStorage.getItem(RUNTIME_TAB_MODEL_ITEM) || defaultModel,
        apiKey: sessionStorage.getItem(RUNTIME_TAB_KEY_ITEM) || '',
        hasSavedSetup: true,
      };
    }

    const rawStore = typeof localStorage !== 'undefined' ? localStorage.getItem(RUNTIME_BYOK_STORE_KEY) : null;
    if (rawStore) {
      const parsed = JSON.parse(rawStore) as {
        selectedId?: string;
        profiles?: Array<{ id?: string; router?: string; model?: string; key?: string }>;
      };
      const selected = Array.isArray(parsed.profiles)
        ? parsed.profiles.find((p) => p.id === parsed.selectedId) || parsed.profiles[0]
        : null;
      if (selected) {
        return {
          baseUrl: selected.router || defaultBaseUrl,
          model: selected.model || defaultModel,
          apiKey: selected.key || '',
          hasSavedSetup: true,
        };
      }
    }
  } catch {
    // Storage unavailable; fall back to defaults.
  }

  return {
    baseUrl: defaultBaseUrl,
    model: defaultModel,
    apiKey: '',
    hasSavedSetup: false,
  };
}

/**
 * Writes the validated endpoint directly into the unmodified official runtime's BYOK store
 * so the browser sends requests straight to the chosen OpenAI-compatible provider.
 */
export async function saveAiSettingsToRuntime(config: ValidatedAiConfig): Promise<{
  ok: true;
  profileId: string;
}> {
  const profileName = deriveProviderLabel(config.baseUrl);
  const stableId = `nova_${config.origin.replace(/[^a-z0-9]/gi, '_')}`;

  // Prefer the official unmodified /runtime/byok.js module in the browser.
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    try {
      const byokUrl = new URL('/runtime/byok.js', window.location.href).href;
      const byokMod = (await import(/* @vite-ignore */ byokUrl)) as {
        upsertByokProfile: (
          profile: { id?: string; name: string; router: string; model: string; key: string },
          opts?: { select?: boolean }
        ) => { profile?: { id: string } | null };
        saveTabByokSetup: (setup: { router: string; model: string; key: string }) => void;
      };
      const res = byokMod.upsertByokProfile(
        { id: stableId, name: profileName, router: config.baseUrl, model: config.model, key: config.apiKey },
        { select: true }
      );
      byokMod.saveTabByokSetup({ router: config.baseUrl, model: config.model, key: config.apiKey });
      return { ok: true, profileId: res.profile?.id || stableId };
    } catch {
      // Fall back to direct storage writes using the exact same keys below.
    }
  }

  const now = new Date().toISOString();
  const profileId = stableId;
  let existingProfiles: Array<Record<string, unknown>> = [];
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(RUNTIME_BYOK_STORE_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw) as { profiles?: Array<Record<string, unknown>> };
      if (Array.isArray(parsed.profiles)) {
        existingProfiles = parsed.profiles.filter((p) => p && p.id !== profileId);
      }
    }
  } catch {
    existingProfiles = [];
  }

  const nextStore = {
    version: 1,
    selectedId: profileId,
    updatedAt: now,
    profiles: [
      {
        id: profileId,
        name: profileName,
        router: config.baseUrl,
        model: config.model,
        key: config.apiKey,
        runner: false,
        updatedAt: now,
      },
      ...existingProfiles,
    ].slice(0, 12),
  };

  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(RUNTIME_BYOK_STORE_KEY, JSON.stringify(nextStore));
  }
  if (typeof sessionStorage !== 'undefined') {
    if (config.apiKey) {
      sessionStorage.setItem(RUNTIME_TAB_KEY_ITEM, config.apiKey);
      sessionStorage.setItem(RUNTIME_LOOSE_KEY_ITEM, config.apiKey);
    } else {
      sessionStorage.removeItem(RUNTIME_TAB_KEY_ITEM);
      sessionStorage.removeItem(RUNTIME_LOOSE_KEY_ITEM);
    }
    sessionStorage.setItem(RUNTIME_TAB_MODEL_ITEM, config.model);
    sessionStorage.setItem(RUNTIME_TAB_ROUTER_ITEM, config.baseUrl);
  }

  return { ok: true, profileId };
}

/**
 * Lists exact BYOK storage key names currently present in this browser (never values).
 */
export function getStoredAiKeyNames(): string[] {
  const names: string[] = [];
  try {
    if (typeof localStorage !== 'undefined') {
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (key && isByokLocalKey(key)) names.push(key);
      }
      if (localStorage.getItem(RUNTIME_BYOK_STORE_KEY) !== null && !names.includes(RUNTIME_BYOK_STORE_KEY)) {
        names.push(RUNTIME_BYOK_STORE_KEY);
      }
    }
  } catch {
    // ignore storage errors
  }
  try {
    if (typeof sessionStorage !== 'undefined') {
      for (const key of EXACT_TAB_BYOK_KEYS) {
        if (sessionStorage.getItem(key) !== null) names.push(key);
      }
    }
  } catch {
    // ignore storage errors
  }
  try {
    if (typeof document !== 'undefined' && typeof document.cookie === 'string') {
      const hasCookie = document.cookie.split('; ').some((c) => c.startsWith(`${RUNTIME_BYOK_COOKIE_NAME}=`));
      if (hasCookie) names.push(RUNTIME_BYOK_COOKIE_NAME);
    }
  } catch {
    // ignore cookie errors
  }
  return names;
}

/**
 * Clears all stored runtime BYOK keys from localStorage, sessionStorage,
 * and expires the runtime's loopback-only BYOK cookie so deleted keys cannot reload.
 */
export function clearAllAiSettingsFromRuntime(): number {
  let removed = 0;
  try {
    if (typeof localStorage !== 'undefined') {
      const toRemove = new Set<string>(EXACT_LOCAL_BYOK_KEYS);
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (key && isByokLocalKey(key)) {
          toRemove.add(key);
        }
      }
      for (const key of toRemove) {
        if (localStorage.getItem(key) !== null) {
          localStorage.removeItem(key);
          removed += 1;
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  try {
    if (typeof sessionStorage !== 'undefined') {
      for (const key of EXACT_TAB_BYOK_KEYS) {
        if (sessionStorage.getItem(key) !== null) {
          sessionStorage.removeItem(key);
          removed += 1;
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  try {
    if (typeof document !== 'undefined' && typeof document.cookie === 'string') {
      const prefix = `${RUNTIME_BYOK_COOKIE_NAME}=`;
      const hasCookie = document.cookie.split('; ').some((c) => c.startsWith(prefix));
      const secure = typeof location !== 'undefined' && location.protocol === 'https:' ? '; Secure' : '';
      document.cookie = `${RUNTIME_BYOK_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
      if (hasCookie) removed += 1;
    }
  } catch {
    // ignore cookie errors
  }
  return removed;
}

export function deriveProviderLabel(baseUrl: string): string {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase().replace(/\.$/, '');
    if (host === 'generativelanguage.googleapis.com') return 'Google AI Studio';
    if (host === 'integrate.api.nvidia.com' || host.endsWith('.nvidia.com')) return 'NVIDIA NIM';
    if (host.includes('openrouter')) return 'OpenRouter';
    if (host.includes('groq.com')) return 'Groq';
    if (host.includes('anthropic.com')) return 'Anthropic';
    if (host.includes('mistral.ai')) return 'Mistral AI';
    if (host.includes('together.xyz') || host.includes('together.ai')) return 'Together AI';
    if (host.includes('deepseek.com')) return 'DeepSeek';
    if (host === 'api.x.ai' || host.endsWith('.x.ai')) return 'xAI';
    if (host.includes('perplexity.ai')) return 'Perplexity';
    if (host.includes('fireworks.ai')) return 'Fireworks AI';
    if (host.includes('openai')) return 'OpenAI';
    if (host === 'eu.api.otari.ai') return 'Otari (EU)';
    if (host.includes('otari')) return 'Otari';
    if (isLoopbackHost(host)) return 'Local LLM';
    return host.slice(0, 40);
  } catch {
    return 'Custom OpenAI-Compatible';
  }
}

export function formatSafeProviderError(err: unknown, apiKey: string): string {
  const raw = err instanceof Error ? err.message : 'Connection failed.';
  const scrubbed = apiKey ? raw.split(apiKey).join('[REDACTED]') : raw;
  return redactSecrets(scrubbed);
}
