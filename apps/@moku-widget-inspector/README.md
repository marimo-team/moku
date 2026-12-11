# Host Stream Explorer

Host Stream Explorer shows every frame delivered by a local marimo catalog or notebook stream.

Start a marimo host and run the explorer in a prepared Moku checkout.

```sh
bun run --cwd apps/@moku-widget-inspector dev
```

Open the authenticated link printed by Vite. Choose a discovered host, select its catalog or a notebook, and start capture. The timeline shows the initial snapshot, the ready frame and live traffic in arrival order. Select a row to inspect its envelope. On an output row, **Show execution** takes you to the matching execution if the explorer has observed it. The proxy keeps host credentials on the server.

Search event names, IDs and JSON across the capture. Check several values in one filter field to include any of them. Selecting another field narrows the result. Hover a typed ID to see related frames, or pin it to keep those frames highlighted while you inspect other rows.

Reconnect starts a fresh snapshot and moves the previous connection into collapsed history. The tab keeps frames for each source you have opened. Refresh restores the source and view and starts a new capture when that source is still available.

For hosts with the experimental model protocol, choose **Widget inspector** to inspect widget requests, updates and outcomes. This view keeps the latest 500 model frames and can filter by model or request ID.
