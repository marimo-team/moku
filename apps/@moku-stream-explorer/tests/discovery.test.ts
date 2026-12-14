import * as Vitest from "vite-plus/test";

import { discover } from "../src/discovery.ts";

Vitest.afterEach(() => Vitest.vi.unstubAllGlobals());

Vitest.test(
  "an expired launch link does not mask an existing browser session",
  async () => {
    const hosts = [{ id: "local", name: "marimo" }];
    const fetch = Vitest.vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(Response.json(hosts));
    Vitest.vi.stubGlobal("fetch", fetch);
    await Vitest.expect(discover("expired")).resolves.toEqual(hosts);
  },
);

Vitest.test(
  "a refresh after sign-in rescans hosts without resending the launch key",
  async () => {
    const fetch = Vitest.vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(Response.json([]));
    Vitest.vi.stubGlobal("fetch", fetch);
    await Vitest.expect(discover(null)).rejects.toThrow("Sign in");
    await Vitest.expect(discover(null)).resolves.toEqual([]);
    Vitest.expect(fetch.mock.calls.map(([path]) => path)).toEqual([
      "/api/hosts",
      "/api/hosts",
    ]);
  },
);
