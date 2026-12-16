import type * as Protocol from "@moku/core/Protocol";
import type { Plugin } from "@moku/plugin";
import * as Menu from "@radix-ui/react-dropdown-menu";
import * as ReactRouter from "react-router";

import { viewHref } from "./routes.ts";
import { useOpenHost } from "./useOpenHost.ts";
import type * as Workspace from "./Workspace.ts";

export function NotebookRow({
  notebook,
  connection,
  views,
  workspace,
}: {
  notebook: typeof Protocol.Notebook.Type;
  connection: Workspace.Connection;
  views: readonly Plugin.RegisteredView[];
  workspace: Workspace.Interface;
}) {
  const navigate = ReactRouter.useNavigate();
  const target = { connectionId: connection.id, notebookId: notebook.id };
  const file = notebook.path;
  const host = useOpenHost(workspace, target);
  const canOpen = notebook.operations.includes("notebook.open");
  return (
    <li>
      <div className="notebook-row" title={file ?? notebook.name}>
        <span className="notebook-label">
          <span className="notebook-name">{notebook.name}</span>
          <span className="notebook-metadata">
            <span className="notebook-path" title={file ?? notebook.id}>
              {file ?? `Notebook ID: ${notebook.id}`}
            </span>
            {notebook.modified_at && (
              <time
                dateTime={notebook.modified_at}
                title={new Date(notebook.modified_at).toLocaleString()}
              >
                Updated{" "}
                {new Date(notebook.modified_at).toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </time>
            )}
          </span>
        </span>
        <Menu.Root modal={false}>
          <Menu.Trigger
            className="notebook-open"
            aria-label={`Open ${notebook.name}`}
            title="Open with…"
          >
            <span aria-hidden="true">↗</span>
          </Menu.Trigger>
          <Menu.Content
            className="open-menu"
            align="end"
            sideOffset={4}
            collisionPadding={8}
          >
            <Menu.Item disabled={!canOpen || host.pending} onSelect={() => host.open()}>
              {host.pending ? "Opening…" : "Host"} <span aria-hidden="true">↗</span>
            </Menu.Item>
            {connection.source === "local" && file && (
              <Menu.Item
                onSelect={() => {
                  const query = new URLSearchParams({ file });
                  window.open(
                    `/api/hosts/${connection.id}/debug/open?${query}`,
                    "_blank",
                    "noopener",
                  );
                  query.set("debugHost", connection.id);
                  void navigate(`/?${query}`);
                }}
              >
                Debug Host <span aria-hidden="true">↗</span>
              </Menu.Item>
            )}
            {views.length > 0 && <Menu.Separator />}
            {views.map((view) => (
              <Menu.Item key={view.key} asChild>
                <ReactRouter.Link to={viewHref(target, view.key)}>
                  {view.title}
                </ReactRouter.Link>
              </Menu.Item>
            ))}
          </Menu.Content>
        </Menu.Root>
      </div>
      {host.error && (
        <p className="error-banner" role="alert">
          {host.error}
        </p>
      )}
    </li>
  );
}
