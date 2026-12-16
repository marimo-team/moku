<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/moku-icon-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/moku-icon-light.svg">
    <img src="assets/moku-icon-light.svg" width="128" height="128" alt="moku logo">
  </picture>
</p>

<h1 align="center">moku</h1>

<p align="center">a little forest of marimo clients</p>

## About

moku is a development playground for building marimo clients entirely on the [host protocol](https://github.com/marimo-team/marimo/blob/main/protocols/host/README.md). The code is **experimental and not for production use**. Examples:

- [**Notebook**](apps/@moku-launcher/src/plugins/notebook/) — a notebook editor with interactive outputs.
- [**Minimap**](apps/@moku-launcher/src/plugins/minimap/) — a linear view of cell dependencies.
- [**Graph explainer**](apps/@moku-launcher/src/plugins/graph-explainer/) — a view of cell dependencies and execution.

The clients share connections, notebook state, editing, and output rendering through the [packages](packages/).

A plugin can be as small as a live cell count:

```tsx
import { useAtomValue } from "@effect/atom-react";
import { Plugin } from "@moku/plugin";

export default Plugin.define({
  id: "cell-count",
  effect: (ctx) =>
    ctx.view.add({
      id: "count",
      title: "Cell count",
      render: ({ notebook }) => {
        const count = useAtomValue(
          notebook.state,
          (state) => Object.keys(state.value.cells).length,
        );
        return <p>{count} cells</p>;
      },
    }),
});
```

For a complete example, [Basic](apps/@moku-launcher/src/plugins/basic/) lets you pick, edit, and run one cell alongside its output.

## Getting started

Requires Bun, Git, uv, and the pnpm version used by the selected marimo checkout.

```sh
bun setup
bun dev
```

Open the authenticated link printed in the terminal.

### Debug the native editor

On the host started by `bun dev`, choose **Debug Host** from a notebook’s
open menu. Moku opens the native marimo editor in a new tab and shows the
debugger in the original tab.

A local proxy forwards HTTP requests and responses between the editor and
marimo. It also relays WebSocket messages. The debugger reads a separate
stream of metadata from the proxy, so marimo’s host protocol stays unchanged.
Only tabs opened through the proxy contribute to the log.

Try interrupting a running cell. Filter by `op:runtime.interrupt kind:response`
to see whether the host accepted the interrupt. Use `event:execution status:cancelled`
to find the cancelled execution. Its request ID belongs to the original run.
Select the ID to see related entries.

Type `ev` and press Enter to complete `event:`, then choose a value.
Filters match exactly. Use `kind:request,response` to match either kind.
Plain words match parts of a field.

The proxy keeps the last 2,000 entries in memory. It skips GET requests and
WebSocket messages of 1 MiB or more. **Clear** resets the current view.
Time travel rewinds the log without repeating notebook operations.

### Connect directly to a host

Choose **Add host** in the launcher and enter the host API URL and its bearer token. Moku reads the catalog and opens notebooks directly from the browser. A bare origin uses `/api/marimo/v1`. You can also supply the full API URL for a host mounted under a path.

To connect at startup, pass a launch URL fragment to `bun dev --open`. URL-encode each value, including any special characters in the token.

```sh
bun dev --open '/#host=https%3A%2F%2Fnotebooks.example%2Fapi%2Fmarimo%2Fv1&token=HOST_TOKEN'
```

The same fragment works on the URL of a statically served Moku build. Moku clears the fragment and keeps the direct connection in page memory. Reopen the link or add the host again after reloading.

The host API must share the launcher's origin or allow its cross-origin requests, including bearer authentication. Stock marimo 0.26.0 restricts its host catalog to loopback and does not enable CORS on that endpoint. Use Moku's local discovery for a stock server running on another port. Interactive outputs on a direct connection require the host's experimental comm operation.

## Checks and tests

```sh
bun run check
bun run knip
bun run test
bun run test:coverage  # coverage/index.html
```

## Tinker

Add a view with [@moku/plugin](packages/@moku-plugin/README.md) and register it in [main.tsx](apps/@moku-launcher/src/main.tsx).

## License

Licensed under the [Apache License 2.0](LICENSE).
