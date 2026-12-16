/**
 * Forward traffic between the native editor and a discovered local host.
 *
 * The debugger reads a separate stream of metadata. Request bodies, cell
 * source, widget values, and outputs stay out of the trace.
 *
 * @module
 */
import { EventEmitter } from "node:events";
import * as NodeHttp from "node:http";

import { Context, Option, Schema } from "effect";
import { OpenApi } from "effect/http-api";
import { WebSocket, WebSocketServer } from "ws";

import * as Routes from "./protocol.ts";
import * as Trace from "./trace.ts";

const Lifecycle = Schema.Struct({
  cell_id: Schema.optionalKey(Schema.NullOr(Schema.String)),
  state: Schema.Struct({
    status: Schema.String,
    outcome: Schema.optionalKey(Schema.Struct({ kind: Schema.String })),
  }),
});
const EditorFrame = Schema.Struct({
  event: Schema.String,
  data: Schema.Struct({
    request_id: Schema.optionalKey(Schema.String),
    cell: Schema.optionalKey(Schema.Struct({ id: Schema.String })),
    execution: Schema.optionalKey(Lifecycle),
    run: Schema.optionalKey(Lifecycle),
    runtime: Schema.optionalKey(Lifecycle),
  }),
});
const decodeEditorFrame = Schema.decodeUnknownOption(
  Schema.fromJsonString(EditorFrame),
);

function operationName(req: NodeHttp.IncomingMessage, prefix: string) {
  if (req.method === "GET" || !req.url?.startsWith(prefix + "/")) return;
  try {
    const route = Routes.match(req.method, req.url.slice(prefix.length).split("?")[0]);
    if (route)
      return Context.getOrElse(
        route.endpoint.annotations,
        OpenApi.Identifier,
        () => route.endpoint.identifier,
      );
  } catch {
    // A malformed path should still reach the host.
  }
  return "unknown operation";
}

/** Creates a proxy that shares one trace across editor tabs opened through it. */
export function create(
  upstream: URL,
  isAuthenticated: (req: NodeHttp.IncomingMessage) => boolean,
) {
  const basePath = upstream.pathname.replace(/\/api\/marimo\/v1$/, "");
  // marimo scopes its editor session by port and base path. Leave other local cookies behind.
  const session =
    "session_" + (upstream.port || "80") + basePath.replaceAll("/", "_") + "=";
  function editorCookie(req: NodeHttp.IncomingMessage) {
    return (
      req.headers.cookie
        ?.split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith(session)) ?? ""
    );
  }

  let seq = 0;
  let editors = 0;
  const entries: Trace.Entry[] = [];
  const listeners = new Set<NodeHttp.ServerResponse>();
  function broadcast(message: string) {
    for (const listener of listeners) {
      // Slow subscribers can reconnect from their last event ID without blocking the editor.
      if (!listener.write(message)) {
        listeners.delete(listener);
        listener.end();
      }
    }
  }
  function updateEditorCount(delta: number) {
    editors += delta;
    broadcast(`event: editors\ndata: ${editors}\n\n`);
  }
  function encodeEntry(entry: Trace.Entry) {
    return `id: ${entry.seq}\ndata: ${JSON.stringify(entry)}\n\n`;
  }
  function record(entry: Omit<Trace.Entry, "seq" | "time">) {
    const row = { ...entry, seq: ++seq, time: Date.now() };
    entries.push(row);
    broadcast(encodeEntry(row));
    if (entries.length > Trace.historyLimit) entries.shift();
  }

  const sockets = new WebSocketServer({ noServer: true });
  let origin = "";
  function isAllowed(req: NodeHttp.IncomingMessage) {
    return (
      origin === "http://" + req.headers.host &&
      (!req.headers.origin || req.headers.origin === origin) &&
      req.headers["sec-fetch-site"] !== "cross-site" &&
      isAuthenticated(req)
    );
  }
  const server = NodeHttp.createServer((req, res) => {
    if (!isAllowed(req)) return res.writeHead(403).end();
    const headers = { ...req.headers, host: upstream.host, cookie: editorCookie(req) };
    if (headers.origin) headers.origin = upstream.origin;
    // The login form drops the notebook's return URL when it posts.
    let path = req.url;
    if (
      req.method === "POST" &&
      path === basePath + "/auth/login" &&
      headers.referer?.startsWith(origin + path + "?next=")
    )
      path = headers.referer.slice(origin.length);
    const name = operationName(req, upstream.pathname);
    const request = req.headers["idempotency-key"]?.toString().slice(0, 128);
    const started = performance.now();
    if (name) record({ kind: "command", name, request, detail: req.method });
    const outgoing = NodeHttp.request(
      upstream,
      {
        path,
        method: req.method,
        headers,
      },
      (incoming) => {
        const status = incoming.statusCode ?? 502;
        if (name)
          record({
            kind: "response",
            name,
            request,
            detail: String(status),
            duration: Math.round(performance.now() - started),
          });
        res.writeHead(status, incoming.headers);
        incoming.on("error", () => res.destroy());
        incoming.pipe(res);
      },
    );
    outgoing.on("error", () => {
      if (res.headersSent) return res.destroy();
      if (name) record({ kind: "response", name, request, detail: "unreachable" });
      res.writeHead(502).end();
    });
    res.on("close", () => outgoing.destroy());
    req.pipe(outgoing);
  });
  server.on("upgrade", (req, socket, head) => {
    if (!isAllowed(req) || !req.headers.origin || !req.url?.startsWith("/"))
      return socket.destroy();
    const path = req.url;
    if (path.includes("#")) return socket.destroy();
    sockets.handleUpgrade(req, socket, head, (browser) => {
      const editor = path.split("?")[0] === basePath + "/ws";
      const host = new WebSocket("ws://" + upstream.host + path, {
        origin: upstream.origin,
        headers: { cookie: editorCookie(req) },
      });
      browser.pause();
      host.once("open", () => {
        if (editor) {
          updateEditorCount(1);
          host.once("close", () => updateEditorCount(-1));
        }
        browser.resume();
      });
      browser.on("message", (data, binary) => {
        if (host.readyState === WebSocket.OPEN) host.send(data, { binary });
      });
      host.on("message", (data, binary) => {
        if (browser.readyState !== WebSocket.OPEN) return;
        browser.send(data, { binary });
        if (!editor || !(data instanceof Buffer) || data.length >= 1024 * 1024) return;
        const parsed = decodeEditorFrame(data.toString());
        if (Option.isNone(parsed)) return;
        const { event, data: payload } = parsed.value;
        const current = (payload.execution ?? payload.run ?? payload.runtime)?.state;
        record({
          kind: "event",
          name: event.slice(0, 100),
          request: payload.request_id?.slice(0, 128),
          cell: (payload.execution?.cell_id ?? payload.cell?.id)?.slice(0, 128),
          detail: current?.outcome?.kind ?? current?.status,
        });
      });
      browser.on("error", () => host.terminate());
      host.on("error", () => browser.terminate());
      browser.on("close", () => host.close());
      host.on("close", (code, reason) => {
        if (code === 1006 || code === 1005) browser.terminate();
        else browser.close(code, reason);
      });
    });
  });

  let listening: Promise<unknown[]> | undefined;
  return {
    /** Returns a URL that opens the notebook through this host's proxy. */
    async open(file: string) {
      listening ??= EventEmitter.once(server.listen(0, "127.0.0.1"), "listening");
      await listening;
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("No debug port");
      origin = "http://127.0.0.1:" + address.port;
      return origin + basePath + "/?" + new URLSearchParams({ file });
    },
    /** Replays retained entries after the given sequence number, then streams live traffic. */
    subscribe(res: NodeHttp.ServerResponse, after: number) {
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-store",
      });
      res.write(`event: editors\ndata: ${editors}\n\n`);
      // Send older entries newest first so the debugger can insert them as one batch.
      const history = entries.filter((row) => row.seq > after);
      const recent = history.splice(-Trace.replayLimit);
      history.reverse();
      if (history.length)
        res.write(
          `id: ${history[0].seq}\nevent: history\ndata: ${JSON.stringify(history)}\n\n`,
        );
      for (const row of recent) res.write(encodeEntry(row));
      listeners.add(res);
      res.on("close", () => listeners.delete(res));
    },
    /** Disconnects editor tabs and subscribers and discards the trace. */
    close() {
      for (const listener of listeners) listener.end();
      listeners.clear();
      for (const socket of sockets.clients) socket.terminate();
      sockets.close();
      server.close();
      server.closeAllConnections();
      entries.length = 0;
    },
  };
}
