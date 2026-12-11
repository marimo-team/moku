/** Preview recorded results and navigate to their supporting frames. @module */

import type { CaptureRow } from "./capture.ts";
import { isResult, type resultOrigins, resultPreview } from "./outputs.ts";
import { field } from "./stream.ts";

interface Group {
  connection: { id: number; rows: readonly CaptureRow[] };
  visible: readonly CaptureRow[];
}

function ResultGroup({
  group,
  selected,
  origins,
  onSelect,
  onJump,
}: {
  group: Group;
  selected?: number;
  origins: ReturnType<typeof resultOrigins>;
  onSelect: (seq: number) => void;
  onJump: (seq: number) => void;
}) {
  const results = group.visible.filter(isResult);
  if (!results.length) return null;
  return (
    <section>
      <h3 className="connection-heading">Connection {group.connection.id}</h3>
      {results.map((row) => {
        const origin = origins.get(row.seq);
        const source = origin?.source;
        const preview = resultPreview(row);
        const execution = field(origin?.execution.frame.data, "execution");
        const cell = field(execution, "cell_id");
        return (
          <article className="result-card" key={row.seq}>
            <h3>
              {typeof cell === "string" && <span>{cell} · </span>}
              {preview.label}
            </h3>
            {preview.image && (
              <img
                src={preview.image}
                loading="lazy"
                alt={`Recorded output from frame ${row.seq}`}
              />
            )}
            {preview.text !== undefined && <pre>{preview.text}</pre>}
            <div className="result-trail">
              <button
                aria-pressed={row.seq === selected}
                onClick={() => onSelect(row.seq)}
              >
                {row.frame.event === "console" ? "Console" : "Output"} #{row.seq}
              </button>
              <span aria-hidden="true">→</span>
              {origin ? (
                <button onClick={() => onJump(origin.execution.seq)}>
                  Execution #{origin.execution.seq}
                </button>
              ) : (
                <span>Execution unavailable</span>
              )}
              <span aria-hidden="true">→</span>
              {source ? (
                <button onClick={() => onJump(source.seq)}>
                  Cell source #{source.seq}
                </button>
              ) : (
                <span>Source unavailable</span>
              )}
            </div>
          </article>
        );
      })}
    </section>
  );
}

/** Display filtered results with evidence resolved from the full connection. */
export function OutputTraceback({
  groups,
  selected,
  origins,
  onSelect,
  onJump,
}: {
  groups: readonly Group[];
  selected?: number;
  origins: ReturnType<typeof resultOrigins>;
  onSelect: (seq: number) => void;
  onJump: (seq: number) => void;
}) {
  return (
    <div className="scroll output-results">
      {groups.map((group) => (
        <ResultGroup
          key={group.connection.id}
          group={group}
          origins={origins}
          selected={selected}
          onSelect={onSelect}
          onJump={onJump}
        />
      ))}
      {!groups.some((g) => g.visible.some(isResult)) && (
        <p className="empty">No output or console frames match this capture.</p>
      )}
    </div>
  );
}
