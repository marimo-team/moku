/** Search and group frames without changing the recorded connections. @module */
import type { Connection } from "./history.ts";
import { isResult, resultOrigins } from "./outputs.ts";
import { hasId, type TimelineRow, type TypedId } from "./references.ts";
import { field } from "./stream.ts";

/** Checked values within a field are alternatives. Different fields must all match. */
export type Facets = ReadonlyMap<string, ReadonlySet<string>>;

/** Search text and selected values for one catalog or notebook. */
export interface Filters {
  /** Literal search text. An empty string matches all frames. */
  readonly query: string;
  /** Selected values by field. */
  readonly facets: Facets;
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

const serialized = new WeakMap<TimelineRow["frame"], string>();

function searchData(row: TimelineRow) {
  const previous = serialized.get(row.frame);
  if (previous !== undefined) return previous;
  const raw = JSON.stringify(row.frame.data) ?? "";
  serialized.set(row.frame, raw);
  return raw;
}

function contains(text: string, term: string) {
  return text.toLowerCase().includes(term);
}

/** Select rows by event name, delivery, IDs, and case-insensitive text in the frame or its summary. */
export function matchesFilters(row: TimelineRow, query: string, facets: Facets) {
  for (const [key, values] of facets) {
    if (key === "event") {
      if (!values.has(row.frame.event)) return false;
      continue;
    }
    if (key === "delivery" && !values.has(row.delivery)) return false;
    if (
      key !== "delivery" &&
      !row.refs.some((ref) => ref.type === key && values.has(ref.id))
    )
      return false;
  }
  const term = query.trim().toLowerCase();
  return (
    !term ||
    [
      row.frame.event,
      row.summary,
      row.frame.id ?? "",
      row.delivery,
      String(row.seq),
    ].some((value) => contains(value, term)) ||
    contains(searchData(row), term)
  );
}

/** Show the matching cursor or JSON excerpt when the event label alone cannot explain the match. */
export function searchSummary(row: TimelineRow, query: string): string {
  const term = query.trim().toLowerCase();
  if (
    !term ||
    [row.frame.event, row.summary, row.delivery, String(row.seq)].some((value) =>
      contains(value, term),
    )
  )
    return row.summary;
  if (row.frame.id && contains(row.frame.id, term)) return row.frame.id;
  const data = searchData(row);
  const start = data.toLowerCase().indexOf(term);
  if (start < 0) return row.summary;
  const left = Math.max(0, start - 16);
  const right = Math.min(data.length, start + term.length + 24);
  return (left ? "…" : "") + data.slice(left, right) + (right < data.length ? "…" : "");
}

/** Group filtered frames by each observed ID of the chosen type, in capture order. */
export function groupTraces(rows: readonly TimelineRow[], type: string) {
  const groups = new Map<string | null, TimelineRow[]>();
  const missing: TimelineRow[] = [];
  for (const row of rows.toSorted((a, b) => a.seq - b.seq)) {
    const refs = row.refs.filter((ref) => ref.type === type);
    if (!refs.length) missing.push(row);
    for (const ref of refs) {
      const members = groups.get(ref.id);
      if (members) members.push(row);
      else groups.set(ref.id, [row]);
    }
  }
  if (missing.length) groups.set(null, missing);
  return groups;
}

/** Resolve the hovered ID, or the hovered row's request or execution, within one connection. */
export function gutterTrace(
  rows: readonly TimelineRow[],
  row: TimelineRow | undefined,
  identity: TypedId | null,
) {
  const candidates = identity
    ? [identity]
    : ["request", "execution"].flatMap(
        (type) => row?.refs.filter((ref) => ref.type === type) ?? [],
      );
  for (const ref of candidates) {
    if (ref.type !== "request" && ref.type !== "execution") continue;
    const members = rows.filter((member) => hasId(member, ref));
    if (members.length > 1) return { ref, members };
  }
}

/** Offer values from the full capture even when filters hide every row. */
export function filterChoices(rows: readonly TimelineRow[]) {
  const choices = new Map<string, Set<string>>([
    ["event", new Set()],
    ["delivery", new Set()],
  ]);
  function add(field: string, value: string) {
    let values = choices.get(field);
    if (!values) {
      values = new Set();
      choices.set(field, values);
    }
    values.add(value);
  }
  for (const row of rows) {
    add("event", row.frame.event);
    add("delivery", row.delivery);
    for (const ref of row.refs) add(ref.type, ref.id);
  }
  return choices;
}

/** Index newest-first connections once per batch. Origins depend on arrival order. */
export function indexCapture(connections: readonly Connection[]) {
  const rows = connections.flatMap((connection) => connection.rows);
  const connectionBySeq = new Map<number, number>();
  for (const connection of connections) {
    for (const row of connection.rows) connectionBySeq.set(row.seq, connection.id);
  }
  const origins = resultOrigins(
    ...connections.map((connection) => connection.rows).reverse(),
  );
  return { connections, rows, connectionBySeq, origins };
}

/** Filter each connection separately so empty connections stay visible in Timeline. */
export function queryCapture(
  capture: ReturnType<typeof indexCapture>,
  { query, facets }: Filters,
  resultsOnly = false,
) {
  // A result can link to a matching execution outside the results view.
  const matches = new Map<number, TimelineRow>();
  let total = 0;
  const groups = capture.connections.map((connection) => {
    const visible: TimelineRow[] = [];
    for (const row of connection.rows) {
      const include = !resultsOnly || isResult(row);
      if (include) total++;
      if (!matchesFilters(row, query, facets)) continue;
      matches.set(row.seq, row);
      if (include) visible.push(row);
    }
    return { connection, visible };
  });
  const visible = groups.flatMap((group) => group.visible);
  function selected(seq: number | null) {
    if (seq === null && !resultsOnly) return groups[0]?.visible.at(-1);
    const row = seq === null ? undefined : matches.get(seq);
    if (row && (!resultsOnly || isResult(row))) return row;
    return visible[0];
  }
  return { groups, total, visible, selected, matches };
}

/** Matching frames in display order, grouped by connection. */
export type QueryResult = ReturnType<typeof queryCapture>;
