/** Restore the last stream and view, with separate filters for each source. @module */
import type { Filters } from "./capture/query.ts";
import { field, sourceKey, type Source } from "./capture/stream.ts";

/** Views available for every capture. */
export const views = ["Timeline", "Traces", "Output traceback"] as const;

/** The current tab in the explorer. */
export type View = (typeof views)[number];

const prefix = "moku.stream-explorer.";

function read<T>(key: string, decode: (raw: string | null) => T, fallback: T): T {
  try {
    return decode(localStorage.getItem(prefix + key));
  } catch {
    return fallback;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(prefix + key);
    else localStorage.setItem(prefix + key, value);
  } catch {
    // Browsers can block storage. Navigation still works in memory.
  }
}

/** Read the saved IDs for validation against discovery and the host catalog. */
export function savedSource(): Source | null {
  return read(
    "source",
    (raw) => {
      const value: unknown = JSON.parse(raw ?? "null");
      const host = field(value, "host");
      const notebook = field(value, "notebook");
      if (
        typeof host === "string" &&
        host &&
        (notebook === null || typeof notebook === "string")
      )
        return { host, notebook };
      return null;
    },
    null,
  );
}

/** Clear the saved source when returning Home. */
export function saveSource(source: Source | null) {
  write(
    "source",
    source && JSON.stringify({ host: source.host, notebook: source.notebook }),
  );
}

/** Start in Timeline if the saved view is unavailable. */
export function savedView(): View {
  return read(
    "view",
    (raw) => views.find((view) => view === raw) ?? "Timeline",
    "Timeline",
  );
}

/** Remember the last view across sources. */
export function saveView(view: View) {
  write("view", view);
}

/** Restore the search and filters for this stream. */
export function savedFilters(source: Source): Filters {
  return read("filters." + sourceKey(source), parseFilters, {
    query: "",
    facets: new Map(),
  });
}

/** Remove the preference when the last filter is cleared. */
export function saveFilters(source: Source, filters: Filters) {
  write(
    "filters." + sourceKey(source),
    filters.query || filters.facets.size ? serializeFilters(filters) : null,
  );
}

/** Encode the selected filters without retaining any captured frames. */
export function serializeFilters({ query, facets }: Filters) {
  const entries = Array.from(facets, ([name, values]) => [name, [...values]]);
  return JSON.stringify({ query, facets: Object.fromEntries(entries) });
}

/** Restore saved filters, ignoring invalid fields. Invalid JSON throws. */
export function parseFilters(raw: string | null): Filters {
  const saved: unknown = JSON.parse(raw ?? "null");
  const query = field(saved, "query");
  const entries = field(saved, "facets");
  const facets = new Map<string, Set<string>>();
  if (entries && typeof entries === "object" && !Array.isArray(entries)) {
    for (const [name, values] of Object.entries(entries)) {
      if (
        Array.isArray(values) &&
        values.length &&
        values.every((value) => typeof value === "string")
      ) {
        // Discard retired filters so they cannot hide a restored capture.
        if (name === "model") continue;
        const selected = new Set<string>(values);
        if (name === "event") selected.delete("model.*");
        if (selected.size) facets.set(name, selected);
      }
    }
  }
  return { query: typeof query === "string" ? query : "", facets };
}
