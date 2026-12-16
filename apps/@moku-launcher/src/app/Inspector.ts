/** Observe the editor's traffic without issuing notebook commands. @module */
import { Mount, Subscription, UiSchema } from "@effect/ui";
import { Autocomplete, Button, VirtualList } from "@effect/ui-kit";
import { Html } from "@effect/ui/html";
import * as Trace from "@moku/proxy/internal/trace";
import { Effect, Queue, Redacted, Schema, Stream } from "effect";

const Filter = Schema.Literals(["Host protocol", "Operations", "All"]);
const kindLabel = { command: "request", response: "response", event: "event" } as const;
const detailLabel = {
  command: "Method",
  response: "HTTP status",
  event: "State",
} as const;
const qualifier = /(?<!\S)(kind|event|object|op|operation|status):/i;
// Keep the history out of DevTools snapshots. Each live message carries its own entry.
const History = Schema.Redacted(Schema.Array(Trace.Entry));
const observation = { entry: Trace.Entry };
const Message = UiSchema.TaggedEnum({
  RequestedRuntimeInterrupt: observation,
  AcceptedRuntimeInterrupt: observation,
  RejectedRuntimeInterrupt: observation,
  RequestedRuntimeRun: observation,
  AcceptedRuntimeRun: observation,
  RequestedNotebookEdit: observation,
  AppliedNotebookEdit: observation,
  ReceivedEditorNotification: observation,
  ReceivedExecution: observation,
  ReceivedCell: observation,
  ReceivedDocument: observation,
  ReceivedRun: observation,
  ReceivedOutput: observation,
  ReceivedVariable: observation,
  ReceivedConsole: observation,
  CancelledExecution: observation,
  StartedExecution: observation,
  SentCommand: observation,
  ReceivedResponse: observation,
  ReceivedEvent: observation,
  LoadedHistory: { entries: History },
  ChangedEditorCount: { count: Schema.Number },
  UpdatedSearch: { value: Schema.String, caret: Schema.Number },
  MovedCaret: { caret: Schema.Number },
  SelectedEntry: { seq: Schema.Number },
  ClickedClear: {},
  ChangedFilter: { filter: Filter },
});

// Autocomplete owns keyboard navigation. Track the caret so a pick replaces just one term.
const SearchCaret = Mount.makeStream(
  "SearchCaret",
  { args: { caret: Schema.Number, search: Schema.String } },
  (input: HTMLInputElement, _, changes) =>
    Stream.merge(
      Stream.fromEventListener(input, "input").pipe(
        Stream.map(() => Message.MovedCaret({ caret: input.selectionStart ?? -1 })),
      ),
      changes.pipe(
        Stream.tap(({ caret, search }) =>
          Effect.sync(() => {
            if (caret >= 0 && caret !== input.selectionStart)
              input.setSelectionRange(caret, caret);
            if (
              "createValueRange" in input &&
              typeof input.createValueRange === "function"
            ) {
              const highlight = new Highlight();
              for (const match of search.matchAll(new RegExp(qualifier, "gi"))) {
                highlight.add(
                  input.createValueRange(match.index, match.index + match[0].length),
                );
              }
              CSS.highlights.set("moku-filter", highlight);
            }
          }),
        ),
        Stream.drain,
        Stream.ensuring(Effect.sync(() => CSS.highlights?.delete("moku-filter"))),
      ),
    ),
);

// Replaying these messages updates the log without repeating notebook operations.
function toMessage(entry: Trace.Entry) {
  const row = { entry };
  switch (entry.kind) {
    case "command":
      if (entry.name === "runtime.interrupt")
        return Message.RequestedRuntimeInterrupt(row);
      if (entry.name === "runtime.run") return Message.RequestedRuntimeRun(row);
      if (entry.name === "notebook.edit") return Message.RequestedNotebookEdit(row);
      return Message.SentCommand(row);
    case "response":
      if (entry.name === "runtime.interrupt") {
        if (entry.detail === "202") return Message.AcceptedRuntimeInterrupt(row);
        if (entry.detail?.startsWith("4")) return Message.RejectedRuntimeInterrupt(row);
      }
      if (entry.name === "runtime.run" && entry.detail === "202")
        return Message.AcceptedRuntimeRun(row);
      if (entry.name === "notebook.edit" && entry.detail === "200")
        return Message.AppliedNotebookEdit(row);
      return Message.ReceivedResponse(row);
    case "event":
      if (entry.name === "marimo") return Message.ReceivedEditorNotification(row);
      if (entry.name === "cell") return Message.ReceivedCell(row);
      if (entry.name === "document") return Message.ReceivedDocument(row);
      if (entry.name === "run") return Message.ReceivedRun(row);
      if (entry.name === "output") return Message.ReceivedOutput(row);
      if (entry.name === "variable") return Message.ReceivedVariable(row);
      if (entry.name === "console") return Message.ReceivedConsole(row);
      if (entry.name === "execution") {
        if (entry.detail === "running") return Message.StartedExecution(row);
        if (entry.detail === "cancelled") return Message.CancelledExecution(row);
        return Message.ReceivedExecution(row);
      }
      return Message.ReceivedEvent(row);
  }
}

const decodeEntry = Schema.decodeUnknownSync(Schema.fromJsonString(Trace.Entry));
const decodeHistory = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Array(Trace.Entry)),
);

function traceMessages(url: string) {
  return Stream.callback<typeof Message.Type>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const source = new EventSource(url);
        const send = (msg: typeof Message.Type) => Queue.offerUnsafe(queue, msg);
        source.addEventListener("editors", ({ data }) => {
          send(Message.ChangedEditorCount({ count: Number(data) }));
        });
        source.addEventListener("history", ({ data }) => {
          send(Message.LoadedHistory({ entries: Redacted.make(decodeHistory(data)) }));
        });
        source.onmessage = ({ data }) => send(toMessage(decodeEntry(data)));
        source.onerror = () => send(Message.ChangedEditorCount({ count: -1 }));
        return source;
      }),
      (source) => Effect.sync(() => source.close()),
    ),
  );
}

const Model = Schema.Struct({
  editors: Schema.Number,
  entries: History,
  selected: Schema.NullOr(Schema.Number),
  filter: Filter,
  search: Schema.String,
  caret: Schema.Number,
});

const clock = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  fractionalSecondDigits: 3,
});

/**
 * Shows the editor trace at `url`, newest first.
 *
 * Clearing the view leaves the proxy's history intact. Reopening the debugger
 * restores the entries the proxy still holds.
 */
export const Inspector = Html.component({
  name: "Inspector",
  props: Schema.Struct({ url: Schema.String }),
  model: Model,
  message: Message,
}).make({
  init: () => ({
    editors: 0,
    entries: Redacted.make([]),
    selected: null,
    search: "",
    caret: -1,
    filter: "Host protocol",
  }),
  subscriptions: ({ props }) => [
    Subscription.make("traffic", props.url, traceMessages),
  ],
  update: ($, msg) => {
    switch (msg._tag) {
      case "ChangedEditorCount":
        return $.evolve({ editors: msg.count });
      case "UpdatedSearch":
        return $.evolve({ search: msg.value, caret: msg.caret });
      case "MovedCaret":
        return $.evolve({ caret: msg.caret });
      case "ChangedFilter":
        return $.evolve({ filter: msg.filter });
      case "SelectedEntry":
        return $.evolve({ selected: msg.seq });
      case "ClickedClear":
        return $.evolve({ entries: Redacted.make([]), selected: null });
      default:
        return $.evolve({
          entries: (entries) => {
            const incoming =
              msg._tag === "LoadedHistory" ? Redacted.value(msg.entries) : [msg.entry];
            return Redacted.make([
              ...incoming,
              ...Redacted.value(entries).slice(0, Trace.historyLimit - incoming.length),
            ]);
          },
        });
    }
  },
  view: (h, model) => {
    const { search, caret } = model;
    const terms = search.toLowerCase().match(/\S+/g) ?? [];
    // Values within a field are alternatives. Each field and plain word must match.
    const filters = new Map<string, Set<string>>();
    const words: string[] = [];
    for (const term of terms) {
      const match = qualifier.exec(term);
      if (!match) {
        words.push(term);
        continue;
      }
      const key =
        match[1] === "object" ? "event" : match[1] === "operation" ? "op" : match[1];
      const values = filters.get(key) ?? new Set<string>();
      for (const value of term.slice(match[0].length).split(","))
        if (value) values.add(value);
      filters.set(key, values);
    }
    const before = search.slice(0, caret);
    const token = caret < 0 ? "" : (/\S+$/.exec(before)?.[0] ?? "");
    const start = before.length - token.length;
    const rest = search.slice(caret).replace(/^\S+/, "");
    const [key, prefix] = token.toLowerCase().split(":");
    const choices = new Set<string>();
    const entries = Redacted.value(model.entries);
    const rows = entries.filter((entry) => {
      if (model.filter === "Operations" && entry.kind === "event") return false;
      if (model.filter === "Host protocol" && entry.name === "marimo") return false;
      if (!terms.length) return true;
      const fields: Record<string, string | undefined> = {
        kind: kindLabel[entry.kind],
        [entry.kind === "event" ? "event" : "op"]: entry.name,
        status: entry.kind === "command" ? undefined : entry.detail,
      };
      const suggestion = fields[key];
      if (
        prefix !== undefined &&
        typeof suggestion === "string" &&
        suggestion.startsWith(prefix)
      )
        choices.add(suggestion);
      for (const [key, allowed] of filters) {
        if (allowed.size && !allowed.has(fields[key] ?? "")) return false;
      }
      return words.every((word) =>
        [entry.name, entry.detail, entry.cell, entry.request, fields.kind].some(
          (field) => field?.toLowerCase().includes(word),
        ),
      );
    });
    const options =
      prefix === undefined
        ? ["event", "op", "kind", "status"]
            .filter((field) => key && field.startsWith(key))
            .map((field) => field + ":")
        : [...choices].sort();
    const items = options.map((value) => {
      const term = prefix === undefined ? value : key + ":" + value + (rest ? "" : " ");
      return { value, label: search.slice(0, start) + term + rest };
    });
    const current =
      model.selected === null
        ? rows[0]
        : (rows.find((row) => row.seq === model.selected) ?? rows[0]);
    const status =
      model.editors < 0
        ? "Disconnected"
        : model.editors
          ? `Live · ${model.editors} editor${model.editors === 1 ? "" : "s"}`
          : "Waiting for editor";
    return h.div(
      h.div.class("debug-toolbar").children(
        h.span.attr("data-live", String(model.editors > 0)).children(status),
        Autocomplete(h, {
          props: {
            open: items.length > 0,
            items,
            value: search,
            filter: "none",
            autoHighlight: true,
            align: "start",
            sideOffset: 4,
          },
          onEmit: {
            Updated: ({ value, reason }) =>
              Message.UpdatedSearch({
                value,
                caret: reason === "item-press" ? value.length - rest.length : -1,
              }),
            RequestedClose: ({ reason }) =>
              reason === "item-press" ? undefined : Message.MovedCaret({ caret: -1 }),
            RequestedOpen: () => undefined,
            Highlighted: () => undefined,
            Settled: () => undefined,
          },
          view: (box) => {
            const input = box.input(
              h.input
                .attrs({
                  placeholder: "Filter traffic or try event:run",
                  "aria-label": "Filter traffic",
                })
                .onMount(SearchCaret({ caret, search })),
            );
            const list = box
              .list(h.div.attr("aria-label", "Traffic filters"))
              .children(
                box.items.map(({ value }) =>
                  box
                    .item({ element: h.div, value })
                    .children(value.endsWith(":") ? h.b(value) : value),
                ),
              );
            return h.div
              .class("debug-search")
              .children(
                box.inputGroup(h.div).children(input),
                box
                  .positioner(h.div.class("open-menu debug-suggestions"))
                  .children(box.popup(h.div).children(list)),
              );
          },
        }),
        ...Filter.literals.map((filter) =>
          Button(h, { onPress: Message.ChangedFilter({ filter }) })
            .attr("aria-pressed", String(model.filter === filter))
            .children(filter),
        ),
        Button(h, { onPress: Message.ClickedClear() }).children("Clear"),
      ),
      h.div.class("debug-panes").children(
        VirtualList(h, {
          props: { count: rows.length, itemSize: 31, measure: false, initialCount: 30 },
          view: (list) =>
            list.viewport(h.div.class("debug-rows")).children(
              h.div
                .class("debug-columns")
                .children(
                  h.span("Time"),
                  h.span("Kind"),
                  h.span("Operation or event"),
                  h.span("Detail"),
                  h.span("Request ID"),
                ),
              list.list(h.div).children(
                list.items.map((index) => {
                  const row = rows[index];
                  return list
                    .item({ element: h.div.key(String(row.seq)), index })
                    .children(
                      Button(h, { onPress: Message.SelectedEntry({ seq: row.seq }) })
                        .attrs({
                          "data-kind": kindLabel[row.kind],
                          "aria-pressed": String(current?.seq === row.seq),
                        })
                        .children(
                          h.time(clock.format(row.time)),
                          h.b(kindLabel[row.kind]),
                          h.strong(row.name),
                          h.span(row.detail ?? ""),
                          h.span(row.request?.slice(0, 8) ?? ""),
                        ),
                    );
                }),
              ),
              !rows.length &&
                h.p
                  .class("empty-state")
                  .children(
                    terms.length
                      ? "No matching traffic."
                      : "Run or edit a cell in the marimo tab to see traffic.",
                  ),
            ),
        }),
        current &&
          h.aside(
            h.h2(`${kindLabel[current.kind]} details`),
            h.h3(current.name),
            h.dl(
              h.dt("Time"),
              h.dd(clock.format(current.time)),
              current.detail && h.dt(detailLabel[current.kind]),
              current.detail && h.dd(current.detail),
              current.cell && h.dt("Cell ID"),
              current.cell && h.dd(current.cell),
              current.duration !== undefined && h.dt("Response time"),
              current.duration !== undefined && h.dd(`${current.duration} ms`),
              current.request && h.dt("Request ID"),
              current.request &&
                h.dd(
                  Button(h, {
                    onPress: Message.UpdatedSearch({
                      value: current.request,
                      caret: -1,
                    }),
                  })
                    .attr("title", "Filter by request ID")
                    .children(current.request),
                ),
            ),
          ),
      ),
      h.small(
        `${rows.length} of ${entries.length} entries · Newest first · Metadata only`,
      ),
    );
  },
});
