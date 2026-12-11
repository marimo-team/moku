/** Inspect frames received from one stock notebook stream. @module */
import * as React from "react";

import { capture, type CaptureRow, outputExecution } from "./capture.ts";
import { field } from "./stream.ts";

function summary({ frame }: CaptureRow) {
  const value = field(frame.data, frame.event);
  const text =
    field(field(value, "media"), "mimetype") ??
    field(value, "cell_id") ??
    field(value, "name") ??
    field(value, "id");
  return typeof text === "string" ? text : "—";
}

/** Keep the direct capture scoped to the selected notebook for this page session. */
export function HostTimeline({ host, notebook }: { host: string; notebook: string }) {
  const [rows, setRows] = React.useState<CaptureRow[]>([]);
  const [selected, select] = React.useState<number | null>(null);
  const [status, setStatus] = React.useState("Connecting");
  const table = React.useRef<HTMLTableElement>(null);
  React.useEffect(() => {
    const controller = new AbortController();
    void capture(
      host,
      notebook,
      controller.signal,
      (row) => setRows((previous) => [...previous, row]),
      () => setStatus("Connected"),
    ).then(
      () => {
        if (!controller.signal.aborted) setStatus("Connection ended");
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setStatus(String(error));
      },
    );
    return () => controller.abort();
  }, [host, notebook]);

  const active = selected === null ? rows.at(-1) : rows[selected - 1];
  const execution = active && outputExecution(rows, active);
  return (
    <section>
      <div className="section-head">
        <h2>Timeline</h2>
        <span className="status" data-live={status === "Connected"}>
          {status} · {rows.length} frames
        </span>
      </div>
      <div className="panels">
        <div className="scroll">
          <table ref={table}>
            <thead>
              <tr>
                <th>#</th>
                <th>Event</th>
                <th>Summary</th>
                <th>Delivery</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.seq}
                  data-selected={row.seq === active?.seq}
                  onClick={() => select(row.seq)}
                >
                  <td>{row.seq}</td>
                  <td>
                    <button
                      className="event"
                      data-event={row.frame.event}
                      id={`frame-${row.seq}`}
                    >
                      {row.frame.event}
                    </button>
                  </td>
                  <td>{summary(row)}</td>
                  <td>{row.delivery}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <aside>
          <div className="detail-head">
            <h3>Event JSON</h3>
            <span>{active && `#${active.seq}`}</span>
          </div>
          {active?.frame.event === "output" && (
            <div className="sources">
              {execution ? (
                <button
                  onClick={() => {
                    select(execution.seq);
                    table.current
                      ?.querySelector<HTMLButtonElement>(`#frame-${execution.seq}`)
                      ?.focus();
                  }}
                >
                  Show execution #{execution.seq}
                </button>
              ) : (
                <span>Execution unavailable in this capture.</span>
              )}
            </div>
          )}
          <pre>
            {active
              ? JSON.stringify(active.frame, null, 2)
              : "Waiting for the notebook stream…"}
          </pre>
        </aside>
      </div>
    </section>
  );
}
