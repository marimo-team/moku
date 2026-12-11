import "@fontsource-variable/inter";
import * as Client from "@marimo-team/client";
import type { HostSummary } from "@moku/proxy";
import * as React from "react";
import { createRoot } from "react-dom/client";

import { useCatalog } from "./catalog.ts";
import { EventJson } from "./EventJson.tsx";
import { HostNotebooks } from "./HostNotebooks.tsx";
import { HostTimeline } from "./HostTimeline.tsx";
import { field, modelEvents, modelId, requestId, rpcName, watch } from "./stream.ts";

import "./style.css";

const key = new URLSearchParams(location.hash.slice(1)).get("key");
if (key) history.replaceState(null, "", location.pathname + location.search);

async function discover(): Promise<HostSummary[]> {
  const session = await fetch(
    "/api/session",
    key
      ? {
          method: "POST",
          headers: { Authorization: `Bearer ${key}` },
        }
      : {},
  );
  if (!session.ok)
    throw new Error(
      "Open the authenticated Host Stream Explorer link printed in the terminal.",
    );
  const result = await fetch("/api/hosts");
  if (!result.ok) throw new Error("Host discovery failed.");
  return result.json();
}

type View = "timeline" | "widgets";

function ViewPicker({
  view,
  onChange,
}: {
  view: View;
  onChange: (view: View) => void;
}) {
  return (
    <label>
      <span id="view-label">View</span>
      <select
        aria-labelledby="view-label"
        value={view}
        onChange={(event) =>
          onChange(event.target.value === "widgets" ? "widgets" : "timeline")
        }
      >
        <option value="timeline">Host timeline</option>
        <option value="widgets">Widget inspector</option>
      </select>
    </label>
  );
}

interface Source {
  host: string;
  notebook: string | null;
  name?: string;
  view: View;
}

const sourceKey = "moku.stream-explorer.source";

function savedSource(): Source | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(sourceKey) ?? "null");
    const host = field(value, "host");
    const notebook = field(value, "notebook");
    const view = field(value, "view");
    if (
      typeof host === "string" &&
      host &&
      (notebook === null || typeof notebook === "string") &&
      (view === "timeline" || (view === "widgets" && typeof notebook === "string"))
    )
      return { host, notebook, view };
  } catch {
    // Storage can be unavailable in private browsing.
  }
  return null;
}

function Inspector() {
  const [restore, setRestore] = React.useState(savedSource);
  const [active, setActive] = React.useState<Source | null>(null);
  const [hosts, setHosts] = React.useState<HostSummary[] | null>(null);
  const [host, setHost] = React.useState(restore?.host ?? "");
  const [revision, refresh] = React.useReducer((n: number) => n + 1, 0);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    let current = true;
    discover()
      .then((list) => {
        if (!current) return;
        setError("");
        setHosts(list);
      })
      .catch((e: Error) => {
        if (current) setError(e.message);
      });
    return () => {
      current = false;
    };
  }, [revision]);

  const open = React.useCallback((source: Source) => {
    setHost(source.host);
    setActive(source);
    setRestore(null);
    try {
      localStorage.setItem(sourceKey, JSON.stringify(source));
    } catch {
      // Capture remains available for the current visit.
    }
  }, []);
  const available = hosts?.find((entry) => entry.id === host);
  function navigateHost(id: string) {
    setActive(null);
    setRestore(null);
    setHost(id);
    try {
      localStorage.removeItem(sourceKey);
    } catch {
      // Navigation is still available when storage is disabled.
    }
  }

  return (
    <main>
      <header className="explorer-header">
        <div className="explorer-brand">
          <span className="mark" aria-hidden="true">
            ≋
          </span>
          <span>Moku</span>
          <span className="slash" aria-hidden="true">
            /
          </span>
          <h1>Host Stream Explorer</h1>
        </div>
        <nav className="capture-path" aria-label="Capture path">
          <div className="path-part">
            <small>Location</small>
            <button type="button" onClick={() => navigateHost("")}>
              Home
            </button>
          </div>
          <span className="slash" aria-hidden="true">
            /
          </span>
          <label className="path-part">
            <span id="host-label">Host</span>
            <select
              aria-labelledby="host-label"
              value={available?.id ?? ""}
              onChange={(event) => navigateHost(event.target.value)}
            >
              <option value="">Select host</option>
              {hosts?.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {hosts.some(
                    (other) => other.id !== entry.id && other.name === entry.name,
                  )
                    ? entry.name + " · " + new URL(entry.url).host
                    : entry.name}
                </option>
              ))}
            </select>
          </label>
          <span className="slash" aria-hidden="true">
            /
          </span>
          {available ? (
            <NotebookPath
              key={available.id}
              host={available.id}
              active={active}
              restore={restore}
              onOpen={open}
            />
          ) : (
            <label className="path-part">
              Notebook
              <select aria-label="Notebook" disabled>
                <option>Select notebook</option>
              </select>
            </label>
          )}
        </nav>
      </header>
      {error && <p role="alert">{error}</p>}
      {active ? (
        active.view === "widgets" && active.notebook !== null ? (
          <Timeline
            key={JSON.stringify([active.host, active.notebook])}
            host={active.host}
            notebook={active.notebook}
          />
        ) : (
          <HostTimeline
            key={JSON.stringify([active.host, active.notebook])}
            host={active.host}
            notebook={active.notebook}
          />
        )
      ) : (
        <section aria-label="Capture picker">
          <div className="section-head">
            <h2>Notebooks</h2>
            <button type="button" className="refresh-discovery" onClick={refresh}>
              Refresh hosts
            </button>
          </div>
          {hosts && restore && !available && (
            <p role="status">
              The saved host is unavailable. Select a stream to start a capture.
            </p>
          )}
          {hosts?.map((entry) => (
            <HostNotebooks
              key={JSON.stringify([entry.id, revision])}
              host={entry}
              onOpen={(notebook) =>
                open({
                  host: entry.id,
                  notebook: notebook.id,
                  name: notebook.name,
                  view: "timeline",
                })
              }
            />
          ))}
          {hosts?.length === 0 && (
            <p className="empty">Start a local marimo host, then refresh hosts.</p>
          )}
        </section>
      )}
    </main>
  );
}

function NotebookPath({
  host,
  active,
  restore,
  onOpen,
}: {
  host: string;
  active: Source | null;
  restore: Source | null;
  onOpen: (source: Source) => void;
}) {
  const { notebooks, error } = useCatalog(host);
  const [choice, choose] = React.useState("");
  const [draftView, setView] = React.useState<View>("timeline");
  const value = active ? (active.notebook ?? "") : choice;
  const notebook = notebooks?.find((entry) => entry.id === value);
  const restoredName = notebooks?.find((entry) => entry.id === restore?.notebook)?.name;
  const canRestore =
    restore && (restore.notebook === null || restoredName !== undefined);
  React.useEffect(() => {
    if (canRestore && restore) onOpen({ ...restore, name: restoredName });
  }, [canRestore, restore, restoredName, onOpen]);
  function source(id: string, view: View): Source {
    return {
      host,
      notebook: id || null,
      name: notebooks?.find((entry) => entry.id === id)?.name,
      view: id ? view : "timeline",
    };
  }

  return (
    <>
      <label className="path-part">
        <span id="notebook-label">Notebook</span>
        <select
          aria-labelledby="notebook-label"
          value={value}
          onChange={(event) => {
            const id = event.target.value;
            choose(id);
            if (active) onOpen(source(id, active.view));
          }}
        >
          <option value="">Host catalog</option>
          {value && !notebook && <option value={value}>{active?.name ?? value}</option>}
          {notebooks?.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name}
            </option>
          ))}
        </select>
      </label>
      <div className="path-actions">
        {value && (
          <ViewPicker
            view={active?.view ?? draftView}
            onChange={(view) => {
              setView(view);
              if (active) onOpen({ ...active, view });
            }}
          />
        )}
        {!active && (
          <button type="button" onClick={() => onOpen(source(value, draftView))}>
            Start capture
          </button>
        )}
      </div>
      {restore && notebooks && !canRestore && (
        <p role="status">
          The saved notebook is unavailable. Select a stream to start a capture.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}

type Row = { seq: number; phase: string; frame: Client.Frame; rpc: string };

function widgetOption(id: string, frame?: Client.Frame) {
  const model = field(frame?.data, "model");
  const label = field(field(model, "config"), "label");
  const contract = field(model, "contract");
  const type =
    typeof contract === "string"
      ? contract.replace(/^marimo\.ui\./, "").replace(/\.v\d+$/, "")
      : "widget";
  return (
    <option key={id} value={id}>
      {typeof label === "string" && label ? label + " · " : ""}
      {type} · {id}
    </option>
  );
}

type Highlight = { kind: "model" | "request"; id: string };

function highlightAt(
  target: EventTarget | null,
  includeRow = false,
): Highlight | undefined {
  if (!(target instanceof Element)) return;
  const link = target.closest<HTMLElement>("[data-model-link], [data-request-link]");
  if (link?.dataset.modelLink) return { kind: "model", id: link.dataset.modelLink };
  const request =
    link?.dataset.requestLink ??
    (includeRow
      ? target.closest<HTMLElement>("[data-request-row]")?.dataset.requestRow
      : undefined);
  if (request) return { kind: "request", id: request };
}
function Timeline({ host, notebook }: { host: string; notebook: string }) {
  const [rows, setRows] = React.useState<Row[]>([]);
  const [status, setStatus] = React.useState("connecting");
  const [selected, select] = React.useState<number | null>(null);
  const [widgets, setWidgets] = React.useState(new Map<string, Client.Frame>());
  const [widgetId, chooseWidget] = React.useState("");
  const [filter, setFilter] = React.useState("");
  const [eventType, setEventType] = React.useState("");
  const [streamPhase, setStreamPhase] = React.useState("");
  const [hovered, hover] = React.useState<Highlight>();
  const [focused, focus] = React.useState<Highlight>();
  const highlight = hovered ?? focused;
  const related = highlight?.kind === "request" ? highlight.id : "";
  const activeModel = highlight?.kind === "model" ? highlight.id : "";
  React.useEffect(() => {
    let seq = 0;
    let phase = "Snapshot";
    let ready = false;
    const events = watch(host, notebook, (next) => {
      setStatus(next);
      if (next === "connecting" && ready) phase = "Replay";
    });
    events.subscribe(
      (frame) => {
        if (frame.event === "reset") {
          phase = "Snapshot";
          ready = false;
        }
        if (frame.event === "model") {
          const id = modelId(frame);
          if (id) setWidgets((old) => new Map(old).set(id, frame));
        } else if (frame.event === "model.removed") {
          const id = modelId(frame);
          setWidgets((old) => {
            const next = new Map(old);
            next.delete(id);
            return next;
          });
        } else if (frame.event === "reset") {
          setWidgets(new Map());
        }
        const row = { seq: ++seq, phase, frame };
        setRows((old) => [...old.slice(-499), { ...row, rpc: rpcName(frame, old) }]);
        if (frame.event === "ready") {
          ready = true;
          phase = "Live";
        }
      },
      (error) => setStatus(String(error)),
    );
    return () => events.close();
  }, [host, notebook]);
  const history = React.useMemo(() => {
    const past = new Map<string, Client.Frame | undefined>();
    for (const { frame } of rows) {
      const id = modelId(frame);
      if (!id || widgets.has(id)) continue;
      if (frame.event === "model") past.set(id, frame);
      else if (!past.has(id)) past.set(id, undefined);
    }
    return past;
  }, [rows, widgets]);
  // A removed widget stays selected until its last event ages out.
  if (widgetId && !widgets.has(widgetId) && !history.has(widgetId)) chooseWidget("");
  const visible = rows.filter(
    ({ frame, phase, rpc }) =>
      (!eventType || frame.event === eventType) &&
      (!streamPhase || phase === streamPhase) &&
      (!widgetId || modelId(frame) === widgetId) &&
      [frame.event, rpc, modelId(frame), requestId(frame)].some(
        (v) => typeof v === "string" && v.toLowerCase().includes(filter.toLowerCase()),
      ),
  );
  const matches = related
    ? visible.filter(({ frame }) => requestId(frame) === related)
    : [];
  const first = matches[0]?.seq;
  const last = matches.at(-1)?.seq;
  const active = visible.find((r) => r.seq === selected) ?? visible.at(-1);
  const detail =
    active?.frame ??
    (!filter && !eventType && !streamPhase ? widgets.get(widgetId) : undefined);
  return (
    <section>
      <div className="section-head">
        <h2>Event stream</h2>
        <span className="status" data-live={status === "connected"}>
          {status}
        </span>
      </div>
      <div className="stream-filters">
        <label className="widget-picker">
          Widget
          <select
            value={widgetId}
            onChange={(e) => {
              chooseWidget(e.target.value);
              select(null);
            }}
          >
            <option value="">All widgets ({widgets.size})</option>
            {widgets.size > 0 && (
              <optgroup label="Current widgets">
                {Array.from(widgets, ([id, frame]) => widgetOption(id, frame))}
              </optgroup>
            )}
            {history.size > 0 && (
              <optgroup label="History">
                {Array.from(history, ([id, frame]) => widgetOption(id, frame))}
              </optgroup>
            )}
          </select>
        </label>
        <label>
          Event type
          <select value={eventType} onChange={(e) => setEventType(e.target.value)}>
            <option value="">All event types</option>
            {[...modelEvents, "ready", "reset"].map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Phase
          <select value={streamPhase} onChange={(e) => setStreamPhase(e.target.value)}>
            <option value="">All phases</option>
            {["Snapshot", "Live", "Replay"].map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
      </div>
      <div
        className="panels"
        onPointerOver={(e) => hover(highlightAt(e.target, true))}
        onPointerOut={(e) => hover(highlightAt(e.relatedTarget, true))}
        onFocus={(e) => {
          if (e.target.matches(":focus-visible")) hover(undefined);
          focus(highlightAt(e.target));
        }}
        onBlur={(e) => focus(highlightAt(e.relatedTarget))}
        onClick={(e) => {
          const link = highlightAt(e.target);
          if (link?.kind === "request") setFilter(link.id);
          if (link?.kind === "model") chooseWidget(link.id);
        }}
      >
        <div className="list">
          <div className="tools">
            <input
              type="search"
              aria-label="Filter events"
              placeholder="Filter by event, RPC, model or request…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            <span>
              {visible.length} / {rows.length}
            </span>
          </div>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th className="sequence">#</th>
                  <th>Event</th>
                  <th>RPC name</th>
                  <th>Model ID</th>
                  <th>Request ID</th>
                  <th>Phase</th>
                </tr>
              </thead>
              <tbody>
                {visible.map(({ frame, seq, phase, rpc }) => (
                  <tr
                    key={seq}
                    data-model-related={!!activeModel && modelId(frame) === activeModel}
                    data-request-row={requestId(frame) || undefined}
                    data-related={!!related && requestId(frame) === related}
                    data-selected={active?.seq === seq}
                    onClick={() => select(seq)}
                  >
                    <td className="sequence">
                      {first !== undefined &&
                        last !== undefined &&
                        seq >= first &&
                        seq <= last && (
                          <span
                            className="request-rail"
                            aria-hidden="true"
                            data-above={seq > first}
                            data-below={seq < last}
                          >
                            {requestId(frame) === related && (
                              <span
                                className={
                                  frame.event.endsWith(".requested")
                                    ? "request-origin"
                                    : "request-branch"
                                }
                              />
                            )}
                          </span>
                        )}
                      {seq}
                    </td>
                    <td>
                      <button
                        className="event"
                        data-event={frame.event}
                        onClick={() => select(seq)}
                      >
                        {frame.event}
                      </button>
                    </td>
                    <td className="rpc-name" title={rpc || undefined}>
                      {rpc || "—"}
                    </td>
                    <td className="model-id" title={modelId(frame)}>
                      {modelId(frame) ? (
                        <button
                          type="button"
                          className="model-link short-id"
                          data-model-link={modelId(frame)}
                          title={modelId(frame)}
                          aria-label={`Filter by widget ${modelId(frame)}`}
                        >
                          {modelId(frame)}
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      {requestId(frame) ? (
                        <button
                          className="request-link short-id"
                          type="button"
                          data-request-link={requestId(frame)}
                          title={requestId(frame)}
                          aria-label={`Filter by request ${requestId(frame)}`}
                        >
                          {requestId(frame)}
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>{phase}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!visible.length && (
              <p className="empty">
                {filter || widgetId || eventType || streamPhase
                  ? "No matching events in the retained history."
                  : "Waiting for the notebook stream…"}
              </p>
            )}
          </div>
        </div>
        <aside
          data-model-related={
            !!activeModel && detail && modelId(detail) === activeModel
          }
          data-related={!!related && detail && requestId(detail) === related}
        >
          <div className="detail-head">
            <h3>Event JSON</h3>
            {active && <span>#{active.seq}</span>}
          </div>
          <pre>
            {detail ? (
              <EventJson key={active?.seq ?? widgetId} frame={detail} />
            ) : (
              "Select an event to inspect it."
            )}
          </pre>
        </aside>
      </div>
    </section>
  );
}
createRoot(document.getElementById("root")!).render(<Inspector />);
