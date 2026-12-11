/** Show the notebooks advertised by one discovered host. @module */
import * as Client from "@marimo-team/client";
import type { HostSummary } from "@moku/proxy";
import * as React from "react";

interface Notebook {
  id: string;
  name: string;
  path: string | null;
}

async function listNotebooks(host: string, signal: AbortSignal) {
  const url = new URL(`/api/hosts/${encodeURIComponent(host)}/events`, location.origin);
  const events = new Client.CatalogEvents(url, { kinds: ["notebook"], signal });
  const notebooks = new Map<string, Notebook>();
  // Stop at ready so browsing many hosts does not reserve a connection for each one.
  for await (const frame of events) {
    if (frame.event === "ready") break;
    if (frame.event === "reset") notebooks.clear();
    if (frame.event === "notebook.removed") notebooks.delete(frame.data.id);
    if (frame.event === "notebook")
      notebooks.set(frame.data.notebook.id, frame.data.notebook);
  }
  return [...notebooks.values()].sort(
    (a, b) =>
      a.name.localeCompare(b.name) || (a.path ?? "").localeCompare(b.path ?? ""),
  );
}

/** List one host's catalog snapshot and open a notebook when its row is selected. */
export function HostNotebooks({
  host,
  onOpen,
}: {
  host: HostSummary;
  onOpen: (notebook: Notebook) => void;
}) {
  const heading = React.useId();
  const [notebooks, setNotebooks] = React.useState<Notebook[]>();
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    const controller = new AbortController();
    void listNotebooks(host.id, controller.signal).then(
      (list) => {
        if (!controller.signal.aborted) setNotebooks(list);
      },
      (failure) => {
        if (!controller.signal.aborted) setError(String(failure));
      },
    );
    return () => controller.abort();
  }, [host.id]);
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
              <button type="button" onClick={() => onOpen(notebook)}>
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
