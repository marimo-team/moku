/** Read a direct notebook connection before event-kind selection or record reduction. @module */
import * as Client from "@marimo-team/client";

import { field } from "./stream.ts";

/** A frame in arrival order. The upstream cursor, when present, belongs to the envelope. */
export interface CaptureRow {
  readonly seq: number;
  readonly delivery: "Snapshot" | "Live";
  readonly frame: Client.Frame;
}

function isFrame(value: unknown): value is Client.Frame {
  return (
    typeof value === "object" &&
    value !== null &&
    "event" in value &&
    typeof value.event === "string" &&
    "data" in value &&
    (!("id" in value) || typeof value.id === "string")
  );
}

/** Follow a notebook stream, or the host catalog when notebook is null. */
export async function capture(
  host: string,
  notebook: string | null,
  signal: AbortSignal,
  receive: (row: CaptureRow) => void,
  open: () => void,
) {
  const path = `/api/hosts/${encodeURIComponent(host)}`;
  const source =
    notebook === null ? path : `${path}/notebooks/${encodeURIComponent(notebook)}`;
  const url = new URL(`${source}/events`, location.origin);
  let seq = 0;
  let delivery: CaptureRow["delivery"] = "Snapshot";
  await Client.sse(url)(
    { cursor: null, signal },
    {
      open,
      message(frame) {
        if (signal.aborted || !isFrame(frame)) return;
        if (frame.event === "reset") delivery = "Snapshot";
        receive({ seq: ++seq, delivery, frame });
        if (frame.event === "ready") delivery = "Live";
      },
    },
  );
}

/** Find the execution observed for an output, including a forward reference in a snapshot. */
export function outputExecution(rows: readonly CaptureRow[], output: CaptureRow) {
  if (output.frame.event !== "output") return;
  const id = field(field(output.frame.data, "output"), "execution_id");
  if (typeof id !== "string") return;
  const ownsOutput = (row: CaptureRow) =>
    row.frame.event === "execution" &&
    field(field(row.frame.data, "execution"), "id") === id;
  const position = rows.findIndex((row) => row.seq === output.seq);
  if (position === -1) return;
  for (let index = position - 1; index >= 0; index--) {
    const row = rows[index];
    if (!row || row.frame.event === "reset") break;
    if (ownsOutput(row)) return row;
  }
  if (output.delivery === "Snapshot") {
    for (const row of rows.slice(position + 1)) {
      if (row.frame.event === "ready" || row.frame.event === "reset") break;
      if (ownsOutput(row)) return row;
    }
  }
}
