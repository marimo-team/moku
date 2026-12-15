import * as Vitest from "vite-plus/test";

import { resultOrigins } from "../src/capture/outputs.ts";
import { capture, type CaptureRow } from "../src/capture/stream.ts";

Vitest.test(
  "preserves unknown events and repeated cursors across ready and reset",
  async () => {
    const frames = [
      { event: "extension", data: { future: true } },
      { event: "ready", data: {}, id: "r" },
      { event: "extension", data: { future: false }, id: "r" },
      { event: "reset", data: {} },
      { event: "ready", data: {} },
      { event: "extension", data: {} },
    ];
    const fetch = Vitest.vi.fn(
      async (_url: URL | string) =>
        new Response(
          frames
            .map((f) =>
              [
                ...(f.id ? [`id: ${f.id}`] : []),
                `event: ${f.event}`,
                `data: ${JSON.stringify(f.data)}\n\n`,
              ].join("\n"),
            )
            .join(""),
          { headers: { "Content-Type": "text/event-stream" } },
        ),
    );
    Vitest.vi.stubGlobal("fetch", fetch);
    Vitest.vi.stubGlobal("location", new URL("http://localhost"));
    const rows: Omit<CaptureRow, "seq">[] = [];
    try {
      await capture(
        { host: "my host", notebook: "a/b" },
        new AbortController().signal,
        (row) => rows.push(row),
        () => {},
      );
      Vitest.expect(String(fetch.mock.calls[0]?.[0])).toBe(
        "http://localhost/api/hosts/my%20host/notebooks/a%2Fb/events",
      );
      await capture(
        { host: "my host", notebook: null },
        new AbortController().signal,
        () => {},
        () => {},
      );
      Vitest.expect(String(fetch.mock.calls[1]?.[0])).toBe(
        "http://localhost/api/hosts/my%20host/events",
      );
      Vitest.expect(rows.map((r) => r.frame)).toEqual(frames);
      Vitest.expect(rows.map((r) => r.delivery)).toEqual([
        "Snapshot",
        "Snapshot",
        "Live",
        "Snapshot",
        "Snapshot",
        "Live",
      ]);
    } finally {
      Vitest.vi.unstubAllGlobals();
    }
  },
);

Vitest.test(
  "resolves execution IDs within the observed snapshot or preceding live frames",
  () => {
    const row = (
      seq: number,
      event: string,
      data: unknown,
      delivery: CaptureRow["delivery"] = "Snapshot",
    ): CaptureRow => ({
      seq: seq + 20,
      frame: { event, data },
      delivery,
    });
    const output = { output: { execution_id: "exec" } };
    const execution = { execution: { id: "exec" } };
    const snapshot = row(1, "output", output);
    const match = row(2, "execution", execution);
    const live = row(5, "output", output, "Live");
    const missing = row(7, "output", output);
    const rows = [
      snapshot,
      match,
      row(3, "ready", {}),
      row(4, "execution", { execution: { id: "other" } }, "Live"),
      live,
      row(6, "reset", {}),
      missing,
      row(8, "ready", {}),
      row(9, "execution", execution, "Live"),
    ];
    const origins = resultOrigins(rows);
    Vitest.expect(origins.get(snapshot.seq)?.execution).toEqual(match);
    Vitest.expect(origins.get(live.seq)?.execution).toEqual(match);
    Vitest.expect(origins.get(missing.seq)).toBeUndefined();
  },
);
