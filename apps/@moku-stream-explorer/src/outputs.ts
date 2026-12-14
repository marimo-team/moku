/** Resolve notebook results to the execution and cell frames observed with them. @module */
import type { CaptureRow } from "./capture.ts";
import { field } from "./stream.ts";

/** Whether this frame carries a notebook result. */
export function isResult(row: CaptureRow) {
  return row.frame.event === "output" || row.frame.event === "console";
}

interface Origin {
  execution: CaptureRow;
  source?: CaptureRow;
}

/** Resolve results across one source's connections, supplied oldest first.
 *
 * Cell revisions remain evidence across reconnects. Each connection or reset
 * starts a fresh execution lookup, and snapshot frames can arrive in any order.
 */
export function resultOrigins(...connections: readonly (readonly CaptureRow[])[]) {
  const results = new Map<number, Origin>();
  const sources = new Map<string, CaptureRow>();
  const executions = new Map<string, Origin>();
  let snapshot: CaptureRow[] = [];

  function remember(row: CaptureRow) {
    const { event, data } = row.frame;
    const record = field(data, event);
    const id = field(record, "id");
    const fingerprint = field(record, "code_fingerprint");
    if (typeof id !== "string") return;
    if (
      event === "cell" &&
      typeof fingerprint === "string" &&
      typeof field(record, "code") === "string"
    ) {
      sources.set(JSON.stringify([id, fingerprint]), row);
    }
    if (event === "execution") {
      const key = JSON.stringify([field(record, "cell_id"), fingerprint]);
      const source = executions.get(id)?.source ?? sources.get(key);
      executions.set(id, { execution: row, source });
    }
  }

  function link(row: CaptureRow) {
    const id = field(field(row.frame.data, row.frame.event), "execution_id");
    const origin = typeof id === "string" && executions.get(id);
    if (origin) results.set(row.seq, origin);
  }

  function flushSnapshot() {
    for (const row of snapshot) if (row.frame.event === "cell") remember(row);
    for (const row of snapshot) if (row.frame.event === "execution") remember(row);
    for (const row of snapshot) if (isResult(row)) link(row);
    snapshot = [];
  }

  for (const rows of connections) {
    executions.clear();
    for (const row of rows) {
      if (row.frame.event === "reset") {
        flushSnapshot();
        executions.clear();
      } else if (row.frame.event === "ready") flushSnapshot();
      else if (row.delivery === "Snapshot") snapshot.push(row);
      else {
        if (snapshot.length) flushSnapshot();
        if (isResult(row)) link(row);
        else remember(row);
      }
    }
    flushSnapshot();
  }
  return results;
}

/** Render literal text or an inline raster image. Other media remains available in the envelope. */
export function resultPreview(row: CaptureRow): {
  label: string;
  text?: string;
  image?: string;
} {
  const record = field(row.frame.data, row.frame.event);
  const content = field(record, "content");
  const consoleText = field(content, "text");
  if (typeof consoleText === "string") {
    const stream = field(content, "stream");
    return {
      label: typeof stream === "string" ? stream : "console",
      text: consoleText,
    };
  }
  const media = field(record, "media") ?? field(content, "media");
  const type = field(media, "mimetype");
  const label = typeof type === "string" ? type : row.frame.event;
  const data = field(media, "data");
  if (typeof data !== "string") return { label };
  if (label === "text/plain") return { label, text: data };
  let bundle: unknown;
  if (label === "application/vnd.marimo+mimebundle") {
    try {
      bundle = JSON.parse(data);
    } catch {
      return { label };
    }
  }
  for (const mime of ["image/png", "image/jpeg", "image/webp", "image/gif"]) {
    const image = label === mime ? data : field(bundle, mime);
    if (typeof image === "string" && image.startsWith(`data:${mime};base64,`))
      return { label: mime, image };
  }
  const text = field(bundle, "text/plain");
  return typeof text === "string" ? { label, text } : { label };
}
