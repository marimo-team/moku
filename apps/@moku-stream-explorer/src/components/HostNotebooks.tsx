/** Show the notebooks advertised by one discovered host. @module */
import type { HostSummary } from "@moku/proxy";
import * as React from "react";

import type { Source } from "../capture/stream.ts";
import { useCatalog } from "../catalog.ts";

/** List one host's catalog snapshot and open a notebook when its row is selected. */
export function HostNotebooks({
  host,
  onOpen,
}: {
  host: HostSummary;
  onOpen: (source: Source) => void;
}) {
  const heading = React.useId();
  const { notebooks, error } = useCatalog(host.id, "snapshot");
  return (
    <section className="host-notebooks" aria-labelledby={heading}>
      <h3 id={heading}>
        {host.name} <small>{new URL(host.url).host}</small>
      </h3>
      {error ? (
        <p role="alert">{error}</p>
      ) : !notebooks ? (
        <p role="status">Loading notebooks…</p>
      ) : notebooks.length === 0 ? (
        <p>No notebooks on this host.</p>
      ) : (
        <ul>
          {notebooks.map((notebook) => (
            <li key={notebook.id}>
              <button
                type="button"
                onClick={() =>
                  onOpen({ host: host.id, notebook: notebook.id, name: notebook.name })
                }
              >
                <span>{notebook.name}</span>
                {notebook.path && notebook.path !== notebook.name && (
                  <small>{notebook.path}</small>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
