/** Display the newest connection above its collapsed history. @module */
import * as React from "react";

import { gutterTrace, searchSummary, type QueryResult } from "../capture/query.ts";
import { hasId, type TimelineRow } from "../capture/references.ts";
import { Highlight } from "../components/Filters.tsx";
import { IdLink, type Links } from "../components/IdLink.tsx";

import "../timeline-rows.css";

/** Preserve connection boundaries while searching and following IDs. */
export function Timeline({
  result,
  selected,
  links,
  query,
  expanded,
  onToggle,
  onSelect,
  onJump,
}: {
  result: QueryResult;
  selected?: TimelineRow;
  links: Links;
  query: string;
  expanded: ReadonlySet<number>;
  onToggle: (id: number) => void;
  onSelect: (seq: number) => void;
  onJump: (seq: number) => void;
}) {
  const { groups, visible } = result;
  const scroll = React.useRef<HTMLDivElement>(null);
  return (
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
                  onClick={() => onToggle(connection.id)}
                >
                  {open ? "▾" : "▸"} {label}
                </button>
              )}
              {open &&
                (matching.length ? (
                  <TimelineRows
                    rows={matching}
                    selected={selected}
                    query={query}
                    links={links}
                    onSelect={onSelect}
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
      <TimelineEdges rows={visible} scrollRef={scroll} links={links} onJump={onJump} />
    </div>
  );
}

function RowRefs({
  row,
  links,
  query,
}: {
  row: TimelineRow;
  links: Links;
  query: string;
}) {
  const id = React.useId();
  const trigger = React.useRef<HTMLButtonElement>(null);
  const panel = React.useRef<HTMLDivElement>(null);
  const [open, setOpen] = React.useState(false);
  React.useLayoutEffect(() => {
    if (!open || !panel.current || !trigger.current) return;
    const anchor = trigger.current.getBoundingClientRect();
    const menu = panel.current;
    const { width, height } = menu.getBoundingClientRect();
    menu.style.left =
      Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8)) + "px";
    menu.style.top =
      Math.max(
        8,
        anchor.bottom + height + 8 < window.innerHeight
          ? anchor.bottom + 4
          : anchor.top - height - 4,
      ) + "px";
    menu.querySelector("button")?.focus({ preventScroll: true });
    const close = (event: Event) => {
      if (!(event.target instanceof Node && menu.contains(event.target)))
        menu.hidePopover();
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);
  if (!row.refs.length) return "—";
  return (
    <div className="tl-refs">
      <IdLink identity={row.refs[0]} links={links} query={query} compact />
      {row.refs.length > 1 && (
        <>
          <button
            ref={trigger}
            type="button"
            className="tl-overflow"
            popoverTarget={id}
            aria-label={`Show ${row.refs.length - 1} more IDs for frame ${row.seq}`}
          >
            +{row.refs.length - 1}
          </button>
          <div
            ref={panel}
            className="tl-ref-list"
            id={id}
            popover="auto"
            onToggle={(e) => setOpen(e.newState === "open")}
          >
            <strong>Related IDs · #{row.seq}</strong>
            {row.refs.map((identity) => (
              <IdLink
                key={JSON.stringify([identity.type, identity.id])}
                identity={identity}
                links={links}
                query={query}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function family(event: string) {
  if (event.endsWith(".requested")) return "request";
  if (event === "reset" || event.endsWith(".removed")) return "reset";
  if (["cell", "analysis", "document", "notebook"].includes(event)) return "document";
  if (["run", "execution", "runtime"].includes(event)) return "runtime";
  if (["output", "console", "variable"].includes(event)) return "result";
  return "other";
}

/** Display one connection in arrival order, with request branches limited to this table. */
function TimelineRows({
  rows,
  selected,
  query,
  links,
  onSelect,
}: {
  rows: readonly TimelineRow[];
  selected: TimelineRow | undefined;
  query: string;
  links: Links;
  onSelect: (seq: number) => void;
}) {
  const [hoveredRow, setHoveredRow] = React.useState<TimelineRow>();
  const [focusedRow, setFocusedRow] = React.useState<TimelineRow>();
  const preview = hoveredRow ?? focusedRow;
  const trace = React.useMemo(
    () => gutterTrace(rows, preview, links.hovered),
    [rows, preview, links.hovered],
  );
  const first = trace?.members.at(0)?.seq;
  const last = trace?.members.at(-1)?.seq;
  const explicitOrigin =
    trace?.ref.type === "request"
      ? trace.members.find((row) => row.frame.event.endsWith(".requested"))?.seq
      : undefined;
  const origin = explicitOrigin ?? first;
  return (
    <table className="tl-table">
      {trace && (
        <caption className="rail-caption">
          <strong>
            {trace.ref.type === "request" ? "Request" : "Execution"} trace
          </strong>{" "}
          <code>{trace.ref.id}</code> · {trace.members.length} frames{" "}
          <span>
            ● {explicitOrigin ? "Request origin" : "First visible frame"} · → Related
            frame
          </span>
        </caption>
      )}
      <thead>
        <tr>
          {["#", "Event", "Summary", "Related IDs", "Delivery"].map((label) => (
            <th scope="col" key={label}>
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const event = row.frame.event;
          const related = hasId(row, links.active);
          const branch = hasId(row, trace?.ref);
          const summary = searchSummary(row, query);
          return (
            <tr
              key={row.seq}
              onMouseEnter={() => setHoveredRow(row)}
              onMouseLeave={() => setHoveredRow(undefined)}
              data-seq={row.seq}
              data-selected={row.seq === selected?.seq}
              data-tl-match={related}
              onClick={(e) => {
                if (
                  e.target instanceof Element &&
                  !e.target.closest("button,[popover]")
                )
                  onSelect(row.seq);
              }}
            >
              <td className="sequence">
                <span
                  className="request-rail"
                  aria-hidden="true"
                  data-above={
                    first !== undefined &&
                    last !== undefined &&
                    row.seq > first &&
                    row.seq <= last
                  }
                  data-below={
                    first !== undefined &&
                    last !== undefined &&
                    row.seq >= first &&
                    row.seq < last
                  }
                >
                  {branch && (
                    <i
                      className={
                        row.seq === origin ? "request-origin" : "request-branch"
                      }
                    />
                  )}
                </span>
                <Highlight text={String(row.seq)} query={query} />
              </td>
              <td>
                <button
                  type="button"
                  className="event"
                  onFocus={(event) => {
                    if (event.currentTarget.matches(":focus-visible"))
                      setFocusedRow(row);
                  }}
                  onBlur={() => setFocusedRow(undefined)}
                  id={`frame-${row.seq}`}
                  data-family={family(event)}
                  data-event={event}
                  aria-pressed={row.seq === selected?.seq}
                  onClick={() => onSelect(row.seq)}
                >
                  <Highlight text={event} query={query} />
                </button>
              </td>
              <td className="tl-summary" title={summary}>
                <Highlight text={summary || "—"} query={query} />
              </td>
              <td>
                <RowRefs row={row} links={links} query={query} />
              </td>
              <td>
                <Highlight text={row.delivery} query={query} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

interface Edge {
  count: number;
  target: number;
}

/** Offer jumps to hovered matches outside the viewport, including collapsed history. */
function TimelineEdges({
  rows,
  scrollRef,
  links,
  onJump,
}: {
  rows: readonly TimelineRow[];
  scrollRef: React.RefObject<HTMLDivElement | null>;
  links: Links;
  onJump: (seq: number) => void;
}) {
  const [edges, setEdges] = React.useState<{ above?: Edge; below?: Edge }>({});
  const hovered = links.hovered;
  React.useLayoutEffect(() => {
    const view = scrollRef.current;
    if (!view || !hovered) return;
    const matches = rows.filter((row) => hasId(row, hovered));
    const update = () => {
      const bounds = view.getBoundingClientRect();
      const headers = Array.from(
        view.querySelectorAll<HTMLElement>("[data-connection-start]"),
      );
      const next: { above?: Edge; below?: Edge } = {};
      for (const { seq } of matches) {
        const item = document.getElementById(`frame-${seq}`);
        const header =
          !item &&
          headers.find(
            (h) =>
              Number(h.dataset.connectionStart) <= seq &&
              seq <= Number(h.dataset.connectionEnd),
          );
        const el = item || header;
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const center = (rect.top + rect.bottom) / 2;
        // Frames in collapsed history remain reachable from its header position.
        const edge =
          center < bounds.top
            ? "above"
            : center > bounds.bottom || header
              ? "below"
              : undefined;
        if (edge) {
          const count = next[edge]?.count ?? 0;
          const target = edge === "above" ? seq : (next[edge]?.target ?? seq);
          next[edge] = { count: count + 1, target };
        }
      }
      setEdges(next);
    };
    update();
    const resize = new ResizeObserver(update);
    resize.observe(view);
    const mutation = new MutationObserver(update);
    mutation.observe(view, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-expanded"],
    });
    view.addEventListener("scroll", update);
    return () => {
      resize.disconnect();
      mutation.disconnect();
      view.removeEventListener("scroll", update);
    };
  }, [hovered, rows, scrollRef]);
  if (!hovered) return null;
  return (["above", "below"] as const).map((direction) => {
    const edge = edges[direction];
    if (!edge) return null;
    const label = `${edge.count} ${edge.count === 1 ? "frame" : "frames"} ${direction}`;
    return (
      <button
        type="button"
        key={direction}
        className={`tl-edge ${direction}`}
        aria-label={`${label} for ${hovered.type} ${hovered.id}. Jump to frame ${edge.target}`}
        onFocus={() => links.hover(hovered)}
        onMouseEnter={() => links.hover(hovered)}
        onBlur={() => links.hover(null)}
        onMouseLeave={() => links.hover(null)}
        onClick={() => onJump(edge.target)}
      >
        {direction === "above" ? "↑" : "↓"} {label}
      </button>
    );
  });
}
