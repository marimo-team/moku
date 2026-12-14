/** Describe a captured frame and query its protocol fields without changing the stream. @module */
import type { CaptureRow } from "./capture.ts";
import { field } from "./stream.ts";

/** A protocol identity within the selected source. */
export interface TypedId {
  readonly type: string;
  readonly id: string;
}

/** A frame with labels for the timeline and exact identity locations for its JSON view. */
export interface TimelineRow extends CaptureRow {
  readonly refs: readonly TypedId[];
  /** Keys are JSON-encoded paths from the frame root. Array indexes are numbers. */
  readonly refPaths: ReadonlyMap<string, TypedId>;
  readonly summary: string;
}

/** Checked values within a field are alternatives. Different fields must all match. */
export type Facets = ReadonlyMap<string, ReadonlySet<string>>;

/** Search text and selected values for one catalog or notebook. */
export interface Filters {
  readonly query: string;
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

const recordIds = new Set([
  "project",
  "notebook",
  "runtime",
  "attachment",
  "cell",
  "run",
  "execution",
  "output",
  "console",
  "input",
  "variable",
]);
type Path = readonly (string | number)[];

function references(row: CaptureRow, member: string) {
  const { data, event } = row.frame;
  const refsById = new Map<string, TypedId>();
  const refPaths = new Map<string, TypedId>();

  function add(type: string, id: unknown, path: Path) {
    if (typeof id !== "string" || !id) return;
    const key = JSON.stringify([type, id]);
    const ref = refsById.get(key) ?? { type, id };
    refsById.set(key, ref);
    refPaths.set(JSON.stringify(["data", ...path]), ref);
  }

  const record = field(data, member);
  const removed = event.endsWith(".removed");
  const type = removed ? event.slice(0, -".removed".length) : event;
  if (recordIds.has(type) && removed) {
    add(type, field(data, "id"), ["id"]);
  } else if (recordIds.has(type)) {
    add(type, field(record, "id"), [member, "id"]);
  }
  add("request", field(data, "request_id"), ["request_id"]);

  // Extension payloads and media can contain arbitrary user data with ID-like keys.
  // Only inspect the record and its known protocol reference fields.
  if (recordIds.has(event) || event === "document" || event === "analysis") {
    for (const type of recordIds) {
      const key = type + "_id";
      add(type, field(record, key), [member, key]);
    }
  }
  if (event === "execution") {
    add("execution", field(record, "caused_by_id"), [member, "caused_by_id"]);
  }
  if (event === "variable") {
    add("execution", field(field(record, "revision"), "execution_id"), [
      member,
      "revision",
      "execution_id",
    ]);
  }
  if (event === "document" || event === "run") {
    const document = event === "document";
    const ids = document
      ? field(record, "order")
      : field(field(record, "origin"), "cell_ids");
    const path = document ? [member, "order"] : [member, "origin", "cell_ids"];
    if (Array.isArray(ids))
      ids.forEach((id, index) => add("cell", id, [...path, index]));
  }
  return { refs: [...refsById.values()], refPaths };
}

function string(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function describe(row: CaptureRow, record: unknown) {
  const kind = row.frame.event;
  const status = string(field(field(record, "state"), "status"));
  switch (kind) {
    case "execution":
      return [string(field(record, "cell_id")), status].filter(Boolean).join(" · ");
    case "output":
      return string(field(field(record, "media"), "mimetype"));
    case "console": {
      const content = field(record, "content");
      return (
        string(field(content, "text")) ||
        string(field(field(content, "media"), "mimetype"))
      );
    }
    case "custom":
      return string(field(record, "type"));
    case "cell":
      return string(field(record, "id"));
    case "ready":
      return "Snapshot complete";
    case "reset":
      return "New snapshot";
    default:
      return (
        status ||
        string(field(record, "path")) ||
        string(field(record, "name")) ||
        string(field(record, "id")) ||
        string(field(record, "op")) ||
        string(field(row.frame.data, "id")) ||
        string(field(row.frame.data, "request_id"))
      );
  }
}

/** Read protocol identities and a short label while retaining the full received frame. */
export function describeRow(row: CaptureRow): TimelineRow {
  const member = row.frame.event;
  return {
    ...row,
    ...references(row, member),
    summary: describe(row, field(row.frame.data, member)),
  };
}

const serialized = new WeakMap<CaptureRow["frame"], string>();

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
    const members = rows.filter((member) =>
      member.refs.some((id) => id.type === ref.type && id.id === ref.id),
    );
    if (members.length > 1) return { ref, members };
  }
}
