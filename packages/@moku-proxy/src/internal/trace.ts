/**
 * Metadata shared by Moku's editor proxy and debugger.
 *
 * @module
 */
import { Schema } from "effect";

/** Maximum number of entries retained by the proxy and each debugger. */
export const historyLimit = 2_000;

/** Number of recent entries to replay individually for time travel. */
export const replayLimit = 300;

/** One request, response, or event observed by the proxy. */
export const Entry = Schema.Struct({
  /** Sequence number used to resume the stream after a disconnect. */
  seq: Schema.Number,
  /** Time observed by the proxy, in milliseconds since the Unix epoch. */
  time: Schema.Number,
  /** A command is an outgoing HTTP request from the editor. */
  kind: Schema.Literals(["command", "response", "event"]),
  /** Host operation or event name. */
  name: Schema.String,
  /** Idempotency key for an HTTP exchange or the request ID carried by an event. */
  request: Schema.optionalKey(Schema.String),
  /** Cell ID when the event identifies a cell or its execution. */
  cell: Schema.optionalKey(Schema.String),
  /** HTTP method for a request, status for a response, or state or outcome for an event. */
  detail: Schema.optionalKey(Schema.String),
  /** Milliseconds from forwarding the request to receiving response headers. */
  duration: Schema.optionalKey(Schema.Number),
});
export type Entry = typeof Entry.Type;
