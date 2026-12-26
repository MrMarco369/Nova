/**
 * Project Nova (Phase 1) website actions module for the UNMODIFIED official Open Agentic Web browser runtime.
 *
 * Exposes exactly 4 focused actions:
 * - search_registry (read):         Searches the official 218-site registry snapshot (with source commit & date).
 * - compare_sites   (read):         Compares 2 to 3 registry sites side by side without inventing data.
 * - save_report     (write):        ALWAYS requires explicit user approval inside this action showing the FULL report content.
 *                                   Fails closed when no confirmation handler is available, when denied, or from cross-origin callers.
 *                                   Deduplicates approved saves so each approved request saves EXACTLY ONCE.
 * - delete_report   (irreversible): Permanent removal gated ONCE by the official runtime's confirmWebsiteActions dialog
 *                                   (never asks twice). Version-guarded with localStorage read-back verification.
 */

const REGISTRY_URL = new URL("./data/agentic_registry.json", import.meta.url).href;
const STORAGE_KEY = "nova_workspace_v1";
const EVENT_NAME = "nova:workspace-updated";
const UNSAFE_KEYS = new Set(["__proto__", "prototype", "constructor"]);
const MAX_DEDUPE_ENTRIES = 200;
const SECRET_PATTERNS = [
  /\bsk-(?:or-v1-|proj-)?[A-Za-z0-9_-]{16,}\b/g,
  /\bsk-ant-[A-Za-z0-9_-]{16,}\b/g,
  /\bAIza[0-9A-Za-z_-]{20,}\b/g,
  /\bAQ\.[0-9A-Za-z_-]{16,}\b/g,
  /\b(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g,
  /\bgsk_[A-Za-z0-9_-]{16,}\b/g,
  /\bnvapi-[A-Za-z0-9_-]{16,}\b/g,
  /\bhf_[A-Za-z0-9]{20,}\b/g,
  /\bpplx-[A-Za-z0-9]{20,}\b/g,
  /\bxai-[A-Za-z0-9_-]{20,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /Bearer\s+[A-Za-z0-9._-]{20,}/gi,
];

function containsSecret(text) {
  if (typeof text !== "string" || !text) return false;
  return SECRET_PATTERNS.some((re) => {
    re.lastIndex = 0;
    return re.test(text);
  });
}

function redactSecretText(text) {
  let out = typeof text === "string" ? text : "";
  for (const re of SECRET_PATTERNS) {
    re.lastIndex = 0;
    out = out.replace(re, "[REDACTED]");
  }
  return out;
}

function isSafeHttpUrl(raw) {
  if (typeof raw !== "string") return false;
  try {
    const parsed = new URL(raw);
    return !parsed.username && !parsed.password && (parsed.protocol === "https:" || parsed.protocol === "http:");
  } catch {
    return false;
  }
}

let cachedRegistry = null;
const processedSaveKeys = new Map();

function createEmptyWorkspace() {
  return {
    version: 1,
    pinnedIds: [],
    briefs: [],
    updatedAt: null,
  };
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * Validates action arguments against the action's declared JSON Schema subset.
 * Fails closed on unknown fields, unsafe keys, missing required fields, or type mismatches.
 */
export function validateActionArgs(schema, args, path = "arguments") {
  if (!isPlainObject(schema) || schema.type !== "object") {
    return { ok: false, reason: `Invalid schema definition for ${path}.` };
  }
  if (args === undefined || args === null) {
    args = {};
  }
  if (!isPlainObject(args)) {
    return { ok: false, reason: `${path} must be a JSON object.` };
  }

  function checkValue(rule, val, fieldPath) {
    if (rule.type === "object") {
      if (!isPlainObject(val)) return `${fieldPath} must be an object.`;
      const required = Array.isArray(rule.required) ? rule.required : [];
      for (const reqKey of required) {
        if (!Object.hasOwn(val, reqKey)) return `Missing required field: ${fieldPath}.${reqKey}.`;
      }
      const props = isPlainObject(rule.properties) ? rule.properties : {};
      for (const key of Object.keys(val)) {
        if (UNSAFE_KEYS.has(key)) return `Unsafe field name rejected: ${fieldPath}.${key}.`;
        if (!Object.hasOwn(props, key)) {
          if (rule.additionalProperties === false) return `Unexpected field rejected: ${fieldPath}.${key}.`;
          continue;
        }
        const err = checkValue(props[key], val[key], `${fieldPath}.${key}`);
        if (err) return err;
      }
      return null;
    }
    if (rule.type === "array") {
      if (!Array.isArray(val)) return `${fieldPath} must be an array.`;
      if (Number.isFinite(rule.minItems) && val.length < rule.minItems) {
        return `${fieldPath} requires at least ${rule.minItems} item(s).`;
      }
      if (Number.isFinite(rule.maxItems) && val.length > rule.maxItems) {
        return `${fieldPath} allows at most ${rule.maxItems} item(s).`;
      }
      if (rule.items) {
        for (let i = 0; i < val.length; i++) {
          const err = checkValue(rule.items, val[i], `${fieldPath}[${i}]`);
          if (err) return err;
        }
      }
      return null;
    }
    if (rule.type === "string") {
      if (typeof val !== "string") return `${fieldPath} must be a string.`;
      if (Number.isFinite(rule.minLength) && val.length < rule.minLength) {
        return `${fieldPath} must be at least ${rule.minLength} character(s).`;
      }
      if (Number.isFinite(rule.maxLength) && val.length > rule.maxLength) {
        return `${fieldPath} must be at most ${rule.maxLength} character(s).`;
      }
      return null;
    }
    if (rule.type === "integer") {
      if (typeof val !== "number" || !Number.isInteger(val)) return `${fieldPath} must be an integer.`;
      if (Number.isFinite(rule.minimum) && val < rule.minimum) return `${fieldPath} must be >= ${rule.minimum}.`;
      if (Number.isFinite(rule.maximum) && val > rule.maximum) return `${fieldPath} must be <= ${rule.maximum}.`;
      return null;
    }
    if (rule.type === "boolean") {
      if (typeof val !== "boolean") return `${fieldPath} must be a boolean.`;
      return null;
    }
    return `Unsupported schema type "${rule.type}" at ${fieldPath}.`;
  }

  const error = checkValue(schema, args, path);
  if (error) return { ok: false, reason: error };
  return { ok: true, value: args };
}

function loadWorkspace() {
  try {
    if (typeof localStorage === "undefined") return createEmptyWorkspace();
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyWorkspace();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return createEmptyWorkspace();
    const briefs = Array.isArray(parsed.briefs)
      ? parsed.briefs.filter(
          (b) =>
            b &&
            typeof b === "object" &&
            !Array.isArray(b) &&
            typeof b.id === "string" &&
            typeof b.title === "string" &&
            typeof b.summary === "string" &&
            Array.isArray(b.citations)
        ).map((b) => ({
          ...b,
          citations: b.citations.filter(
            (c) =>
              c &&
              typeof c === "object" &&
              typeof c.id === "string" &&
              typeof c.name === "string" &&
              isSafeHttpUrl(c.url)
          ),
        }))
      : [];
    return {
      version: Number.isInteger(parsed.version) ? parsed.version : 1,
      pinnedIds: Array.isArray(parsed.pinnedIds) ? parsed.pinnedIds.filter((x) => typeof x === "string") : [],
      briefs,
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : null,
    };
  } catch {
    return createEmptyWorkspace();
  }
}

/**
 * Persists workspace updates to localStorage and verifies the written version via read-back.
 * Never reports success when storage is unavailable, throws, or fails read-back verification.
 */
function saveWorkspace(next) {
  const updated = {
    ...next,
    version: (Number.isInteger(next.version) ? next.version : 0) + 1,
    updatedAt: new Date().toISOString(),
  };

  if (typeof localStorage === "undefined" || typeof localStorage.setItem !== "function") {
    return {
      ok: false,
      outcome: "failed",
      reason: "Browser storage is unavailable; nothing was saved.",
      workspace: null,
    };
  }

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Storage write failed.";
    return {
      ok: false,
      outcome: "failed",
      reason: `Could not save to browser storage: ${msg}`,
      workspace: null,
    };
  }

  try {
    const verifyRaw = localStorage.getItem(STORAGE_KEY);
    if (typeof verifyRaw !== "string") {
      return {
        ok: false,
        outcome: "unknown",
        reason: "Could not verify the save after writing. Check your saved reports before trying again.",
        workspace: null,
      };
    }
    const parsed = JSON.parse(verifyRaw);
    if (!parsed || parsed.version !== updated.version) {
      return {
        ok: false,
        outcome: "unknown",
        reason: "Saved data version did not match after writing. Check your saved reports before trying again.",
        workspace: null,
      };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Read-back check failed.";
    return {
      ok: false,
      outcome: "unknown",
      reason: `Save status could not be confirmed (${msg}). Check your saved reports before trying again.`,
      workspace: null,
    };
  }

  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: updated }));
  }
  return { ok: true, outcome: "succeeded", workspace: updated };
}

async function getRegistry() {
  if (cachedRegistry) return cachedRegistry;
  const response = await fetch(REGISTRY_URL);
  if (!response.ok) {
    throw new Error(`Registry dataset returned HTTP ${response.status}`);
  }
  const data = await response.json();
  if (!data || !Array.isArray(data.entries)) {
    throw new Error("Registry dataset format is invalid.");
  }
  cachedRegistry = data;
  return data;
}

function makeSourceMeta(registry) {
  return {
    repository: registry.source.repository,
    file: registry.source.file,
    commit: registry.source.commit,
    commitDate: registry.source.commitDate || "2026-12-21T02:14:47Z",
    profile: registry.source.profile,
  };
}

function findEntry(entries, identifier) {
  if (typeof identifier !== "string" || !identifier.trim()) return null;
  const needle = identifier.trim().toLowerCase();
  return (
    entries.find((e) => e.id.toLowerCase() === needle) ||
    entries.find(
      (e) =>
        e.url.toLowerCase() === needle ||
        e.url.toLowerCase().replace(/\/$/, "") === needle.replace(/\/$/, "")
    ) ||
    entries.find((e) => e.name.toLowerCase() === needle) ||
    entries.find((e) => e.networkUrl && e.networkUrl.toLowerCase() === needle) ||
    entries.find((e) => e.name.toLowerCase().includes(needle)) ||
    null
  );
}

function makeReportId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `brief_${crypto.randomUUID()}`;
  }
  return `brief_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Computes a deterministic deduplication key for a save proposal so approving
 * the exact same proposal saves strictly once.
 */
function buildSaveDedupeKey(report) {
  return JSON.stringify({
    title: report.title,
    summary: report.summary,
    limitations: report.limitations,
    citations: report.citations.map((c) => c.id).sort(),
    requestKey: report.requestKey || "",
  });
}

/**
 * Built-in browser full-content save approval dialog (fallback if the host page
 * has not installed window.__novaConfirmSave). Shows every single field in full.
 */
function openDefaultSaveDialog(proposal) {
  if (typeof document === "undefined" || typeof document.createElement !== "function") {
    return null;
  }
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "assistant-review";
    dialog.setAttribute("aria-labelledby", "nova-save-title");

    const h2 = document.createElement("h2");
    h2.id = "nova-save-title";
    h2.textContent = "Approve saving this report?";
    h2.tabIndex = -1;

    const intro = document.createElement("p");
    intro.textContent =
      "Review the full report below. Nothing is saved to your browser until you click Approve and save.";

    const pre = document.createElement("pre");
    pre.textContent = redactSecretText(JSON.stringify(proposal, null, 2));
    pre.style.maxHeight = "300px";
    pre.style.overflow = "auto";
    pre.style.whiteSpace = "pre-wrap";
    pre.style.wordBreak = "break-word";

    const actions = document.createElement("div");
    actions.className = "assistant-review-actions";

    const denyBtn = document.createElement("button");
    denyBtn.type = "button";
    denyBtn.className = "assistant-review-decline";
    denyBtn.textContent = "Don't save";
    denyBtn.addEventListener("click", () => dialog.close("deny"));

    const approveBtn = document.createElement("button");
    approveBtn.type = "button";
    approveBtn.className = "assistant-review-confirm";
    approveBtn.textContent = "Approve and save";
    approveBtn.addEventListener("click", () => dialog.close("approve"));

    actions.append(denyBtn, approveBtn);
    dialog.append(h2, intro, pre, actions);
    dialog.addEventListener("close", () => {
      const ok = dialog.returnValue === "approve";
      dialog.remove();
      resolve(ok);
    });
    document.body.append(dialog);
    if (typeof dialog.showModal === "function") {
      dialog.showModal();
    } else {
      resolve(false);
    }
    h2.focus();
  });
}

function resolveSaveConfirmer(ctx) {
  if (ctx && typeof ctx.confirmSaveReport === "function") {
    return ctx.confirmSaveReport;
  }
  if (typeof window !== "undefined" && typeof window.__novaConfirmSave === "function") {
    return window.__novaConfirmSave;
  }
  if (typeof document !== "undefined" && typeof document.createElement === "function") {
    return openDefaultSaveDialog;
  }
  return null;
}

function registerValidated(actions, def) {
  const originalExecute = def.execute;
  actions.register({
    ...def,
    execute: async (rawArgs = {}, ctx) => {
      const checked = validateActionArgs(def.inputSchema, rawArgs);
      if (!checked.ok) {
        return { ok: false, reason: checked.reason };
      }
      return originalExecute(checked.value, ctx);
    },
  });
}

export function clearSaveDedupeCacheForTests() {
  processedSaveKeys.clear();
}

export function registerActions(actions) {
  /* 1. search_registry (read) */
  registerValidated(actions, {
    name: "search_registry",
    description:
      "Search the official 218-site Open Agentic Web registry by job keywords, category, no-key hint, or peer-callable hint. Returns matching sites with source commit and date. Changes nothing.",
    effect: "read",
    availability: "local-only",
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
      const limit = Number.isInteger(args.limit) ? Math.min(Math.max(args.limit, 1), 20) : 3;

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
          const hay = `${e.name} ${e.description} ${e.category} ${e.author} ${e.url}`.toLowerCase();
          return words.every((w) => hay.includes(w));
        });
      }

      return {
        ok: true,
        source: makeSourceMeta(registry),
        totalInRegistry: registry.stats.totalSites,
        totalMatched: matches.length,
        entries: matches.slice(0, limit).map((e) => ({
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
        })),
      };
    },
  });

  /* 2. compare_sites (read) */
  registerValidated(actions, {
    name: "compare_sites",
    description:
      "Compare 2 to 3 sites from the official Open Agentic Web registry side by side using only published metadata (no invented prices, ratings, or uptime). Changes nothing.",
    effect: "read",
    availability: "local-only",
    inputSchema: {
      type: "object",
      properties: {
        identifiers: {
          type: "array",
          minItems: 2,
          maxItems: 3,
          items: { type: "string", minLength: 1, maxLength: 300 },
        },
      },
      required: ["identifiers"],
      additionalProperties: false,
    },
    execute: async (args) => {
      const registry = await getRegistry();
      const matched = [];
      const missing = [];
      const seenIds = new Set();

      for (const rawId of args.identifiers) {
        const found = findEntry(registry.entries, rawId);
        if (!found) {
          missing.push(rawId);
        } else if (!seenIds.has(found.id)) {
          seenIds.add(found.id);
          matched.push({
            id: found.id,
            name: found.name,
            url: found.url,
            origin: found.origin,
            author: found.author,
            category: found.category,
            description: found.description,
            callableByPeersHint: found.callableByPeersHint,
            noKeyOrLocalHint: found.noKeyOrLocalHint,
            networkUrl: found.networkUrl,
          });
        }
      }

      if (matched.length < 2) {
        return {
          ok: false,
          reason: `Need at least 2 matching registry sites to compare. Unmatched: ${missing.join(", ") || "none"}.`,
        };
      }

      return {
        ok: true,
        source: makeSourceMeta(registry),
        sites: matched,
        missing,
        limitations:
          "Descriptions come from the static official catalog snapshot (2026-12-21). Live uptime, pricing, and conformance are not listed here.",
      };
    },
  });

  /* 3. save_report (write — INTERNAL mandatory full-content approval; unmodified runner.js safe) */
  registerValidated(actions, {
    name: "save_report",
    description:
      "Save a short cited report into browser storage. Always displays the FULL report content to the visitor and saves only after explicit approval. Rejects unverified citation IDs.",
    effect: "write",
    availability: "local-only",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", minLength: 1, maxLength: 160 },
        summary: { type: "string", minLength: 1, maxLength: 4000 },
        limitations: { type: "string", maxLength: 1500 },
        nextStep: { type: "string", maxLength: 800 },
        note: { type: "string", maxLength: 1000 },
        citedIds: {
          type: "array",
          minItems: 1,
          maxItems: 6,
          items: { type: "string", minLength: 1, maxLength: 300 },
        },
        requestKey: { type: "string", maxLength: 120 },
      },
      required: ["title", "summary", "citedIds"],
      additionalProperties: false,
    },
    execute: async (args, ctx) => {
      // Fail closed on cross-origin invocation attempts.
      if (
        ctx &&
        typeof window !== "undefined" &&
        ((typeof ctx.origin === "string" && ctx.origin !== window.location.origin) ||
          (typeof ctx.callerOrigin === "string" && ctx.callerOrigin !== window.location.origin))
      ) {
        return {
          ok: false,
          saved: false,
          outcome: "refused",
          reason: "Blocked save request from a different origin.",
        };
      }
      if (ctx && ctx.fromBridge === true) {
        return {
          ok: false,
          saved: false,
          outcome: "refused",
          reason: "Saving reports is not allowed through the cross-origin bridge.",
        };
      }

      const title = args.title.trim();
      const summary = args.summary.trim();
      if (!title || !summary) {
        return { ok: false, saved: false, reason: "Report title and summary cannot be empty." };
      }

      if (
        [title, summary, args.limitations, args.nextStep, args.note].some((field) => containsSecret(field))
      ) {
        return {
          ok: false,
          saved: false,
          outcome: "refused",
          reason: "Refused to save report because it appears to contain an API key or secret token. Remove the key and try again.",
        };
      }

      const registry = await getRegistry();
      const citations = [];
      const invalidIds = [];
      const seen = new Set();

      for (const rawId of args.citedIds) {
        const found = findEntry(registry.entries, rawId);
        if (!found) {
          invalidIds.push(rawId);
        } else if (!seen.has(found.id)) {
          seen.add(found.id);
          citations.push({ id: found.id, name: found.name, url: found.url });
        }
      }

      if (invalidIds.length > 0 || citations.length === 0) {
        return {
          ok: false,
          saved: false,
          reason: `Every cited ID must exist in the official registry. Invalid: ${invalidIds.join(", ") || "none"}.`,
        };
      }

      const sourceMeta = makeSourceMeta(registry);
      const limitations =
        typeof args.limitations === "string" && args.limitations.trim()
          ? args.limitations.trim()
          : `Based on official catalog snapshot dated ${sourceMeta.commitDate.slice(0, 10)} (commit ${sourceMeta.commit.slice(0, 7)}). Pricing and live uptime are not guaranteed.`;
      const nextStep = typeof args.nextStep === "string" ? args.nextStep.trim() : "";
      const note = typeof args.note === "string" ? args.note.trim() : "";

      const fullProposal = {
        action: "save_report",
        destination: `browser localStorage (${STORAGE_KEY})`,
        title,
        summary,
        limitations,
        nextStep,
        note,
        citations,
        sourceCommit: sourceMeta.commit,
        sourceDate: sourceMeta.commitDate.slice(0, 10),
        requestKey: typeof args.requestKey === "string" ? args.requestKey.trim() : "",
      };

      // Deduplication check before prompting or writing.
      const dedupeKey = buildSaveDedupeKey(fullProposal);
      if (processedSaveKeys.has(dedupeKey)) {
        const existing = processedSaveKeys.get(dedupeKey);
        return {
          ok: true,
          saved: false,
          duplicatePrevented: true,
          report: existing.report,
          workspaceVersion: existing.workspaceVersion,
          message: "This exact report was already saved once; duplicate write skipped.",
        };
      }

      // Mandatory internal approval showing FULL untruncated content.
      const confirmer = resolveSaveConfirmer(ctx);
      if (!confirmer) {
        return {
          ok: false,
          saved: false,
          outcome: "refused",
          reason: "Save confirmation dialog is unavailable; nothing was saved.",
        };
      }

      let approved = false;
      try {
        const decision = await confirmer(fullProposal);
        approved = decision === true;
      } catch {
        approved = false;
      }

      if (!approved) {
        return {
          ok: false,
          saved: false,
          outcome: "cancelled",
          reason: "Save cancelled because the visitor did not approve.",
        };
      }

      // Re-check deduplication lock after async dialog approval to guarantee single save.
      if (processedSaveKeys.has(dedupeKey)) {
        const existing = processedSaveKeys.get(dedupeKey);
        return {
          ok: true,
          saved: false,
          duplicatePrevented: true,
          report: existing.report,
          workspaceVersion: existing.workspaceVersion,
          message: "This exact report was already saved once; duplicate write skipped.",
        };
      }

      const workspace = loadWorkspace();
      const report = {
        id: makeReportId(),
        title,
        summary: nextStep ? `${summary}\n\nNext step: ${nextStep}` : summary,
        limitations,
        citations,
        sourceCommit: sourceMeta.commit,
        note,
        createdAt: new Date().toISOString(),
      };

      const persisted = saveWorkspace({
        ...workspace,
        briefs: [report, ...workspace.briefs],
      });

      if (!persisted.ok) {
        return {
          ok: false,
          saved: false,
          outcome: persisted.outcome,
          reason: persisted.reason,
        };
      }

      if (processedSaveKeys.size >= MAX_DEDUPE_ENTRIES) {
        const oldestKey = processedSaveKeys.keys().next().value;
        if (oldestKey !== undefined) processedSaveKeys.delete(oldestKey);
      }
      processedSaveKeys.set(dedupeKey, {
        report,
        workspaceVersion: persisted.workspace.version,
      });

      return {
        ok: true,
        saved: true,
        outcome: "succeeded",
        workspaceVersion: persisted.workspace.version,
        report,
      };
    },
  });

  /* 4. delete_report (irreversible — confirmed ONCE by unmodified official runtime's confirmWebsiteActions) */
  registerValidated(actions, {
    name: "delete_report",
    description:
      "Permanently delete one saved report from browser storage. Irreversible: the official runtime confirms ONCE with the visitor before this handler runs.",
    effect: "irreversible",
    availability: "local-only",
    inputSchema: {
      type: "object",
      properties: {
        reportId: { type: "string", minLength: 1, maxLength: 120 },
        expectedVersion: { type: "integer", minimum: 1 },
      },
      required: ["reportId"],
      additionalProperties: false,
    },
    execute: async (args) => {
      const workspace = loadWorkspace();
      if (Number.isInteger(args.expectedVersion) && args.expectedVersion !== workspace.version) {
        return {
          ok: false,
          deleted: false,
          reason: `Saved reports changed (expected v${args.expectedVersion}, current v${workspace.version}). Refresh before deleting.`,
        };
      }

      const target = workspace.briefs.find((b) => b.id === args.reportId);
      if (!target) {
        return {
          ok: false,
          deleted: false,
          reason: `Saved report "${args.reportId}" was not found.`,
        };
      }

      const persisted = saveWorkspace({
        ...workspace,
        briefs: workspace.briefs.filter((b) => b.id !== args.reportId),
      });

      if (!persisted.ok) {
        return {
          ok: false,
          deleted: false,
          outcome: persisted.outcome,
          reason: persisted.reason,
        };
      }

      return {
        ok: true,
        deleted: true,
        outcome: "succeeded",
        deletedId: target.id,
        deletedTitle: target.title,
        workspaceVersion: persisted.workspace.version,
        remainingReports: persisted.workspace.briefs.length,
      };
    },
  });
}
