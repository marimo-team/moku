import * as Vitest from "vite-plus/test";

import {
  groupTraces,
  indexCapture,
  queryCapture,
  gutterTrace,
  matchesFilters,
  searchSummary,
  type Facets,
} from "../src/capture/query.ts";
import { describeRow } from "../src/capture/references.ts";
import type { CaptureRow } from "../src/capture/stream.ts";
import { parseFilters, serializeFilters } from "../src/preferences.ts";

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
        extension: { id: "no", run_id: "inside payload" },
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

Vitest.test("reads removal identities and catalog relationships", () => {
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
});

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
  "groups interleaved requests on one cell without losing their original frame positions",
  () => {
    const message = (seq: number, id: string) => ({
      ...row("cell", { request_id: id, cell: { id: "table" } }),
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
      groupTraces(members, "cell")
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

Vitest.test("only follows the hovered row or typed ID", () => {
  const run = row("execution", { execution: { id: "e" } });
  const out = row("output", { output: { execution_id: "e" }, request_id: "r" });
  const request = row("custom", { request_id: "r" });
  const ready = row("ready", {});
  const rows = [run, out, request, ready];
  Vitest.expect(gutterTrace(rows, undefined, null)).toBeUndefined();
  Vitest.expect(gutterTrace(rows, ready, null)).toBeUndefined();
  Vitest.expect(gutterTrace(rows, out, null)?.members).toEqual([out, request]);
  Vitest.expect(
    gutterTrace(rows, out, { type: "execution", id: "e" })?.members,
  ).toEqual([run, out]);
  Vitest.expect(gutterTrace(rows, out, { type: "cell", id: "e" })).toBeUndefined();
  Vitest.expect(gutterTrace([out], out, null)).toBeUndefined();
});

Vitest.test("restores exact event names while clearing retired filters", () => {
  const saved = parseFilters(
    '{"facets":{"model":["table"],"event":["model.*","output"]}}',
  );
  Vitest.expect(saved.facets).toEqual(new Map([["event", new Set(["output"])]]));
  Vitest.expect(parseFilters('{"facets":{"event":["model.*"]}}')).toEqual(
    parseFilters(null),
  );
});

Vitest.test(
  "restores search and checked filters before the first matching frame arrives",
  () => {
    const filters = {
      query: "apple",
      facets: new Map([
        ["event", new Set(["custom", "output"])],
        ["delivery", new Set(["Live"])],
      ]),
    };
    const restored = parseFilters(serializeFilters(filters));
    Vitest.expect(restored).toEqual(filters);
    Vitest.expect(
      matchesFilters(
        row("custom", { fruit: "apple" }),
        restored.query,
        restored.facets,
      ),
    ).toBe(true);
    Vitest.expect(
      parseFilters('{"query":42,"facets":{"cell":[],"event":[false]}}'),
    ).toEqual(parseFilters(null));
  },
);

Vitest.test(
  "a filtered result still links to its execution and an earlier cell revision",
  () => {
    const cell = { id: "c", code: "1 + 1", code_fingerprint: "v1" };
    const source = row("cell", { cell });
    const execution = {
      ...row("execution", {
        execution: { id: "e", cell_id: "c", code_fingerprint: "v1" },
      }),
      seq: 2,
    };
    const output = { ...row("output", { output: { execution_id: "e" } }), seq: 3 };
    const capture = indexCapture([
      { id: 2, started: new Date(), status: "Connected", rows: [execution, output] },
      { id: 1, started: new Date(), status: "Closed", rows: [source] },
    ]);
    const filters = { query: "", facets: new Map([["event", new Set(["output"])]]) };
    const timeline = queryCapture(capture, filters);
    Vitest.expect(timeline.total).toBe(3);
    Vitest.expect(timeline.groups.map((group) => group.visible)).toEqual([
      [output],
      [],
    ]);
    Vitest.expect(timeline.matches.has(source.seq)).toBe(false);
    Vitest.expect(capture.origins.get(output.seq)).toEqual({ execution, source });
    Vitest.expect(capture.connectionBySeq.get(source.seq)).toBe(1);

    const results = queryCapture(capture, { query: "", facets: new Map() }, true);
    Vitest.expect(results.total).toBe(1);
    Vitest.expect(results.selected(execution.seq)).toBe(output);
    Vitest.expect(results.matches.has(execution.seq)).toBe(true);
  },
);
