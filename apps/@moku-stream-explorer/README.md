# Host Stream Explorer

Host Stream Explorer shows every frame delivered by a local marimo catalog or notebook stream.

Start a marimo host and run the explorer in a prepared Moku checkout.

```sh
bun run --cwd apps/@moku-stream-explorer dev
```

Open the authenticated link printed by Vite. Home lists notebooks by host. Select a notebook to open its timeline, or use the header path to open the host catalog. The timeline shows the initial snapshot, the ready frame and live traffic in arrival order. Select a row to inspect its envelope. On an output row, **Show execution** takes you to the matching execution if the explorer has observed it. The proxy keeps host credentials on the server.

Search event names, IDs and JSON across the capture. Check several values in one filter field to include any of them. Selecting another field narrows the result. Hover a typed ID to see related frames, or pin it to keep those frames highlighted while you inspect other rows.

Switch to **Traces** to group the filtered capture by execution, request, cell or run ID. Frames without the chosen ID have their own group. Select a frame to inspect its JSON, then use **Show in timeline** to jump to its original position, including in an earlier connection. The explorer remembers the last view. It saves search text and checked filters in localStorage separately for each host catalog and notebook.

**Output traceback** previews console text and supported images. Select an output or console frame for its raw envelope. The execution and cell source buttons jump to the recorded frames. A source link requires a captured cell with the execution’s cell ID and code fingerprint.

Reconnect starts a fresh snapshot and moves the previous connection into collapsed history. The tab keeps frames for each source you have opened. Refresh restores the source and starts a new capture when that source is still available.
