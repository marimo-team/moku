/** Explore the selected source's filtered frames by protocol identity. @module */
import * as React from "react";

import { groupTraces, type TimelineRow } from "./timeline.ts";
import { Highlight } from "./TimelineFilters.tsx";
import { IdLink, type useTimelineLinks } from "./TimelineRows.tsx";

const axes = ["execution", "request", "cell", "run", "model"] as const;

/** Select a member to inspect its original envelope in the shared detail pane. */
export function Traces({
  rows,
  selected,
  links,
  query,
  onSelect,
}: {
  rows: readonly TimelineRow[];
  selected?: TimelineRow;
  links: ReturnType<typeof useTimelineLinks>;
  query: string;
  onSelect: (seq: number) => void;
}) {
  const [axis, setAxis] = React.useState<(typeof axes)[number]>("execution");
  const groups = React.useMemo(() => groupTraces(rows, axis), [rows, axis]);
  const ref = links.hovered ?? links.pinned;
  return (
    <div className="trace-browser">
      <div className="trace-axis" role="group" aria-label="Group traces by">
        <span>Group by</span>
        {axes.map((field) => (
          <button
            key={field}
            aria-pressed={axis === field}
            onClick={() => setAxis(field)}
          >
            {field}
          </button>
        ))}
      </div>
      <div className="scroll trace-groups">
        {!groups.size && <p className="empty">No matching frames.</p>}
        {[...groups].map(([id, members]) => (
          <section className="trace-group" key={JSON.stringify(id)}>
            <h3>
              {id === null ? (
                `Without ${axis} ID`
              ) : (
                <IdLink identity={{ type: axis, id }} links={links} query={query} />
              )}
              <small>
                {members.length} {members.length === 1 ? "frame" : "frames"}
              </small>
            </h3>
            <div className="trace-members">
              {members.map((row) => (
                <button
                  key={row.seq}
                  aria-pressed={row.seq === selected?.seq}
                  data-trace-match={
                    !!ref &&
                    row.refs.some((r) => r.type === ref.type && r.id === ref.id)
                  }
                  onClick={() => onSelect(row.seq)}
                >
                  <Highlight text={`#${row.seq} ${row.frame.event}`} query={query} />
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
