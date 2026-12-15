/** Discover hosts and restore the last available capture. @module */
import "@fontsource-variable/inter";
import type { HostSummary } from "@moku/proxy";
import * as React from "react";
import { createRoot } from "react-dom/client";

import { sourceKey, type Source } from "./capture/stream.ts";
import { CapturePath } from "./components/CapturePath.tsx";
import { HostNotebooks } from "./components/HostNotebooks.tsx";
import { discover } from "./discovery.ts";
import { Explorer } from "./Explorer.tsx";
import * as Preferences from "./preferences.ts";

import "./styles.css";

const key = new URLSearchParams(location.hash.slice(1)).get("key");
if (key) history.replaceState(null, "", location.pathname + location.search);

function App() {
  const [restore, setRestore] = React.useState(Preferences.savedSource);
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
    Preferences.saveSource(source);
  }, []);
  const available = hosts?.find((entry) => entry.id === host);
  function navigateHost(id: string) {
    setActive(null);
    setRestore(null);
    setHost(id);
    Preferences.saveSource(null);
  }

  return (
    <main>
      <CapturePath
        hosts={hosts}
        available={available}
        active={active}
        restore={restore}
        navigateHost={navigateHost}
        onOpen={open}
      />
      {error && <p role="alert">{error}</p>}
      {active ? (
        <Explorer key={sourceKey(active)} source={active} />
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
              onOpen={open}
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

createRoot(document.getElementById("root")!).render(<App />);
