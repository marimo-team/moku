/** Inspect a received frame as syntax-highlighted, foldable JSON. @module */
import type { Frame } from "@marimo-team/client";
import * as React from "react";

import { modelPayload } from "./stream.ts";

function JsonValue({
  value,
  depth,
  label,
  identityOwner,
  isModelId = false,
}: {
  value: unknown;
  depth: number;
  label: string;
  identityOwner: unknown;
  isModelId?: boolean;
}) {
  const [expanded, setExpanded] = React.useState(true);
  if (value === null || typeof value !== "object") {
    if (
      (isModelId || (depth === 2 && label === "request_id")) &&
      typeof value === "string" &&
      value
    ) {
      return (
        <button
          type="button"
          className={isModelId ? "model-link json-string" : "request-link json-string"}
          data-request-link={isModelId ? undefined : value}
          data-model-link={isModelId ? value : undefined}
          title={isModelId ? "Filter by this widget" : "Filter by this request"}
        >
          {JSON.stringify(value)}
        </button>
      );
    }
    const kind =
      typeof value === "string"
        ? "string"
        : typeof value === "number"
          ? "number"
          : "literal";
    return <span className={`json-${kind}`}>{JSON.stringify(value)}</span>;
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
                  <span className="json-key">{JSON.stringify(key)}</span>
                  {": "}
                </>
              )}
              <JsonValue
                value={child}
                identityOwner={identityOwner}
                isModelId={value === identityOwner && key === "id"}
                depth={depth + 1}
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
export const EventJson = React.memo(function EventJson({ frame }: { frame: Frame }) {
  return (
    <code>
      <JsonValue
        value={frame}
        identityOwner={modelPayload(frame)}
        depth={0}
        label="event envelope"
      />
    </code>
  );
});
