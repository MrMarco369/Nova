/**
 * Project Nova local website actions module for the official Open Agentic Web browser runtime.
 *
 * Wraps the deterministic public registry dataset (public/data/agentic_registry.json)
 * and origin-scoped workspace brief storage (localStorage key: nova_workspace_v1).
 *
 * Effect classifications:
 * - read:         No state change.
 * - write:        Reversible workspace mutation (brief creation, note edit, pin toggle).
 * - irreversible: Destructive removal requiring explicit runtime confirmation + read-only precheck.
 */

const REGISTRY_URL = new URL("./data/agentic_registry.json", import.meta.url).href;
const STORAGE_KEY = "nova_workspace_v1";
const EVENT_NAME = "nova:workspace-updated";

let cachedRegistry = null;

function createEmptyWorkspace() {
  return {
    version: 1,
    pinnedIds: [],
    briefs: [],
    updatedAt: null,
  };
}

function loadWorkspace() {
  try {
    if (typeof localStorage === "undefined") return createEmptyWorkspace();
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyWorkspace();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return createEmptyWorkspace();
    return {
      version: Number.isInteger(parsed.version) ? parsed.version : 1,
      pinnedIds: Array.isArray(parsed.pinnedIds) ? parsed.pinnedIds.filter((x) => typeof x === "string") : [],
      briefs: Array.isArray(parsed.briefs) ? parsed.briefs : [],
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : null,
    };
  } catch {
    return createEmptyWorkspace();
  }
}

function saveWorkspace(next) {
  const updated = {
    ...next,
    version: (Number.isInteger(next.version) ? next.version : 0) + 1,
    updatedAt: new Date().toISOString(),
  };
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: updated }));
    }
  } catch {
    // Storage quota or private browsing; caller still receives updated state metadata.
  }
  return updated;
}

async function getRegistry() {
  if (cachedRegistry) return cachedRegistry;
  const response = await fetch(REGISTRY_URL);
  if (!response.ok) {
    throw new Error(`Registry dataset returned HTTP ${response.status}`);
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
    entries.find((e) => e.url.toLowerCase() === needle || e.url.toLowerCase().replace(/\/$/, "") === needle.replace(/\/$/, "")) ||
    entries.find((e) => e.name.toLowerCase() === needle) ||
    entries.find((e) => e.networkUrl && e.networkUrl.toLowerCase() === needle) ||
    entries.find((e) => e.name.toLowerCase().includes(needle)) ||
    null
  );
}

function makeSourceMeta(registry) {
  return {
    repository: registry.source.repository,
    file: registry.source.file,
    commit: registry.source.commit,
    profile: registry.source.profile,
  };
}

function makeBriefId() {
  return `brief_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export const NovaSiteStore = {
  STORAGE_KEY,
  EVENT_NAME,
  loadWorkspace,
  saveWorkspace,
  getRegistry,
};

export function registerActions(actions) {
  actions.register({
    name: "get_registry_overview",
    description:
      "Read summary statistics, source commit metadata, and category breakdown for the official 218-site Open Agentic Web public registry. Changes nothing.",
    effect: "read",
    availability: "local-only",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: async () => {
      try {
        const registry = await getRegistry();
        return {
          ok: true,
          source: makeSourceMeta(registry),
          stats: registry.stats,
          note: "Hints are derived deterministically from published directory descriptions and do not prove live uptime or Stage 1 conformance.",
        };
      } catch (err) {
        return { ok: false, reason: err instanceof Error ? err.message : "Unable to load registry dataset." };
      }
    },
  });

  actions.register({
    name: "search_registry",
    description:
      "Search and filter the official Open Agentic Web registry dataset by text query, category, peer-callable hint, or local/no-key hint. Changes nothing.",
    effect: "read",
    availability: "local-only",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Keywords matching name, description, author, or URL." },
        category: { type: "string", description: "Exact category name such as 'Trust & Security' or 'Discovery & Search'." },
        callableByPeersOnly: { type: "boolean", description: "If true, return only entries whose descriptions indicate peer-callable bridges." },
        noKeyOrLocalOnly: { type: "boolean", description: "If true, return only entries mentioning browser-local or no-key operation." },
        limit: { type: "integer", minimum: 1, maximum: 25, description: "Maximum number of results to return (default 10)." },
      },
      additionalProperties: false,
    },
    execute: async (args = {}) => {
      try {
        const registry = await getRegistry();
        const query = typeof args.query === "string" ? args.query.trim().toLowerCase() : "";
        const category = typeof args.category === "string" ? args.category.trim().toLowerCase() : "";
        const limit = Math.min(Math.max(Number.isInteger(args.limit) ? args.limit : 10, 1), 25);

        let matches = registry.entries;
        if (query) {
          matches = matches.filter(
            (e) =>
              e.name.toLowerCase().includes(query) ||
              e.description.toLowerCase().includes(query) ||
              e.author.toLowerCase().includes(query) ||
              e.url.toLowerCase().includes(query)
          );
        }
        if (category && category !== "all") {
          matches = matches.filter((e) => e.category.toLowerCase() === category);
        }
        if (args.callableByPeersOnly === true) {
          matches = matches.filter((e) => e.callableByPeersHint);
        }
        if (args.noKeyOrLocalOnly === true) {
          matches = matches.filter((e) => e.noKeyOrLocalHint);
        }

        return {
          ok: true,
          source: makeSourceMeta(registry),
          totalMatched: matches.length,
          returned: Math.min(matches.length, limit),
          entries: matches.slice(0, limit).map((e) => ({
            id: e.id,
            name: e.name,
            origin: e.origin,
            url: e.url,
            networkUrl: e.networkUrl,
            category: e.category,
            author: e.author,
            callableByPeersHint: e.callableByPeersHint,
            noKeyOrLocalHint: e.noKeyOrLocalHint,
            description: e.description.slice(0, 220),
          })),
        };
      } catch (err) {
        return { ok: false, reason: err instanceof Error ? err.message : "Failed to search registry." };
      }
    },
  });

  actions.register({
    name: "inspect_registry_entry",
    description:
      "Read full grounded metadata for one site from the official Open Agentic Web registry by exact id, name, URL, or network URL. Changes nothing.",
    effect: "read",
    availability: "local-only",
    inputSchema: {
      type: "object",
      properties: {
        identifier: { type: "string", description: "Registry entry id, site name, site URL, or network JSON URL." },
      },
      required: ["identifier"],
      additionalProperties: false,
    },
    execute: async (args = {}) => {
      if (typeof args.identifier !== "string" || !args.identifier.trim()) {
        return { ok: false, reason: "identifier must be a non-empty string." };
      }
      try {
        const registry = await getRegistry();
        const found = findEntry(registry.entries, args.identifier);
        if (!found) {
          return {
            ok: false,
            reason: `No registry entry matched "${args.identifier.trim()}".`,
            source: makeSourceMeta(registry),
          };
        }
        const ws = loadWorkspace();
        return {
          ok: true,
          source: makeSourceMeta(registry),
          entry: found,
          isPinned: ws.pinnedIds.includes(found.id),
          verificationCaveat:
            "Directory listing metadata is publisher-submitted. Live CORS, uptime, and Stage 1 conformance must be checked independently.",
        };
      } catch (err) {
        return { ok: false, reason: err instanceof Error ? err.message : "Failed to inspect entry." };
      }
    },
  });

  actions.register({
    name: "compare_registry_entries",
    description:
      "Compare 2 to 4 registry entries side-by-side using deterministic fields from the official dataset. Never invents prices or scores. Changes nothing.",
    effect: "read",
    availability: "local-only",
    inputSchema: {
      type: "object",
      properties: {
        identifiers: {
          type: "array",
          items: { type: "string" },
          minItems: 2,
          maxItems: 4,
          description: "List of 2 to 4 site ids, names, or URLs to compare.",
        },
      },
      required: ["identifiers"],
      additionalProperties: false,
    },
    execute: async (args = {}) => {
      if (!Array.isArray(args.identifiers) || args.identifiers.length < 2 || args.identifiers.length > 4) {
        return { ok: false, reason: "Provide between 2 and 4 entry identifiers to compare." };
      }
      try {
        const registry = await getRegistry();
        const resolved = [];
        const missing = [];
        for (const id of args.identifiers) {
          const entry = findEntry(registry.entries, String(id));
          if (entry) resolved.push(entry);
          else missing.push(String(id));
        }
        if (resolved.length < 2) {
          return { ok: false, reason: "Fewer than 2 entries matched in the registry.", missing };
        }
        return {
          ok: true,
          source: makeSourceMeta(registry),
          missing,
          comparison: resolved.map((e) => ({
            id: e.id,
            name: e.name,
            origin: e.origin,
            category: e.category,
            author: e.author,
            hasNetworkLink: Boolean(e.networkUrl),
            callableByPeersHint: e.callableByPeersHint,
            noKeyOrLocalHint: e.noKeyOrLocalHint,
            descriptionLengthChars: e.description.length,
            description: e.description,
          })),
          limitations:
            "Comparison covers public registry fields only. Pricing, SLA, throughput, and live conformance are not present in this dataset.",
        };
      } catch (err) {
        return { ok: false, reason: err instanceof Error ? err.message : "Failed to compare entries." };
      }
    },
  });

  actions.register({
    name: "get_workspace_briefs",
    description:
      "Read the visitor's locally saved research briefs, pinned registry entry ids, and current workspace version counter. Changes nothing.",
    effect: "read",
    availability: "local-only",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: async () => {
      const ws = loadWorkspace();
      return {
        ok: true,
        storageScope: "browser-localStorage",
        version: ws.version,
        updatedAt: ws.updatedAt,
        pinnedIds: ws.pinnedIds,
        briefCount: ws.briefs.length,
        briefs: ws.briefs,
      };
    },
  });

  actions.register({
    name: "save_research_brief",
    description:
      "Save a structured, evidence-backed research brief locally in the browser workspace. Verifies every cited registry id exists before saving. Reversible write.",
    effect: "write",
    availability: "local-only",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Concise brief title." },
        summary: { type: "string", description: "Evidence-backed summary grounded in tool outputs." },
        citedIds: {
          type: "array",
          items: { type: "string" },
          description: "Exact registry entry ids or names referenced as evidence.",
        },
        limitations: { type: "string", description: "Missing information or verification caveats." },
      },
      required: ["title", "summary", "citedIds"],
      additionalProperties: false,
    },
    execute: async (args = {}) => {
      const title = typeof args.title === "string" ? args.title.trim() : "";
      const summary = typeof args.summary === "string" ? args.summary.trim() : "";
      if (!title || !summary) {
        return { ok: false, reason: "title and summary are required." };
      }
      if (!Array.isArray(args.citedIds) || args.citedIds.length === 0) {
        return { ok: false, reason: "At least one cited registry entry id or name is required." };
      }
      try {
        const registry = await getRegistry();
        const verifiedCitations = [];
        const invalidCitations = [];
        for (const rawId of args.citedIds) {
          const found = findEntry(registry.entries, String(rawId));
          if (found) {
            if (!verifiedCitations.some((c) => c.id === found.id)) {
              verifiedCitations.push({ id: found.id, name: found.name, url: found.url });
            }
          } else {
            invalidCitations.push(String(rawId));
          }
        }
        if (invalidCitations.length > 0) {
          return {
            ok: false,
            reason: `Rejected unsupported citation(s): ${invalidCitations.join(", ")}. Cite only verified registry entries.`,
          };
        }

        const ws = loadWorkspace();
        const brief = {
          id: makeBriefId(),
          title: title.slice(0, 120),
          summary: summary.slice(0, 1500),
          limitations: typeof args.limitations === "string" ? args.limitations.trim().slice(0, 500) : "Derived from static public registry metadata; live runtime checks not implied.",
          citations: verifiedCitations,
          sourceCommit: registry.source.commit,
          note: "",
          createdAt: new Date().toISOString(),
        };
        const updated = saveWorkspace({ ...ws, briefs: [brief, ...ws.briefs] });
        return {
          ok: true,
          receipt: { action: "save_research_brief", briefId: brief.id, workspaceVersion: updated.version },
          brief,
        };
      } catch (err) {
        return { ok: false, reason: err instanceof Error ? err.message : "Failed to save research brief." };
      }
    },
  });

  actions.register({
    name: "update_brief_note",
    description: "Add or update an analyst note on an existing saved research brief in local browser storage. Reversible write.",
    effect: "write",
    availability: "local-only",
    inputSchema: {
      type: "object",
      properties: {
        briefId: { type: "string", description: "Id of the saved research brief." },
        note: { type: "string", description: "Plain text analyst note." },
      },
      required: ["briefId", "note"],
      additionalProperties: false,
    },
    execute: async (args = {}) => {
      const ws = loadWorkspace();
      const idx = ws.briefs.findIndex((b) => b.id === args.briefId);
      if (idx === -1) {
        return { ok: false, reason: `Brief "${args.briefId}" was not found.` };
      }
      const briefs = [...ws.briefs];
      briefs[idx] = { ...briefs[idx], note: String(args.note ?? "").trim().slice(0, 800) };
      const updated = saveWorkspace({ ...ws, briefs });
      return {
        ok: true,
        receipt: { action: "update_brief_note", briefId: args.briefId, workspaceVersion: updated.version },
        brief: briefs[idx],
      };
    },
  });

  actions.register({
    name: "pin_registry_entry",
    description: "Pin or unpin a verified registry site in the local workspace shortlist. Reversible write.",
    effect: "write",
    availability: "local-only",
    inputSchema: {
      type: "object",
      properties: {
        identifier: { type: "string", description: "Registry entry id, name, or URL." },
        pinned: { type: "boolean", description: "true to pin, false to unpin." },
      },
      required: ["identifier", "pinned"],
      additionalProperties: false,
    },
    execute: async (args = {}) => {
      try {
        const registry = await getRegistry();
        const found = findEntry(registry.entries, args.identifier);
        if (!found) {
          return { ok: false, reason: `No registry entry matched "${args.identifier}".` };
        }
        const ws = loadWorkspace();
        const exists = ws.pinnedIds.includes(found.id);
        let pinnedIds = ws.pinnedIds;
        if (args.pinned === true && !exists) pinnedIds = [found.id, ...ws.pinnedIds];
        if (args.pinned === false && exists) pinnedIds = ws.pinnedIds.filter((id) => id !== found.id);
        const updated = saveWorkspace({ ...ws, pinnedIds });
        return {
          ok: true,
          receipt: { action: "pin_registry_entry", entryId: found.id, pinned: Boolean(args.pinned), workspaceVersion: updated.version },
          entryName: found.name,
          pinnedCount: updated.pinnedIds.length,
        };
      } catch (err) {
        return { ok: false, reason: err instanceof Error ? err.message : "Failed to update pin." };
      }
    },
  });

  actions.register({
    name: "remove_research_brief",
    description: "Permanently delete a single saved research brief from local browser storage. Requires explicit visitor confirmation.",
    effect: "irreversible",
    availability: "local-only",
    inputSchema: {
      type: "object",
      properties: {
        briefId: { type: "string", description: "Id of the saved research brief to delete." },
        expectedVersion: { type: "integer", description: "Optional workspace version counter from get_workspace_briefs." },
      },
      required: ["briefId"],
      additionalProperties: false,
    },
    execute: async (args = {}) => {
      const ws = loadWorkspace();
      if (Number.isInteger(args.expectedVersion) && args.expectedVersion !== ws.version) {
        return { ok: false, reason: `Workspace version mismatch (expected ${args.expectedVersion}, current ${ws.version}). Reload briefs first.` };
      }
      const target = ws.briefs.find((b) => b.id === args.briefId);
      if (!target) {
        return { ok: false, reason: `Brief "${args.briefId}" does not exist.` };
      }
      const updated = saveWorkspace({
        ...ws,
        briefs: ws.briefs.filter((b) => b.id !== args.briefId),
      });
      return {
        ok: true,
        receipt: { action: "remove_research_brief", deletedBriefId: target.id, deletedTitle: target.title, workspaceVersion: updated.version },
        remainingBriefs: updated.briefs.length,
      };
    },
  });

  actions.register({
    name: "clear_saved_briefs",
    description: "Permanently delete all saved research briefs from local browser storage. Requires explicit visitor confirmation.",
    effect: "irreversible",
    availability: "local-only",
    inputSchema: {
      type: "object",
      properties: {
        expectedVersion: { type: "integer", description: "Optional workspace version counter guard." },
      },
      additionalProperties: false,
    },
    execute: async (args = {}) => {
      const ws = loadWorkspace();
      if (Number.isInteger(args.expectedVersion) && args.expectedVersion !== ws.version) {
        return { ok: false, reason: `Workspace version mismatch (expected ${args.expectedVersion}, current ${ws.version}). Reload briefs first.` };
      }
      if (ws.briefs.length === 0) {
        return { ok: false, reason: "There are no saved research briefs to clear." };
      }
      const count = ws.briefs.length;
      const updated = saveWorkspace({ ...ws, briefs: [] });
      return {
        ok: true,
        receipt: { action: "clear_saved_briefs", deletedCount: count, workspaceVersion: updated.version },
      };
    },
  });
}

export function reviewIrreversiblePrecheck(actionName, args = {}) {
  const ws = loadWorkspace();
  if (actionName === "remove_research_brief") {
    if (Number.isInteger(args.expectedVersion) && args.expectedVersion !== ws.version) {
      return { refusal: `Workspace changed (expected v${args.expectedVersion}, current v${ws.version}). Please retry.` };
    }
    const brief = ws.briefs.find((b) => b.id === args.briefId);
    if (!brief) {
      return { refusal: `Brief "${args.briefId}" was not found.` };
    }
    return {
      title: "Delete Research Brief",
      summary: `Permanently delete "${brief.title}" from local browser storage? This cannot be undone.`,
      details: [
        { label: "Brief Title", value: brief.title },
        { label: "Citations", value: `${brief.citations?.length || 0} registry entries` },
        { label: "Workspace Version", value: `v${ws.version}` },
      ],
    };
  }
  if (actionName === "clear_saved_briefs") {
    if (Number.isInteger(args.expectedVersion) && args.expectedVersion !== ws.version) {
      return { refusal: `Workspace changed (expected v${args.expectedVersion}, current v${ws.version}). Please retry.` };
    }
    if (ws.briefs.length === 0) {
      return { refusal: "There are no saved research briefs to clear." };
    }
    return {
      title: "Clear All Saved Briefs",
      summary: `Permanently delete all ${ws.briefs.length} saved research brief(s)? Pinned entries will remain.`,
      details: [
        { label: "Briefs to Delete", value: String(ws.briefs.length) },
        { label: "Pinned Entries Kept", value: String(ws.pinnedIds.length) },
        { label: "Workspace Version", value: `v${ws.version}` },
      ],
    };
  }
  return null;
}
