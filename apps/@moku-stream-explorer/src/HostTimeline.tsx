/** Explore unfiltered frames from a single host catalog or notebook. @module */
import * as React from "react";

import { isResult, resultOrigins } from "./outputs.ts";
import { OutputTraceback } from "./OutputTraceback.tsx";
import {
  type Filters,
  matchesFilters,
  parseFilters,
  serializeFilters,
} from "./timeline.ts";
import { TimelineFilters } from "./TimelineFilters.tsx";
import {
  TimelineDetail,
  TimelineEdges,
  TimelineRows,
  useTimelineLinks,
} from "./TimelineRows.tsx";
import { Traces } from "./Traces.tsx";
import { useCapture } from "./useCapture.ts";

import "./host-timeline.css";

/** Display the selected source's current connection above its earlier connections. */
export function HostTimeline({
  host,
  notebook,
}: {
  host: string;
  notebook: string | null;
}) {
  const [view, setView] = React.useState<"Timeline" | "Traces" | "Output traceback">(
    () => {
      try {
        const saved = localStorage.getItem("moku.stream-explorer.view");
        return saved === "Traces" || saved === "Output traceback" ? saved : "Timeline";
      } catch {
        return "Timeline";
      }
    },
  );
  function show(next: typeof view) {
    setView(next);
    try {
      localStorage.setItem("moku.stream-explorer.view", next);
    } catch {
      /* The selected view still works for this session. */
    }
  }
  const { connections, reconnect } = useCapture(host, notebook);
  const [selection, select] = React.useState<number | null>(null);
  const [expanded, setExpanded] = React.useState<ReadonlySet<number>>(new Set());
  const filterKey = "moku.stream-explorer.filters." + JSON.stringify([host, notebook]);
  const [{ query, facets }, setFilters] = React.useState<Filters>(() => {
    try {
      return parseFilters(localStorage.getItem(filterKey));
    } catch {
      return { query: "", facets: new Map() };
    }
  });
  function saveFilters(next: Filters) {
    setFilters(next);
    try {
      if (!next.query && !next.facets.size) {
        localStorage.removeItem(filterKey);
        return;
      }
      localStorage.setItem(filterKey, serializeFilters(next));
    } catch {
      /* The filters still work in memory. */
    }
  }
  const links = useTimelineLinks();
  const scroll = React.useRef<HTMLDivElement>(null);
  const jumpTarget = React.useRef<number | null>(null);

  const rows = React.useMemo(() => connections.flatMap((c) => c.rows), [connections]);
  const groups = React.useMemo(
    () =>
      connections.map((connection) => ({
        connection,
        visible: connection.rows.filter((row) => matchesFilters(row, query, facets)),
      })),
    [connections, query, facets],
  );
  const visible = React.useMemo(() => groups.flatMap((g) => g.visible), [groups]);
  const latest = connections[0];
  const selected = visible.find((r) => r.seq === selection);
  const active =
    view === "Output traceback"
      ? selected && isResult(selected)
        ? selected
        : visible.find(isResult)
      : selection === null
        ? groups[0]?.visible.at(-1)
        : (selected ?? visible[0]);
  const origins = React.useMemo(
    () => resultOrigins(...connections.map((c) => c.rows).reverse()),
    [connections],
  );
  const execution = active && origins.get(active.seq)?.execution;

  function jump(seq: number) {
    const group = groups.find((g) => g.connection.rows.some((row) => row.seq === seq));
    if (!group) return;
    if (!group.visible.some((row) => row.seq === seq)) {
      setFilters({ query: "", facets: new Map() });
    }
    setExpanded((previous) => new Set(previous).add(group.connection.id));
    show("Timeline");
    jumpTarget.current = seq;
    select(seq);
  }
  React.useLayoutEffect(() => {
    if (jumpTarget.current === null) return;
    const button = scroll.current?.querySelector<HTMLElement>(
      `#frame-${jumpTarget.current}`,
    );
    if (button) {
      button.focus({ preventScroll: true });
      button.scrollIntoView({ block: "nearest", inline: "nearest" });
      jumpTarget.current = null;
    }
  });

  return (
    <section className="host-timeline" aria-label={view}>
      <div className="section-head">
        <h2>{view}</h2>
        <span className="status" data-live={latest?.status === "Connected"}>
          {latest?.status ?? "Connecting"}
        </span>
        <button
          className="reconnect"
          onClick={() => {
            select(null);
            setExpanded(new Set());
            links.hover(null);
            reconnect();
          }}
        >
          Reconnect
        </button>
      </div>
      {view === "Traces" && (
        <p className="trace-help">
          Follow related frames by ID. Select a frame to inspect it or show it in
          Timeline.
        </p>
      )}
      {view === "Output traceback" && (
        <p className="trace-help">
          Inspect a result and follow it to the execution and cell source captured with
          it.
        </p>
      )}
      <TimelineFilters
        rows={rows}
        query={query}
        onQuery={(query) => saveFilters({ query, facets })}
        facets={facets}
        onFacets={(facets) => saveFilters({ query, facets })}
      />
      <div className="capture-count">
        {view === "Output traceback"
          ? `${visible.filter(isResult).length} of ${rows.filter(isResult).length} results`
          : `${visible.length} of ${rows.length} frames`}
        {links.pinned && (
          <button onClick={() => links.pin(null)}>
            Unpin {links.pinned.type} {links.pinned.id}
          </button>
        )}
      </div>
      <div className="panels">
        {view === "Output traceback" ? (
          <OutputTraceback
            groups={groups}
            origins={origins}
            selected={active?.seq}
            onSelect={select}
            onJump={jump}
          />
        ) : view === "Traces" ? (
          <Traces
            rows={visible}
            selected={active}
            links={links}
            query={query}
            onSelect={select}
          />
        ) : (
          <div className="frame-ledger">
            <div className="scroll" ref={scroll}>
              {groups.map(({ connection, visible: matching }, index) => {
                const open = !index || expanded.has(connection.id);
                const label = `Connection ${connection.id} · ${connection.started.toLocaleTimeString()} · ${matching.length} frames`;
                return (
                  <React.Fragment key={connection.id}>
                    {index === 1 && <h3 className="connection-heading">History</h3>}
                    {index === 0 ? (
                      <h3 className="connection-heading">
                        Latest connection <small>{label}</small>
                      </h3>
                    ) : (
                      <button
                        className="connection-toggle"
                        data-connection-start={connection.rows[0]?.seq}
                        data-connection-end={connection.rows.at(-1)?.seq}
                        aria-expanded={open}
                        onClick={() =>
                          setExpanded((previous) => {
                            const next = new Set(previous);
                            if (next.has(connection.id)) next.delete(connection.id);
                            else next.add(connection.id);
                            return next;
                          })
                        }
                      >
                        {open ? "▾" : "▸"} {label}
                      </button>
                    )}
                    {open &&
                      (matching.length ? (
                        <TimelineRows
                          rows={matching}
                          selected={active}
                          query={query}
                          links={links}
                          onSelect={select}
                        />
                      ) : (
                        <p className="empty">
                          {connection.rows.length
                            ? "No matching frames."
                            : "No frames received."}
                        </p>
                      ))}
                  </React.Fragment>
                );
              })}
            </div>
            <TimelineEdges
              rows={visible}
              scrollRef={scroll}
              links={links}
              onJump={jump}
            />
          </div>
        )}
        <TimelineDetail row={active} query={query} links={links}>
          {active &&
            isResult(active) &&
            (execution ? (
              <button onClick={() => jump(execution.seq)}>
                Show execution #{execution.seq}
              </button>
            ) : (
              <span>Execution unavailable in this connection.</span>
            ))}
          {active && <button onClick={() => jump(active.seq)}>Show in timeline</button>}
        </TimelineDetail>
      </div>
      <nav className="capture-views" aria-label="Capture views">
        {(["Timeline", "Traces", "Output traceback"] as const).map((mode) => (
          <button key={mode} aria-pressed={mode === view} onClick={() => show(mode)}>
            {mode}
          </button>
        ))}
      </nav>
    </section>
  );
}
