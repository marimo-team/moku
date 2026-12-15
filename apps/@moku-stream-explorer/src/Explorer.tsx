/** Explore unfiltered frames from a single host catalog or notebook. @module */
import * as React from "react";

import { useCapture } from "./capture/history.ts";
import { isResult } from "./capture/outputs.ts";
import {
  type Filters as CaptureFilters,
  indexCapture,
  queryCapture,
} from "./capture/query.ts";
import type { Source } from "./capture/stream.ts";
import { EventDetail } from "./components/EventJson.tsx";
import { Filters } from "./components/Filters.tsx";
import { useIdLinks } from "./components/IdLink.tsx";
import * as Preferences from "./preferences.ts";
import { OutputTraceback } from "./views/OutputTraceback.tsx";
import { Timeline } from "./views/Timeline.tsx";
import { Traces } from "./views/Traces.tsx";

import "./host-timeline.css";

/** Keep selection and filters when switching views. */
export function Explorer({ source }: { source: Source }) {
  const [view, setView] = React.useState(Preferences.savedView);
  function show(next: Preferences.View) {
    setView(next);
    Preferences.saveView(next);
  }
  const { connections, reconnect } = useCapture(source);
  const [selection, select] = React.useState<number | null>(null);
  const [expanded, setExpanded] = React.useState<ReadonlySet<number>>(new Set());
  const [filters, setFilters] = React.useState(() => Preferences.savedFilters(source));
  const { query } = filters;
  function saveFilters(next: CaptureFilters) {
    setFilters(next);
    Preferences.saveFilters(source, next);
  }
  const links = useIdLinks();
  const jumpTarget = React.useRef<number | null>(null);
  const capture = React.useMemo(() => indexCapture(connections), [connections]);
  const resultsOnly = view === "Output traceback";
  const result = React.useMemo(
    () => queryCapture(capture, filters, resultsOnly),
    [capture, filters, resultsOnly],
  );
  const latest = connections[0];
  const active = result.selected(selection);
  const execution = active && capture.origins.get(active.seq)?.execution;

  function jump(seq: number) {
    const connection = capture.connectionBySeq.get(seq);
    if (connection === undefined) return;
    // Reveal a hidden target without overwriting the saved filters.
    if (!result.matches.has(seq)) {
      setFilters({ query: "", facets: new Map() });
    }
    setExpanded((previous) => new Set(previous).add(connection));
    show("Timeline");
    jumpTarget.current = seq;
    select(seq);
  }
  React.useLayoutEffect(() => {
    if (jumpTarget.current === null) return;
    const button = document.getElementById(`frame-${jumpTarget.current}`);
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
      <Filters rows={capture.rows} filters={filters} onChange={saveFilters} />
      <div className="capture-count">
        {result.visible.length} of {result.total} {resultsOnly ? "results" : "frames"}
        {links.pinned && (
          <button onClick={() => links.pin(null)}>
            Unpin {links.pinned.type} {links.pinned.id}
          </button>
        )}
      </div>
      <div className="panels">
        {view === "Output traceback" ? (
          <OutputTraceback
            groups={result.groups}
            origins={capture.origins}
            selected={active?.seq}
            onSelect={select}
            onJump={jump}
          />
        ) : view === "Traces" ? (
          <Traces
            rows={result.visible}
            selected={active}
            links={links}
            query={query}
            onSelect={select}
          />
        ) : (
          <Timeline
            result={result}
            selected={active}
            links={links}
            query={query}
            expanded={expanded}
            onToggle={(id) =>
              setExpanded((previous) => {
                const next = new Set(previous);
                if (!next.delete(id)) next.add(id);
                return next;
              })
            }
            onSelect={select}
            onJump={jump}
          />
        )}
        <EventDetail row={active} query={query} links={links}>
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
        </EventDetail>
      </div>
      <nav className="capture-views" aria-label="Capture views">
        {Preferences.views.map((mode) => (
          <button key={mode} aria-pressed={mode === view} onClick={() => show(mode)}>
            {mode}
          </button>
        ))}
      </nav>
    </section>
  );
}
