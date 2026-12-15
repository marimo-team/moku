/** Select a catalog or notebook from the discovered hosts. @module */
import type { HostSummary } from "@moku/proxy";
import * as React from "react";

import type { Source } from "../capture/stream.ts";
import { useCatalog } from "../catalog.ts";

/** Keep the selected notebook visible while its catalog loads. */
export function CapturePath({
  hosts,
  available,
  active,
  restore,
  navigateHost,
  onOpen,
}: {
  hosts: HostSummary[] | null;
  available?: HostSummary;
  active: Source | null;
  restore: Source | null;
  navigateHost: (id: string) => void;
  onOpen: (source: Source) => void;
}) {
  return (
    <header className="explorer-header">
      <div className="explorer-brand">
        <span className="mark" aria-hidden="true">
          ≋
        </span>
        <span>Moku</span>
        <span className="slash" aria-hidden="true">
          /
        </span>
        <h1>Host Stream Explorer</h1>
      </div>
      <nav className="capture-path" aria-label="Capture path">
        <div className="path-part">
          <small>Location</small>
          <button type="button" onClick={() => navigateHost("")}>
            Home
          </button>
        </div>
        <span className="slash" aria-hidden="true">
          /
        </span>
        <label className="path-part">
          <span id="host-label">Host</span>
          <select
            aria-labelledby="host-label"
            value={available?.id ?? ""}
            onChange={(event) => navigateHost(event.target.value)}
          >
            <option value="">Select host</option>
            {hosts?.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {hosts.some(
                  (other) => other.id !== entry.id && other.name === entry.name,
                )
                  ? entry.name + " · " + new URL(entry.url).host
                  : entry.name}
              </option>
            ))}
          </select>
        </label>
        <span className="slash" aria-hidden="true">
          /
        </span>
        {available ? (
          <NotebookPath
            key={available.id}
            host={available.id}
            active={active}
            restore={restore}
            onOpen={onOpen}
          />
        ) : (
          <label className="path-part">
            Notebook
            <select aria-label="Notebook" disabled>
              <option>Select notebook</option>
            </select>
          </label>
        )}
      </nav>
    </header>
  );
}

function NotebookPath({
  host,
  active,
  restore,
  onOpen,
}: {
  host: string;
  active: Source | null;
  restore: Source | null;
  onOpen: (source: Source) => void;
}) {
  const { notebooks, error } = useCatalog(host, "follow");
  const [choice, choose] = React.useState("");
  const value = active ? (active.notebook ?? "") : choice;
  const notebook = notebooks?.find((entry) => entry.id === value);
  const restoredName = notebooks?.find((entry) => entry.id === restore?.notebook)?.name;
  const canRestore =
    restore && (restore.notebook === null || restoredName !== undefined);
  React.useEffect(() => {
    if (canRestore && restore) onOpen({ ...restore, name: restoredName });
  }, [canRestore, restore, restoredName, onOpen]);
  function source(id: string): Source {
    return {
      host,
      notebook: id || null,
      name: notebooks?.find((entry) => entry.id === id)?.name,
    };
  }

  return (
    <>
      <label className="path-part">
        <span id="notebook-label">Notebook</span>
        <select
          aria-labelledby="notebook-label"
          value={value}
          onChange={(event) => {
            const id = event.target.value;
            choose(id);
            if (active) onOpen(source(id));
          }}
        >
          <option value="">Host catalog</option>
          {value && !notebook && <option value={value}>{active?.name ?? value}</option>}
          {notebooks?.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name}
            </option>
          ))}
        </select>
      </label>
      <div className="path-actions">
        {!active && (
          <button type="button" onClick={() => onOpen(source(value))}>
            Start capture
          </button>
        )}
      </div>
      {restore && notebooks && !canRestore && (
        <p role="status">
          The saved notebook is unavailable. Select a stream to start a capture.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
