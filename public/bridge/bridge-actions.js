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

export function registerActions(actions) {
  actions.register({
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

  actions.register({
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
    execute: async (args = {}) => {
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

  actions.register({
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
    execute: async (args = {}) => {
      const registry = await getRegistry();
      const found = findEntry(registry.entries, args.identifier);
      if (!found) return { ok: false, reason: `No registry entry matched "${args.identifier}".` };
      return { ok: true, source: registry.source, entry: found };
    },
  });
}
