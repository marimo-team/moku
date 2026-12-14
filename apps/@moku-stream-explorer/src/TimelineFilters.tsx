/** Controls for searching a local capture and combining event, delivery and identity filters. @module */
import * as React from "react";

import type { Facets, TimelineRow } from "./timeline.ts";

import "./timeline-filters.css";

/** Mark literal matches and preserve their original spelling. */
export function Highlight({ text, query }: { text: string; query: string }) {
  const term = query.trim();
  if (!term) return text;
  const pattern = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
  const nodes: React.ReactNode[] = [];
  let start = 0;
  for (const match of text.matchAll(pattern)) {
    nodes.push(
      text.slice(start, match.index),
      <mark key={match.index}>{match[0]}</mark>,
    );
    start = match.index + match[0].length;
  }
  return (
    <>
      {nodes}
      {text.slice(start)}
    </>
  );
}

function filterChoices(rows: readonly TimelineRow[]) {
  const choices = new Map<string, Set<string>>([
    ["event", new Set()],
    ["delivery", new Set()],
  ]);
  function add(field: string, value: string) {
    let values = choices.get(field);
    if (!values) {
      values = new Set();
      choices.set(field, values);
    }
    values.add(value);
  }
  for (const row of rows) {
    add("event", row.frame.event);
    add("delivery", row.delivery);
    for (const ref of row.refs) add(ref.type, ref.id);
  }
  return choices;
}

function label(field: string) {
  if (field === "event") return "Event kind";
  if (field === "delivery") return "Delivery";
  return field + " ID";
}

/** Render controlled filters against all retained rows, including currently hidden rows. */
export function TimelineFilters({
  rows,
  query,
  onQuery,
  facets,
  onFacets,
}: {
  rows: readonly TimelineRow[];
  query: string;
  onQuery: (value: string) => void;
  facets: Facets;
  onFacets: (value: Facets) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const choices = React.useMemo(() => filterChoices(open ? rows : []), [open, rows]);
  const [field, setField] = React.useState("event");
  const activeField = choices.has(field) ? field : "event";
  const filterPanel = React.useId();
  const trigger = React.useRef<HTMLButtonElement>(null);
  const selected = [...facets].flatMap(([field, values]) =>
    Array.from(values, (value) => ({ field, value })),
  );

  function toggle(field: string, value: string) {
    const next = new Map(facets);
    const values = new Set(next.get(field));
    if (values.has(value)) values.delete(value);
    else values.add(value);
    if (values.size) next.set(field, values);
    else next.delete(field);
    onFacets(next);
  }

  return (
    <div className="timeline-filters">
      <div className="timeline-search">
        <input
          type="search"
          aria-label="Search frames"
          placeholder="Search events, IDs, or payloads"
          value={query}
          onChange={(e) => onQuery(e.currentTarget.value)}
        />
        <button
          type="button"
          aria-expanded={open}
          aria-controls={filterPanel}
          ref={trigger}
          onClick={() => setOpen(!open)}
        >
          Filters{selected.length > 0 && ` (${selected.length})`}
        </button>
      </div>
      {open && (
        <div
          className="timeline-filter-panel"
          id={filterPanel}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setOpen(false);
              trigger.current?.focus();
            }
          }}
        >
          <label>
            Field
            <select
              value={activeField}
              onChange={(e) => setField(e.currentTarget.value)}
            >
              {[...choices.keys()].map((key) => (
                <option key={key} value={key}>
                  {label(key)}
                </option>
              ))}
            </select>
          </label>
          <fieldset>
            <legend>Include any checked value</legend>
            <div className="timeline-filter-values">
              {[...(choices.get(activeField) ?? [])].sort().map((value) => (
                <label key={value}>
                  <input
                    type="checkbox"
                    value={value}
                    checked={facets.get(activeField)?.has(value) ?? false}
                    onChange={() => toggle(activeField, value)}
                  />
                  {value}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      )}
      {selected.length > 0 && (
        <div aria-label="Active filters" className="timeline-filter-chips">
          {selected.map(({ field, value }) => (
            <button
              type="button"
              key={JSON.stringify([field, value])}
              aria-label={`Remove ${label(field)} ${value}`}
              onClick={() => toggle(field, value)}
            >
              {label(field)} {value} ×
            </button>
          ))}
          <button type="button" onClick={() => onFacets(new Map())}>
            Clear filters
          </button>
        </div>
      )}
    </div>
  );
}
