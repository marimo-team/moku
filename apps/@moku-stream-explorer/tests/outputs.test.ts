import * as Vitest from "vite-plus/test";

import { resultOrigins, resultPreview } from "../src/capture/outputs.ts";
import type { CaptureRow } from "../src/capture/stream.ts";

function frame(seq: number, event: string, record: unknown): CaptureRow {
  return { seq, delivery: "Live", frame: { event, data: { [event]: record } } };
}

Vitest.test(
  "keeps both result kinds linked to the observed revision after edits and resets",
  () => {
    const source = frame(1, "cell", {
      id: "chart",
      code: "plot(old)",
      code_fingerprint: "original",
    });
    const edit = frame(2, "cell", {
      id: "chart",
      code: "plot(new)",
      code_fingerprint: "changed",
    });
    const execution = frame(3, "execution", {
      id: "E",
      cell_id: "chart",
      code_fingerprint: "original",
    });
    const output = frame(4, "output", { execution_id: "E" });
    const log = frame(5, "console", { execution_id: "E" });
    const later = frame(6, "cell", {
      id: "chart",
      code: "plot(later)",
      code_fingerprint: "later",
    });
    const rows = [source, edit, execution, output, log, later];
    const origins = resultOrigins(rows);
    Vitest.expect(resultOrigins([source], rows.slice(1)).get(4)?.source).toBe(source);
    for (const row of [output, log])
      Vitest.expect(origins.get(row.seq)).toEqual({ source, execution });
    Vitest.expect(resultOrigins(rows.slice(1)).get(4)?.source).toBeUndefined();
    Vitest.expect(
      resultOrigins([
        ...rows,
        frame(7, "reset", {}),
        frame(8, "output", { execution_id: "E" }),
      ]).has(8),
    ).toBe(false);
  },
);

Vitest.test(
  "matches forward references inside a snapshot and requires a recorded source",
  () => {
    const rows = [
      frame(11, "console", { execution_id: "e" }),
      frame(12, "execution", { id: "e", cell_id: "a", code_fingerprint: "v" }),
      frame(13, "cell", { id: "a", code_fingerprint: "v", code: "x = 1" }),
    ].map((row) => ({ ...row, delivery: "Snapshot" as const }));
    Vitest.expect(resultOrigins(rows).get(11)?.source?.seq).toBe(13);
    Vitest.expect(
      resultOrigins([rows[0], rows[1], frame(14, "ready", {}), rows[2]]).get(11)
        ?.source,
    ).toBeUndefined();
  },
);

Vitest.test(
  "previews console text and embedded PNGs and leaves other payloads in the envelope",
  () => {
    const media = (mimetype: string, data: string) =>
      resultPreview(frame(1, "output", { media: { mimetype, data } }));
    const image = "data:image/png;base64,AAAA";
    Vitest.expect(
      media("application/vnd.marimo+mimebundle", JSON.stringify({ "image/png": image }))
        .image,
    ).toBe(image);
    Vitest.expect(
      media("image/png", "https://example.org/chart.png").image,
    ).toBeUndefined();
    Vitest.expect(media("text/html", "<h1>hello</h1>")).toEqual({ label: "text/html" });
    Vitest.expect(
      media("application/vnd.marimo+mimebundle", "broken").image,
    ).toBeUndefined();
    Vitest.expect(
      resultPreview(
        frame(1, "console", { content: { stream: "stdout", text: "1185" } }),
      ),
    ).toEqual({ label: "stdout", text: "1185" });
  },
);
