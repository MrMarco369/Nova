/**
 * Actions shared by Project Nova with other Open Agentic Web sites via its action bridge.
 * Strictly read-only public registry queries (search_registry and compare_sites ONLY).
 * save_report and delete_report are NEVER exposed through the bridge.
 */

const REGISTRY_URL = new URL("../data/agentic_registry.json", import.meta.url).href;
const EVERY_SITE = ["*"];
let cachedRegistry = null;

async function getRegistry() {
  if (cachedRegistry) return cachedRegistry;
  const response = await fetch(REGISTRY_URL);
  if (!response.ok) {
    throw new Error(`Registry dataset answered HTTP ${response.status}.`);
  }
  const data = await response.json();
  if (!data || !Array.isArray(data.entries)) {
    throw new Error("Registry dataset schema is invalid.");
  }
  cachedRegistry = data;
  return data;
}

function findEntry(entries, identifier) {
  if (typeof identifier !== "string" || !identifier.trim()) return null;
  const needle = identifier.trim().toLowerCase();
  return (
    entries.find((e) => e.id.toLowerCase() === needle) ||
    entries.find((e) => e.url.toLowerCase() === needle) ||
    entries.find((e) => e.name.toLowerCase() === needle) ||
    entries.find((e) => e.name.toLowerCase().includes(needle)) ||
    null
  );
}

const UNSAFE_KEYS = new Set(["__proto__", "prototype", "constructor"]);

function validateBridgeArgs(schema, args) {
  const input = args === undefined || args === null ? {} : args;
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, reason: "Arguments must be a JSON object." };
  }
  const props = schema.properties || {};
  for (const reqKey of schema.required || []) {
    if (!Object.hasOwn(input, reqKey)) return { ok: false, reason: `Missing required field: ${reqKey}.` };
  }
  for (const [key, val] of Object.entries(input)) {
    if (UNSAFE_KEYS.has(key)) return { ok: false, reason: `Unsafe field name rejected: ${key}.` };
    if (!Object.hasOwn(props, key)) {
      if (schema.additionalProperties === false) return { ok: false, reason: `Unexpected field rejected: ${key}.` };
      continue;
    }
    const rule = props[key];
    if (rule.type === "string") {
      if (typeof val !== "string") return { ok: false, reason: `${key} must be a string.` };
      if (Number.isFinite(rule.maxLength) && val.length > rule.maxLength) {
        return { ok: false, reason: `${key} must be at most ${rule.maxLength} character(s).` };
      }
    }
    if (rule.type === "boolean" && typeof val !== "boolean") return { ok: false, reason: `${key} must be a boolean.` };
    if (rule.type === "integer") {
      if (typeof val !== "number" || !Number.isInteger(val)) return { ok: false, reason: `${key} must be an integer.` };
      if (Number.isFinite(rule.minimum) && val < rule.minimum) return { ok: false, reason: `${key} must be >= ${rule.minimum}.` };
      if (Number.isFinite(rule.maximum) && val > rule.maximum) return { ok: false, reason: `${key} must be <= ${rule.maximum}.` };
    }
    if (rule.type === "array") {
      if (!Array.isArray(val)) return { ok: false, reason: `${key} must be an array.` };
      if (Number.isFinite(rule.minItems) && val.length < rule.minItems) return { ok: false, reason: `${key} requires at least ${rule.minItems} items.` };
      if (Number.isFinite(rule.maxItems) && val.length > rule.maxItems) return { ok: false, reason: `${key} allows at most ${rule.maxItems} items.` };
      if (rule.items?.type === "string") {
        const maxLen = Number.isFinite(rule.items.maxLength) ? rule.items.maxLength : 300;
        if (val.some((item) => typeof item !== "string" || !item.trim() || item.length > maxLen)) {
          return { ok: false, reason: `${key} items must be non-empty strings of at most ${maxLen} characters.` };
        }
      }
    }
  }
  return { ok: true, value: input };
}

function projectPublicEntry(e) {
  return {
    id: e.id,
    name: e.name,
    url: e.url,
    origin: e.origin,
    author: e.author,
    category: e.category,
    description: e.description,
    callableByPeersHint: e.callableByPeersHint,
    noKeyOrLocalHint: e.noKeyOrLocalHint,
    networkUrl: e.networkUrl,
  };
}

function registerValidated(actions, def) {
  const originalExecute = def.execute;
  actions.register({
    ...def,
    execute: async (rawArgs = {}) => {
      const check = validateBridgeArgs(def.inputSchema, rawArgs);
      if (!check.ok) return { ok: false, reason: check.reason };
      return originalExecute(check.value);
    },
  });
}

export function registerActions(actions) {
  registerValidated(actions, {
    name: "search_registry",
    description:
      "Search Project Nova's public copy of the 218-site Open Agentic Web registry by query, category, no-key hint, or peer-callable hint. Changes nothing.",
    effect: "read",
    availability: "bridge",
    callerOrigins: EVERY_SITE,
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", maxLength: 200 },
        category: { type: "string", maxLength: 100 },
        noKeyOnly: { type: "boolean" },
        peerCallableOnly: { type: "boolean" },
        limit: { type: "integer", minimum: 1, maximum: 20 },
      },
      additionalProperties: false,
    },
    execute: async (args) => {
      const registry = await getRegistry();
      const query = typeof args.query === "string" ? args.query.trim().toLowerCase() : "";
      const category = typeof args.category === "string" ? args.category.trim().toLowerCase() : "";
      const limit = Math.min(Math.max(Number.isInteger(args.limit) ? args.limit : 3, 1), 20);
      let matches = registry.entries;
      if (category && category !== "all") {
        matches = matches.filter((e) => e.category.toLowerCase() === category);
      }
      if (args.noKeyOnly === true) {
        matches = matches.filter((e) => e.noKeyOrLocalHint === true);
      }
      if (args.peerCallableOnly === true) {
        matches = matches.filter((e) => e.callableByPeersHint === true);
      }
      if (query) {
        const words = query.split(/\s+/).filter(Boolean).slice(0, 20);
        matches = matches.filter((e) => {
          const hay = `${e.name} ${e.description} ${e.url} ${e.category}`.toLowerCase();
          return words.every((w) => hay.includes(w));
        });
      }
      return {
        ok: true,
        source: registry.source,
        totalMatched: matches.length,
        entries: matches.slice(0, limit).map(projectPublicEntry),
      };
    },
  });

  registerValidated(actions, {
    name: "compare_sites",
    description:
      "Compare 2 to 3 public Open Agentic Web registry entries side by side. Read-only; changes nothing.",
    effect: "read",
    availability: "bridge",
    callerOrigins: EVERY_SITE,
    inputSchema: {
      type: "object",
      properties: {
        identifiers: {
          type: "array",
          minItems: 2,
          maxItems: 3,
          items: { type: "string", maxLength: 300 },
        },
      },
      required: ["identifiers"],
      additionalProperties: false,
    },
    execute: async (args) => {
      const registry = await getRegistry();
      const matched = [];
      const missing = [];
      const seen = new Set();
      for (const rawId of args.identifiers) {
        const found = findEntry(registry.entries, rawId);
        if (!found) {
          missing.push(rawId);
        } else if (!seen.has(found.id)) {
          seen.add(found.id);
          matched.push(projectPublicEntry(found));
        }
      }
      if (matched.length < 2) {
        return { ok: false, reason: "Need at least 2 matching registry sites to compare." };
      }
      return { ok: true, source: registry.source, sites: matched, missing };
    },
  });
}
