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
  baseUrl: string;
  model: string;
  keyOptional: boolean;
  hint: string;
}

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: 'otari',
    label: 'Otari (default)',
    baseUrl: 'https://api.otari.ai/api/v1',
    model: 'alibaba/qwen3.8-flash',
    keyOptional: false,
    hint: 'Published default OpenAI-compatible router.',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini',
    keyOptional: false,
    hint: 'Supports hundreds of models with browser CORS.',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    keyOptional: false,
    hint: 'Direct OpenAI API endpoint.',
  },
  {
    id: 'ollama',
    label: 'Ollama (Local)',
    baseUrl: 'http://localhost:11434/v1',
    model: 'llama3.2',
    keyOptional: true,
    hint: 'Local machine only; API key optional.',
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
 * Validates any custom OpenAI-compatible endpoint (base URL, model name, API key).
 * Allows HTTPS anywhere and HTTP only on loopback hosts (localhost, 127.0.0.1, [::1]).
 */
export function validateAiEndpointConfig(
  input: AiEndpointConfig
): { ok: true; config: ValidatedAiConfig } | { ok: false; error: string } {
  const baseUrl = normalizeOpenAiBaseUrl(input.baseUrl || '');
  const model = (input.model || '').trim();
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

  if (!model) {
    return { ok: false, error: 'Enter a model name (for example gpt-4o-mini or alibaba/qwen3.8-flash).' };
  }
  if (model.length > 160 || /[\r\n]/.test(model)) {
    return { ok: false, error: 'Model name must be a single line under 160 characters.' };
  }

  if (!loopback && (!apiKey || apiKey === 'demo')) {
    return { ok: false, error: 'Enter an API key for this remote provider. It stays in your browser and goes straight to that provider.' };
  }

  return {
    ok: true,
    config: {
      baseUrl,
      model,
      apiKey,
      origin: urlCheck.origin,
      isLoopback: loopback,
    },
  };
}

/**
 * Builds a direct browser-to-provider GET /models connectivity probe request.
 * Uses credentials: 'omit' so no site cookies are sent and never routes through our server.
 */
export function buildModelsProbeRequest(config: ValidatedAiConfig): {
  url: string;
  init: RequestInit;
} {
  const headers: Record<string, string> = {};
  if (config.apiKey) {
    headers.Authorization = `Bearer ${config.apiKey}`;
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

  // Prefer the official unmodified /runtime/byok.js module in the browser.
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    try {
      const byokUrl = new URL('/runtime/byok.js', window.location.href).href;
      const byokMod = (await import(/* @vite-ignore */ byokUrl)) as {
        upsertByokProfile: (
          profile: { name: string; router: string; model: string; key: string },
          opts?: { select?: boolean }
        ) => { profile?: { id: string } | null };
        saveTabByokSetup: (setup: { router: string; model: string; key: string }) => void;
      };
      const res = byokMod.upsertByokProfile(
        { name: profileName, router: config.baseUrl, model: config.model, key: config.apiKey },
        { select: true }
      );
      byokMod.saveTabByokSetup({ router: config.baseUrl, model: config.model, key: config.apiKey });
      return { ok: true, profileId: res.profile?.id || 'custom' };
    } catch {
      // Fall back to direct storage writes using the exact same keys below.
    }
  }

  const now = new Date().toISOString();
  const profileId = `custom_${config.origin.replace(/[^a-z0-9]/gi, '_')}`;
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
    const host = new URL(baseUrl).hostname.toLowerCase();
    if (host.includes('openrouter')) return 'OpenRouter';
    if (host.includes('openai')) return 'OpenAI';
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
