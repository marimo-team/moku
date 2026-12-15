import "@fontsource-variable/inter";
import type { HostSummary } from "@moku/proxy";
import * as React from "react";
import { createRoot } from "react-dom/client";

import { field } from "./capture/stream.ts";
import { useCatalog } from "./catalog.ts";
import { discover } from "./discovery.ts";
import { HostNotebooks } from "./HostNotebooks.tsx";
import { HostTimeline } from "./HostTimeline.tsx";

import "./style.css";

const key = new URLSearchParams(location.hash.slice(1)).get("key");
if (key) history.replaceState(null, "", location.pathname + location.search);

interface Source {
  host: string;
  notebook: string | null;
  name?: string;
}

const sourceKey = "moku.stream-explorer.source";

function savedSource(): Source | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(sourceKey) ?? "null");
    const host = field(value, "host");
    const notebook = field(value, "notebook");
    if (
      typeof host === "string" &&
      host &&
      (notebook === null || typeof notebook === "string")
    )
      return { host, notebook };
  } catch {
    // Storage can be unavailable in private browsing.
  }
  return null;
}

function Inspector() {
  const [restore, setRestore] = React.useState(savedSource);
  const [active, setActive] = React.useState<Source | null>(null);
  const [hosts, setHosts] = React.useState<HostSummary[] | null>(null);
  const [host, setHost] = React.useState(restore?.host ?? "");
  const [revision, refresh] = React.useReducer((n: number) => n + 1, 0);
  const [checked, setChecked] = React.useState<Date | null>(null);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    let current = true;
    discover(revision === 0 ? key : null)
      .then((list) => {
        if (!current) return;
        setError("");
        setHosts(list);
        setChecked(new Date());
      })
      .catch((e: Error) => {
        if (!current) return;
        setError(e.message);
        setHosts(null);
        setChecked(new Date());
      });
    return () => {
      current = false;
    };
  }, [revision]);

  const open = React.useCallback((source: Source) => {
    setHost(source.host);
    setActive(source);
    setRestore(null);
    try {
      localStorage.setItem(sourceKey, JSON.stringify(source));
    } catch {
      // Capture remains available for the current visit.
    }
  }, []);
  const available = hosts?.find((entry) => entry.id === host);
  function navigateHost(id: string) {
    setActive(null);
    setRestore(null);
    setHost(id);
    try {
      localStorage.removeItem(sourceKey);
    } catch {
      // Navigation is still available when storage is disabled.
    }
  }

  return (
    <main>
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
              onOpen={open}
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
      {error && <p role="alert">{error}</p>}
      {active ? (
        <HostTimeline
          key={JSON.stringify([active.host, active.notebook])}
          host={active.host}
          notebook={active.notebook}
        />
      ) : (
        <section aria-label="Capture picker">
          <div className="section-head">
            <h2>Notebooks</h2>
            <small role="status">
              {checked &&
                hosts &&
                `${hosts.length} ${hosts.length === 1 ? "host" : "hosts"} · Checked ${checked.toLocaleTimeString()}`}
            </small>
            <button
              type="button"
              className="refresh-discovery"
              disabled={!checked}
              onClick={() => {
                setError("");
                setChecked(null);
                refresh();
              }}
            >
              {checked ? "Refresh hosts" : "Checking hosts…"}
            </button>
          </div>
          {hosts && restore && !available && (
            <p role="status">
              The saved host is unavailable. Select a stream to start a capture.
            </p>
          )}
          {hosts?.map((entry) => (
            <HostNotebooks
              key={JSON.stringify([entry.id, revision])}
              host={entry}
              onOpen={(notebook) =>
                open({
                  host: entry.id,
                  notebook: notebook.id,
                  name: notebook.name,
                })
              }
            />
          ))}
          {hosts?.length === 0 && (
            <p className="empty">Start a local marimo host, then refresh hosts.</p>
          )}
        </section>
      )}
    </main>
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
  const { notebooks, error } = useCatalog(host);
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

createRoot(document.getElementById("root")!).render(<Inspector />);
