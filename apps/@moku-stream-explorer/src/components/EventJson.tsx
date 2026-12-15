/** Inspect a received frame as syntax-highlighted, foldable JSON. @module */
import * as React from "react";

import type { TimelineRow } from "../capture/references.ts";
import { Highlight } from "./Filters.tsx";
import { IdLink, type Links } from "./IdLink.tsx";

function JsonValue({
  value,
  path,
  label,
  row,
  query,
  links,
}: {
  value: unknown;
  path: readonly (string | number)[];
  row: TimelineRow;
  query: string;
  links: Links;
  label: string;
}) {
  const longValue = typeof value === "string" && value.length > 600;
  const [expanded, setExpanded] = React.useState(!longValue);
  const depth = path.length;
  const text = (value: unknown) => (
    <Highlight text={JSON.stringify(value)} query={query} />
  );
  if (value === null || typeof value !== "object") {
    if (typeof value === "string") {
      const ref = row.refPaths.get(JSON.stringify(path));
      if (ref) return <IdLink identity={ref} links={links} query={query} json />;
      if (longValue) {
        return (
          <>
            <button
              className="json-fold"
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded
                ? "Collapse value"
                : `Show ${value.length.toLocaleString()} characters`}
            </button>
            {expanded && <span className="json-string">{text(value)}</span>}
          </>
        );
      }
    }
    const kind =
      typeof value === "string"
        ? "string"
        : typeof value === "number"
          ? "number"
          : "literal";
    return <span className={`json-${kind}`}>{text(value)}</span>;
  }

  const array = Array.isArray(value);
  const [open, close] = array ? ["[", "]"] : ["{", "}"];
  const entries = Object.entries(value);
  if (!entries.length)
    return (
      <>
        {open}
        {close}
      </>
    );
  const unit = array ? "item" : "field";
  const count = `${entries.length} ${unit}${entries.length === 1 ? "" : "s"}`;
  const indent = "  ".repeat(depth);
  return (
    <>
      <button
        type="button"
        className="json-fold"
        aria-expanded={expanded}
        aria-label={`${expanded ? "Collapse" : "Expand"} ${label} (${count})`}
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? open : `${open} … ${count} ${close}`}
      </button>
      {expanded && (
        <>
          {entries.map(([key, child], index) => (
            <React.Fragment key={key}>
              {"\n" + indent + "  "}
              {!array && (
                <>
                  <span className="json-key">{text(key)}</span>
                  {": "}
                </>
              )}
              <JsonValue
                value={child}
                path={[...path, array ? index : key]}
                row={row}
                query={query}
                links={links}
                label={array ? `${label}[${key}]` : key}
              />
              {index < entries.length - 1 && ","}
            </React.Fragment>
          ))}
          {"\n" + indent + close}
        </>
      )}
    </>
  );
}

/** Show the original envelope. Only fields with known protocol identities become links. */
export function EventDetail({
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
          <code>
            <JsonValue
              key={row.seq}
              row={row}
              value={row.frame}
              path={[]}
              label="event envelope"
              query={query}
              links={links}
            />
          </code>
        ) : (
          "Waiting for a frame…"
        )}
      </pre>
    </aside>
  );
}
