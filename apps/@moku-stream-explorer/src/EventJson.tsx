/** Inspect a received frame as syntax-highlighted, foldable JSON. @module */
import type { Frame } from "@marimo-team/client";
import * as React from "react";

interface JsonPresentation {
  text: (value: string) => React.ReactNode;
  reference: (path: readonly (string | number)[], value: string) => React.ReactNode;
}

function JsonValue({
  value,
  path,
  label,
  presentation,
}: {
  value: unknown;
  path: readonly (string | number)[];
  presentation: JsonPresentation;
  label: string;
}) {
  const longValue = typeof value === "string" && value.length > 600;
  const [expanded, setExpanded] = React.useState(!longValue);
  const depth = path.length;
  const { text } = presentation;
  if (value === null || typeof value !== "object") {
    if (typeof value === "string") {
      const link = presentation.reference(path, value);
      if (link) return link;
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
            {expanded && (
              <span className="json-string">{text(JSON.stringify(value))}</span>
            )}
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
    return <span className={`json-${kind}`}>{text(JSON.stringify(value))}</span>;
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
                  <span className="json-key">{text(JSON.stringify(key))}</span>
                  {": "}
                </>
              )}
              <JsonValue
                value={child}
                path={[...path, array ? index : key]}
                presentation={presentation}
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

/** Display the full event on selection and let the reader fold individual branches. */
export const EventJson = React.memo(function EventJson({
  frame,
  presentation,
}: {
  frame: Frame;
  presentation: JsonPresentation;
}) {
  return (
    <code>
      <JsonValue
        value={frame}
        path={[]}
        presentation={presentation}
        label="event envelope"
      />
    </code>
  );
});
