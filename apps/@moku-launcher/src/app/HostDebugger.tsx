import { DevTools } from "@effect/ui-devtools";
import { BrowserHost } from "@effect/ui/html";
import * as Trace from "@moku/proxy/internal/trace";
import { Effect, Fiber, Layer } from "effect";
import * as React from "react";

import { Inspector } from "./Inspector.ts";
import { LauncherBar } from "./LauncherBar.tsx";
import type * as Workspace from "./Workspace.ts";

import "./debugger.css";

/**
 * Shows traffic from all editor tabs opened through this host’s proxy.
 *
 * The optional file sets the target of the Open link without filtering the log.
 */
export default function HostDebugger({
  host,
  file,
}: {
  host: Workspace.Connection;
  file: string | null;
}) {
  const url = `/api/hosts/${host.id}/debug`;
  const mount = React.useCallback(
    (root: HTMLElement | null) => {
      if (!root) return;
      const app = BrowserHost.mount(Inspector, { url }, root).pipe(
        Layer.provide(
          DevTools.layer({
            size: Trace.replayLimit,
            webMcp: false,
            exclude: ["ReceivedEditorNotification"],
          }),
        ),
      );
      const fiber = Effect.runFork(Layer.launch(app));
      return () => {
        Effect.runFork(Fiber.interrupt(fiber));
      };
    },
    [url],
  );

  return (
    <div className="view-page debug-page">
      <LauncherBar
        actions={
          file && (
            <a
              className="add-host-button"
              href={url + "/open?" + new URLSearchParams({ file })}
              target="_blank"
              rel="noopener"
            >
              Open{" "}
              <span className="view-notebook" title={file}>
                {file.split("/").pop()}
              </span>{" "}
              ↗
            </a>
          )
        }
      >
        <span aria-hidden="true">/</span>
        <span className="view-host" title={host.url}>
          {new URL(host.url).host}
        </span>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Debugger</span>
      </LauncherBar>
      <main className="view-content" ref={mount} />
    </div>
  );
}
