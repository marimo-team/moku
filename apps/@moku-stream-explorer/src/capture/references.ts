/** Describe a captured frame and query its protocol fields without changing the stream. @module */
import { type CaptureRow, field } from "./stream.ts";

/** A protocol identity within the selected source. */
export interface TypedId {
  /** Protocol namespace, such as request or execution. */
  readonly type: string;
  /** Value as sent by the host. */
  readonly id: string;
}

/** A frame with labels for the timeline and exact identity locations for its JSON view. */
export interface TimelineRow extends CaptureRow {
  /** Distinct protocol IDs in the envelope. */
  readonly refs: readonly TypedId[];
  /** Keys are JSON-encoded paths from the frame root. Array indexes are numbers. */
  readonly refPaths: ReadonlyMap<string, TypedId>;
  /** Short label for the event list. */
  readonly summary: string;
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

/** IDs from different protocol fields can have the same value. */
export function sameId(a: TypedId | null | undefined, b: TypedId | null | undefined) {
  return a != null && a.type === b?.type && a.id === b.id;
}

/** Whether this frame refers to the given protocol ID. */
export function hasId(row: TimelineRow, identity: TypedId | null | undefined) {
  return identity != null && row.refs.some((ref) => sameId(ref, identity));
}
