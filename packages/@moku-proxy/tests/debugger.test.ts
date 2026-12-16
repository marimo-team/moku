import { EventEmitter } from "node:events";
import * as NodeHttp from "node:http";

import * as Vitest from "vite-plus/test";
import { WebSocket, WebSocketServer } from "ws";

import * as Debugger from "../src/internal/debugger.ts";

Vitest.test("interrupts keep the run ID distinct", async ({ onTestFinished }) => {
  const proxy = Debugger.create((req) => req.headers.cookie === "session=fixture");
  const host = NodeHttp.createServer((req, res) => {
    if (req.url !== "/trace") return res.writeHead(202).end("private response");
    proxy.subscribe(res, 0);
    res.end();
  });
  const ws = new WebSocketServer({ server: host });
  onTestFinished(() => {
    proxy.close();
    ws.close();
    host.close();
  });
  await EventEmitter.once(host.listen(0, "127.0.0.1"), "listening");
  const address = host.address();
  Vitest.assert(address && typeof address !== "string");
  const origin = "http://127.0.0.1:" + address.port;
  const editor = new URL(await proxy.open(origin, "test.py"));
  const headers = { cookie: "session=fixture", origin: editor.origin };
  Vitest.expect((await fetch(editor)).status).toBe(403);

  const interrupt = new URL("/api/marimo/v1/notebooks/n/runtime/interrupt", editor);
  const response = await fetch(interrupt, {
    method: "POST",
    headers: { ...headers, "idempotency-key": "stop-1" },
  });
  Vitest.expect(await response.text()).toBe("private response");

  const frame = JSON.stringify({
    event: "execution",
    data: {
      request_id: "run-1",
      input: { value: "secret" },
      execution: { state: { status: "completed", outcome: { kind: "cancelled" } } },
    },
  });
  ws.once("connection", (socket) => socket.send(frame));
  const browser = new WebSocket("ws://" + editor.host + "/ws", { headers });
  const [message] = await EventEmitter.once(browser, "message");
  Vitest.expect(message).toEqual(Buffer.from(frame));

  const trace = await (await fetch(origin + "/trace")).text();
  Vitest.expect(trace).not.toMatch(/private response|secret/);
  const entries = trace
    .split("\n")
    .filter((line) => line.startsWith("data: {"))
    .map((line) => JSON.parse(line.slice(6)));
  Vitest.expect(entries).toMatchObject([
    { kind: "command", name: "runtime.interrupt", request: "stop-1" },
    { kind: "response", request: "stop-1", detail: "202" },
    { kind: "event", name: "execution", request: "run-1", detail: "cancelled" },
  ]);
});
