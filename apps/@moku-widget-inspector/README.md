# Host Stream Explorer

Host Stream Explorer shows every frame delivered by a local marimo notebook stream.

Start a marimo host and run the explorer in a prepared Moku checkout.

```sh
bun run --cwd apps/@moku-widget-inspector dev
```

Open the authenticated link printed by Vite. Choose a discovered host and notebook. The timeline shows the initial snapshot, the ready frame and live traffic in arrival order. Select a row to inspect its envelope. On an output row, **Show execution** takes you to the matching execution if the explorer has observed it. The proxy keeps host credentials on the server.

The timeline keeps frames in memory while that notebook view is open. Refreshing the page or switching notebooks or views starts a fresh subscription.

For hosts with the experimental model protocol, choose **Widget inspector** to inspect widget requests, updates and outcomes. This view keeps the latest 500 model frames and can filter by model or request ID.
