/** Keep direct connections for the lifetime of this explorer tab. @module */
import * as React from "react";

import { describeRow, type TimelineRow } from "./references.ts";
import { capture, sourceKey, type Source } from "./stream.ts";

/** One subscription, including any resets sent by the host. */
export interface Connection {
  /** Connection number within this source. */
  readonly id: number;
  /** Local time when the subscription started. */
  readonly started: Date;
  /** Frames in arrival order. */
  readonly rows: readonly TimelineRow[];
  /** Current connection state or transport error. */
  readonly status: string;
}

interface History {
  sequence: number;
  connections: readonly Connection[];
}

const sources = new Map<string, History>();

/** Start a fresh upstream connection on mount or manual reconnect. */
export function useCapture(source: Source) {
  const key = sourceKey(source);
  const { host, notebook } = source;
  const [attempt, reconnect] = React.useReducer((n: number) => n + 1, 0);
  const [connections, setConnections] = React.useState<readonly Connection[]>(
    () => sources.get(key)?.connections ?? [],
  );

  React.useEffect(() => {
    const history: History = sources.get(key) ?? { connections: [], sequence: 0 };
    sources.set(key, history);
    const previous = history.connections;
    const id = (previous[0]?.id ?? 0) + 1;
    let current: Connection = {
      id,
      started: new Date(),
      rows: [],
      status: "Connecting",
    };
    const controller = new AbortController();
    let pending: TimelineRow[] = [];
    let scheduled: number | undefined;

    function publish() {
      if (scheduled !== undefined) cancelAnimationFrame(scheduled);
      scheduled = undefined;
      if (pending.length) {
        current = { ...current, rows: [...current.rows, ...pending] };
        pending = [];
      }
      history.connections = [current, ...previous];
      if (!controller.signal.aborted) setConnections(history.connections);
    }

    function status(value: string) {
      current = { ...current, status: value };
      publish();
    }

    publish();
    void capture(
      { host, notebook },
      controller.signal,
      (row) => {
        pending.push(describeRow({ ...row, seq: ++history.sequence }));
        if (scheduled === undefined) scheduled = requestAnimationFrame(publish);
      },
      () => {
        if (!controller.signal.aborted) status("Connected");
      },
    ).then(
      () => {
        if (!controller.signal.aborted) status("Connection ended");
      },
      (error: unknown) => {
        if (!controller.signal.aborted) status(String(error));
      },
    );

    return () => {
      controller.abort();
      status("Closed");
    };
  }, [key, host, notebook, attempt]);

  return { connections, reconnect };
}
