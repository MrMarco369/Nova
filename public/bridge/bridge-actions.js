/**
 * Actions shared by Project Nova with other Open Agentic Web sites via its action bridge.
 * Strictly read-only public dataset queries with no DOM access and no private context.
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
    if (rule.type === "string" && typeof val !== "string") return { ok: false, reason: `${key} must be a string.` };
    if (rule.type === "boolean" && typeof val !== "boolean") return { ok: false, reason: `${key} must be a boolean.` };
    if (rule.type === "integer") {
      if (typeof val !== "number" || !Number.isInteger(val)) return { ok: false, reason: `${key} must be an integer.` };
      if (Number.isFinite(rule.minimum) && val < rule.minimum) return { ok: false, reason: `${key} must be >= ${rule.minimum}.` };
      if (Number.isFinite(rule.maximum) && val > rule.maximum) return { ok: false, reason: `${key} must be <= ${rule.maximum}.` };
    }
  }
  return { ok: true, value: input };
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
    name: "get_registry_overview",
    description:
      "Read summary statistics, source commit metadata, and category counts from Project Nova's copy of the public Open Agentic Web registry. Changes nothing.",
    effect: "read",
    availability: "bridge",
    callerOrigins: EVERY_SITE,
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: async () => {
      const registry = await getRegistry();
      return {
        ok: true,
        source: registry.source,
        stats: registry.stats,
      };
    },
  });

  registerValidated(actions, {
    name: "search_registry",
    description:
      "Search Project Nova's public copy of the 218-site Open Agentic Web registry by query, category, or peer-callable hint. Changes nothing.",
    effect: "read",
    availability: "bridge",
    callerOrigins: EVERY_SITE,
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        category: { type: "string" },
        callableByPeersOnly: { type: "boolean" },
        limit: { type: "integer", minimum: 1, maximum: 20 },
      },
      additionalProperties: false,
    },
    execute: async (args) => {
      const registry = await getRegistry();
      const query = typeof args.query === "string" ? args.query.trim().toLowerCase() : "";
      const category = typeof args.category === "string" ? args.category.trim().toLowerCase() : "";
      const limit = Math.min(Math.max(Number.isInteger(args.limit) ? args.limit : 8, 1), 20);
      let matches = registry.entries;
      if (query) {
        matches = matches.filter(
          (e) =>
            e.name.toLowerCase().includes(query) ||
            e.description.toLowerCase().includes(query) ||
            e.url.toLowerCase().includes(query)
        );
      }
      if (category && category !== "all") {
        matches = matches.filter((e) => e.category.toLowerCase() === category);
      }
      if (args.callableByPeersOnly === true) {
        matches = matches.filter((e) => e.callableByPeersHint);
      }
      return {
        ok: true,
        source: registry.source,
        totalMatched: matches.length,
        entries: matches.slice(0, limit),
      };
    },
  });

  registerValidated(actions, {
    name: "inspect_registry_entry",
    description: "Read public registry metadata for one listed agentic website by id, name, or URL. Changes nothing.",
    effect: "read",
    availability: "bridge",
    callerOrigins: EVERY_SITE,
    inputSchema: {
      type: "object",
      properties: {
        identifier: { type: "string" },
      },
      required: ["identifier"],
      additionalProperties: false,
    },
    execute: async (args) => {
      if (!args.identifier.trim()) return { ok: false, reason: "identifier must be a non-empty string." };
      const registry = await getRegistry();
      const found = findEntry(registry.entries, args.identifier);
      if (!found) return { ok: false, reason: `No registry entry matched "${args.identifier}".` };
      return { ok: true, source: registry.source, entry: found };
    },
  });
}
