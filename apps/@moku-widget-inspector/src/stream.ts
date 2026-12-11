/** Observe the widget experiment through Moku's authenticated host proxy. @module */
import * as Client from "@marimo-team/client";

/** Model event names accepted by this inspector. */
export const modelEvents = [
  "model",
  "model.update.requested",
  "model.update",
  "model.send.requested",
  "model.message",
  "model.removed",
] as const;

/** Open one notebook stream and retain the SDK's cursor and reconnect behavior. */
export function watch(
  host: string,
  notebook: string,
  onStatus: (status: string) => void,
) {
  const url = new URL(
    `/api/hosts/${encodeURIComponent(host)}/notebooks/${encodeURIComponent(notebook)}/events`,
    location.origin,
  );
  // The server filters by kind. Moku's pinned SDK filters extension events by full name.
  url.searchParams.set("kinds", "model");
  return new Client.NotebookEvents(Client.sse(url), { kinds: modelEvents, onStatus });
}

/** Correlation key for events caused by a host request. */
export function requestId(frame: Client.Frame): string {
  const id = field(frame.data, "request_id");
  return typeof id === "string" ? id : "";
}

/** Read a field without changing the received frame. */
export function field(value: unknown, name: string): unknown {
  return value && typeof value === "object"
    ? Object.getOwnPropertyDescriptor(value, name)?.value
    : undefined;
}

/** The envelope member that carries the widget identity. */
export function modelPayload(frame: Client.Frame): unknown {
  const payload = frame.event.endsWith(".requested")
    ? "request"
    : frame.event === "model.update"
      ? "update"
      : frame.event === "model.message"
        ? "message"
        : "model";
  return frame.event === "model.removed" ? frame.data : field(frame.data, payload);
}

/** Read the model ID from any of the six model event shapes. */
export function modelId(frame: Client.Frame): string {
  const id = field(modelPayload(frame), "id");
  return typeof id === "string" ? id : "";
}

/** Read the shared RPC envelope and match terminal replies to an observed call. */
export function rpcName(
  frame: Client.Frame,
  history: readonly { frame: Client.Frame; rpc: string }[],
): string {
  if (frame.event === "model.send.requested") {
    const message = field(field(frame.data, "request"), "message");
    const name = field(message, "function");
    return field(message, "contract") === "marimo.rpc.v1" &&
      field(message, "type") === "call" &&
      typeof name === "string"
      ? name
      : "";
  }
  if (frame.event !== "model.message") return "";
  const payload = field(field(frame.data, "message"), "payload");
  const type = field(payload, "type");
  if (
    field(payload, "contract") !== "marimo.rpc.v1" ||
    (type !== "result" && type !== "error")
  )
    return "";
  const model = modelId(frame);
  const request = requestId(frame);
  if (!model || !request) return "";
  for (let i = history.length - 1; i >= 0; i--) {
    const row = history[i];
    if (row.frame.event === "reset") break;
    if (
      row.frame.event === "model.send.requested" &&
      requestId(row.frame) === request &&
      modelId(row.frame) === model
    )
      return row.rpc;
  }
  return "";
}
