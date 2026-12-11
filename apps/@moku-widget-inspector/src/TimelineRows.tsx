/** Inspect recorded frames and follow typed references in a notebook or catalog. @module */
import * as React from "react";

import { EventJson } from "./EventJson.tsx";
import {
  gutterTrace,
  searchSummary,
  type TimelineRow,
  type TypedId,
} from "./timeline.ts";
import { Highlight } from "./TimelineFilters.tsx";

import "./timeline-rows.css";

function sameId(a: TypedId | null | undefined, b: TypedId | null | undefined) {
  return a != null && a.type === b?.type && a.id === b.id;
}

/** Share one pinned identity and a transient pointer or keyboard preview across the timeline. */
export function useTimelineLinks() {
  const [pinned, setPinned] = React.useState<TypedId | null>(null);
  const [hovered, setHovered] = React.useState<TypedId | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  const hover = React.useCallback((ref: TypedId | null) => {
    clearTimeout(timer.current);
    // Allow the pointer to reach an offscreen-match button before dismissing its preview.
    if (ref) setHovered(ref);
    else timer.current = setTimeout(() => setHovered(null), 200);
  }, []);
  const pin = React.useCallback((ref: TypedId | null) => {
    clearTimeout(timer.current);
    setHovered(null);
    setPinned((previous) => (sameId(previous, ref) ? null : ref));
  }, []);
  return { pinned, hovered, hover, pin };
}

type Links = ReturnType<typeof useTimelineLinks>;

/** Highlight or pin a typed protocol ID across capture views. */
export function IdLink({
  identity,
  links,
  query,
  json = false,
  compact = false,
}: {
  identity: TypedId;
  links: Links;
  query: string;
  json?: boolean;
  compact?: boolean;
}) {
  const name = identity.type + " " + identity.id;
  const display =
    compact && identity.id.length > 18 && !query.trim()
      ? identity.type + " " + identity.id.slice(0, 8) + "…" + identity.id.slice(-6)
      : name;
  return (
    <button
      type="button"
      className={json ? "tl-json-id" : "tl-ref"}
      data-id-type={identity.type}
      title={name}
      aria-label={`Pin ${name}`}
      aria-pressed={sameId(identity, links.pinned)}
      onClick={() => links.pin(identity)}
      onMouseEnter={() => links.hover(identity)}
      onMouseLeave={() => links.hover(null)}
      onFocus={() => links.hover(identity)}
      onBlur={() => links.hover(null)}
    >
      <Highlight text={json ? JSON.stringify(identity.id) : display} query={query} />
    </button>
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
  if (event.startsWith("model")) return "model";
  if (["cell", "analysis", "document", "notebook"].includes(event)) return "document";
  if (["run", "execution", "runtime"].includes(event)) return "runtime";
  if (["output", "console", "variable"].includes(event)) return "result";
  return "other";
}

/** Display one connection in arrival order, with request branches limited to this table. */
export function TimelineRows({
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
  const active = links.hovered ?? links.pinned;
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
          const related = row.refs.some((ref) => sameId(ref, active));
          const branch = row.refs.some((ref) => sameId(ref, trace?.ref));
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

/** Show the original envelope. Only fields with known protocol identities become links. */
export function TimelineDetail({
  row,
  query,
  links,
  children,
}: {
  row: TimelineRow | undefined;
  query: string;
  links: Links;
  children?: React.ReactNode;
}) {
  return (
    <aside className="tl-detail">
      <div className="detail-head">
        <h3>Event JSON</h3>
        <span>{row && `#${row.seq}`}</span>
      </div>
      {children}
      <pre>
        {row ? (
          <EventJson
            key={row.seq}
            frame={row.frame}
            presentation={{
              text: (text) => <Highlight text={text} query={query} />,
              reference: (path) => {
                const ref = row.refPaths.get(JSON.stringify(path));
                return (
                  ref && <IdLink identity={ref} links={links} query={query} json />
                );
              },
            }}
          />
        ) : (
          "Waiting for a frame…"
        )}
      </pre>
    </aside>
  );
}

interface Edge {
  count: number;
  target: number;
}

/** Offer jumps to hovered matches outside the viewport, including collapsed history. */
export function TimelineEdges({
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
    const matches = rows.filter((row) => row.refs.some((ref) => sameId(ref, hovered)));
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
