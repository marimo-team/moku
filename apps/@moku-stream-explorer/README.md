# Host Stream Explorer

Host Stream Explorer shows every frame a local marimo host sends for a catalog or notebook.

[Set up Moku](../../README.md#getting-started) and start a marimo host. Run the explorer from the repository root.

```sh
bun run --cwd apps/@moku-stream-explorer dev
```

Open the authenticated link from Vite. Select a notebook on Home, or choose a host
and **Host catalog** in the header to inspect catalog events.

| View             | Use it to                                                                            |
| ---------------- | ------------------------------------------------------------------------------------ |
| Timeline         | Read frames in arrival order. The `ready` frame marks the end of a snapshot.         |
| Traces           | Follow an execution, request, cell or run by ID across connections.                  |
| Output traceback | Follow an output or console message to its execution and the captured cell revision. |

Select a frame to inspect its JSON. Hover over an ID to highlight related frames,
or click to pin it. **Show in timeline** takes you to the original frame.

Search event names, IDs and payloads. To see only live results, select both
`output` and `console` under **Event kind**, then choose **Live** under **Delivery**.

**Reconnect** starts a fresh snapshot and moves the previous connection into
History. **Refreshing the page clears captured frames.** The browser remembers
the last source and view, plus the search and filters for each source.
