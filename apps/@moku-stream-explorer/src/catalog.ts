/** List notebooks for Home and the capture path. @module */
import * as Client from "@marimo-team/client";
import * as React from "react";

import { streamUrl } from "./capture/stream.ts";

interface Notebook {
  id: string;
  name: string;
  path: string | null;
}

interface Catalog {
  notebooks?: readonly Notebook[];
  error?: string;
}

/** Home releases each host connection after ready. The path follows later changes. */
export function useCatalog(host: string, mode: "snapshot" | "follow") {
  const [catalog, setCatalog] = React.useState<Catalog>({});
  React.useEffect(() => {
    const url = streamUrl({ host, notebook: null });
    const events = new Client.CatalogEvents(url, { kinds: ["notebook"] });
    const notebooks = new Map<string, Notebook>();
    let ready = false;
    events.subscribe(
      (frame) => {
        switch (frame.event) {
          case "reset":
            notebooks.clear();
            ready = false;
            return;
          case "notebook":
            notebooks.set(frame.data.notebook.id, frame.data.notebook);
            break;
          case "notebook.removed":
            notebooks.delete(frame.data.id);
            break;
          case "ready":
            ready = true;
            if (mode === "snapshot") events.close();
            break;
        }
        if (ready)
          setCatalog({
            notebooks: [...notebooks.values()].sort(
              (a, b) =>
                a.name.localeCompare(b.name) ||
                (a.path ?? "").localeCompare(b.path ?? ""),
            ),
          });
      },
      (error) => setCatalog((previous) => ({ ...previous, error: String(error) })),
    );
    return () => events.close();
  }, [host, mode]);
  return catalog;
}
