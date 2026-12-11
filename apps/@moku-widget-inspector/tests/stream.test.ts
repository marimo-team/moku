import * as Vitest from "vite-plus/test";

import { modelId, rpcName, watch } from "../src/stream.ts";

Vitest.test(
  "subscribes by kind and delivers every model occurrence in wire order",
  async () => {
    const frames = [
      { event: "model", data: { model: { id: "slider" } } },
      { event: "ready", data: {}, id: "a" },
      {
        event: "model.update.requested",
        data: { request: { id: "slider" }, request_id: "write" },
      },
      {
        event: "model.update",
        data: { update: { id: "slider" }, request_id: "write" },
      },
      {
        event: "model.send.requested",
        data: { request: { id: "table" }, request_id: "search" },
      },
      {
        event: "model.message",
        data: { message: { id: "table" }, request_id: "search" },
      },
      { event: "model.removed", data: { id: "slider" } },
    ];
    const fetch = Vitest.vi.fn(
      async () =>
        new Response(
          frames
            .map(
              (frame) =>
                `${frame.id ? `id: ${frame.id}\n` : ""}event: ${frame.event}\ndata: ${JSON.stringify(frame.data)}\n\n`,
            )
            .join(""),
          { headers: { "Content-Type": "text/event-stream" } },
        ),
    );
    Vitest.vi.stubGlobal("fetch", fetch);
    Vitest.vi.stubGlobal("location", new URL("http://localhost"));
    const stream = watch("host", "nb/one", () => {});
    try {
      const received = [];
      for await (const frame of stream) {
        received.push(frame);
        if (frame.event === "model.removed") break;
      }
      Vitest.expect(fetch.mock.calls[0]?.toString()).toContain(
        "/api/hosts/host/notebooks/nb%2Fone/events?kinds=model",
      );
      Vitest.expect(received).toEqual(frames);
      Vitest.expect(received.map(modelId)).toEqual([
        "slider",
        "",
        "slider",
        "slider",
        "table",
        "table",
        "slider",
      ]);
    } finally {
      stream.close();
      Vitest.vi.unstubAllGlobals();
    }
  },
);

Vitest.test(
  "reads RPC function names from calls and correlates replies within one stream epoch",
  () => {
    const call = (id: string, name: string) => ({
      event: "model.send.requested",
      data: {
        request_id: "shared",
        request: {
          id,
          message: {
            contract: "marimo.rpc.v1",
            type: "call",
            function: name,
            args: {},
          },
        },
      },
    });
    const reply = (id: string, type: string, contract = "marimo.rpc.v1") => ({
      event: "model.message",
      data: {
        request_id: "shared",
        message: { id, payload: { contract, type, function: "ignore" } },
      },
    });
    const history = [call("a", "search"), call("b", "preview_column")].map((frame) => ({
      frame,
      rpc: rpcName(frame, []),
    }));
    Vitest.expect(history.map((r) => r.rpc)).toEqual(["search", "preview_column"]);
    Vitest.expect(rpcName(reply("a", "result"), history)).toBe("search");
    Vitest.expect(rpcName(reply("b", "error"), history)).toBe("preview_column");
    Vitest.expect(rpcName(reply("c", "result"), history)).toBe("");
    Vitest.expect(
      rpcName(
        {
          ...reply("a", "result"),
          data: { ...reply("a", "result").data, request_id: "other" },
        },
        history,
      ),
    ).toBe("");
    Vitest.expect(rpcName(reply("a", "result", "marimo.custom.v1"), history)).toBe("");
    Vitest.expect(
      rpcName(reply("a", "result"), [
        ...history,
        { frame: { event: "reset", data: {} }, rpc: "" },
      ]),
    ).toBe("");
  },
);
