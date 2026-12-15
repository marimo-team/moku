/** Preview recorded results and navigate to their supporting frames. @module */

import { type resultOrigins, resultPreview } from "../capture/outputs.ts";
import type { QueryResult } from "../capture/query.ts";
import { field } from "../capture/stream.ts";

/** Trace matching results back to the execution and source in the full capture. */
export function OutputTraceback({
  groups,
  selected,
  origins,
  onSelect,
  onJump,
}: {
  groups: QueryResult["groups"];
  selected?: number;
  origins: ReturnType<typeof resultOrigins>;
  onSelect: (seq: number) => void;
  onJump: (seq: number) => void;
}) {
  return (
    <div className="scroll output-results">
      {groups.map(
        ({ connection, visible }) =>
          visible.length > 0 && (
            <section key={connection.id}>
              <h3 className="connection-heading">Connection {connection.id}</h3>
              {visible.map((row) => {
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
                        {row.frame.event === "console" ? "Console" : "Output"} #
                        {row.seq}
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
          ),
      )}
      {!groups.some((group) => group.visible.length) && (
        <p className="empty">No output or console frames match this capture.</p>
      )}
    </div>
  );
}
