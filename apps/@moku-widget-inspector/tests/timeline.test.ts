import * as Vitest from "vite-plus/test";

import type { CaptureRow } from "../src/capture.ts";
import {
  describeRow,
  groupTraces,
  gutterTrace,
  matchesFilters,
  searchSummary,
  type Facets,
} from "../src/timeline.ts";

function row(event: string, data: unknown, delivery: CaptureRow["delivery"] = "Live") {
  return describeRow({ seq: 1, delivery, frame: { event, data, id: "cursor-X" } });
}

Vitest.test(
  "indexes protocol identity locations and keeps matching strings in application data opaque",
  () => {
    const output = row("output", {
      request_id: "same",
      output: {
        id: "same",
        execution_id: "e1",
        media: { mimetype: "text/plain", data: { cell_id: "invented" } },
      },
    });
    Vitest.expect(output.refs).toEqual([
      { type: "output", id: "same" },
      { type: "request", id: "same" },
      { type: "execution", id: "e1" },
    ]);
    Vitest.expect(
      output.refPaths.get(JSON.stringify(["data", "output", "id"])),
    ).toEqual({ type: "output", id: "same" });
    Vitest.expect(output.summary).toBe("text/plain");
    Vitest.expect(
      row("extension", {
        extension: { id: "no", model_id: "inside payload" },
        request_id: "q",
      }).refs,
    ).toEqual([{ type: "request", id: "q" }]);
  },
);

Vitest.test(
  "deduplicates repeated IDs while preserving multiple JSON paths and same-type references",
  () => {
    const result = row("document", { document: { order: ["a", "b", "a"] } });
    Vitest.expect(result.refs).toEqual([
      { type: "cell", id: "a" },
      { type: "cell", id: "b" },
    ]);
    Vitest.expect(
      result.refPaths.get(JSON.stringify(["data", "document", "order", 2])),
    ).toEqual(result.refs[0]);
  },
);

Vitest.test(
  "reads removal identities, catalog relationships, and experimental model envelopes",
  () => {
    Vitest.expect(row("notebook.removed", { id: "n1" }).refs).toEqual([
      { type: "notebook", id: "n1" },
    ]);
    const catalog = row("notebook", {
      notebook: { id: "n1", project_id: "p1", path: "sales.py" },
    });
    Vitest.expect(catalog.refs).toEqual([
      { type: "notebook", id: "n1" },
      { type: "project", id: "p1" },
    ]);
    Vitest.expect(catalog.summary).toBe("sales.py");
    Vitest.expect(
      row("model.message", { message: { id: "table", payload: { id: "x" } } }).refs,
    ).toEqual([{ type: "model", id: "table" }]);
  },
);

Vitest.test(
  "combines alternatives within a facet and intersects all active facets with search",
  () => {
    const result = row("execution", {
      execution: { id: "e1", cell_id: "c", state: { status: "running" } },
      request_id: "shared",
    });
    const facets: Facets = new Map([
      ["event", new Set(["output", "execution"])],
      ["delivery", new Set(["Live"])],
      ["execution", new Set(["other", "e1"])],
      ["cell", new Set(["c"])],
    ]);
    Vitest.expect(matchesFilters(result, " RUNNING ", facets)).toBe(true);
    Vitest.expect(matchesFilters(result, "missing", facets)).toBe(false);
    Vitest.expect(
      matchesFilters(result, "", new Map([...facets, ["request", new Set(["e1"])]])),
    ).toBe(false);
    Vitest.expect(matchesFilters({ ...result, delivery: "Snapshot" }, "", facets)).toBe(
      false,
    );
  },
);

Vitest.test(
  "finds literal text in a future event and shows the matching original payload or cursor",
  () => {
    const result = row("future.event", {
      future: { message: "Recorded [Total] for Monday" },
    });
    for (const query of ["[total]", "CURSOR-x"]) {
      Vitest.expect(matchesFilters(result, query, new Map())).toBe(true);
      Vitest.expect(searchSummary(result, query).toLowerCase()).toContain(
        query.toLowerCase(),
      );
    }
    Vitest.expect(searchSummary(result, "[total]")).toContain("[Total]");
  },
);

Vitest.test(
  "groups interleaved requests on one model without losing their original frame positions",
  () => {
    const message = (seq: number, id: string) => ({
      ...row("model.message", { request_id: id, message: { id: "table" } }),
      seq,
    });
    const members = [
      message(12, "a"),
      { ...row("ready", {}), seq: 9 },
      message(10, "a"),
      message(11, "b"),
    ];
    const requests = groupTraces(members, "request");
    Vitest.expect(
      [...requests].map(([id, group]) => [id, group.map((frame) => frame.seq)]),
    ).toEqual([
      ["a", [10, 12]],
      ["b", [11]],
      [null, [9]],
    ]);
    Vitest.expect(
      groupTraces(members, "model")
        .get("table")
        ?.map((frame) => frame.seq),
    ).toEqual([10, 11, 12]);
    const doc = row("document", { document: { order: ["A", "B", "A"] } });
    const cells = groupTraces([doc], "cell");
    Vitest.expect([...cells]).toEqual([
      ["A", [doc]],
      ["B", [doc]],
    ]);
  },
);

Vitest.test("shows one multi-frame trace without requiring a request selection", () => {
  const run = row("execution", { execution: { id: "e" } });
  const out = row("output", { output: { execution_id: "e" } });
  const request = row("custom", { request_id: "q" });
  const latest = row("ready", {});
  const stock = [run, out, latest];
  Vitest.expect(gutterTrace(stock, latest, undefined)?.members).toEqual([run, out]);
  const mixed = [...stock, request, request];
  Vitest.expect(gutterTrace(mixed, latest, undefined)?.ref).toEqual({
    type: "request",
    id: "q",
  });
  Vitest.expect(gutterTrace(mixed, out, undefined)?.members).toEqual([run, out]);
  Vitest.expect(
    gutterTrace(mixed, request, { type: "execution", id: "e" })?.members,
  ).toEqual([run, out]);
  Vitest.expect(gutterTrace([out], out, undefined)).toBeUndefined();
});
