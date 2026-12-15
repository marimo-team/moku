import * as Vitest from "vite-plus/test";

import * as Preferences from "../src/preferences.ts";

const source = { host: "local", notebook: "sales" };

Vitest.afterEach(() => {
  Vitest.vi.unstubAllGlobals();
});

Vitest.test(
  "filters follow a notebook across renames and stay separate from the catalog",
  () => {
    const storage = new Map<string, string>();
    Vitest.vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    });
    const filters = {
      query: "apple",
      facets: new Map([["event", new Set(["output"])]]),
    };
    Preferences.saveSource({ ...source, name: "Book" });
    Preferences.saveView("Traces");
    Preferences.saveFilters(source, filters);
    Vitest.expect(Preferences.savedSource()).toEqual(source);
    Vitest.expect(Preferences.savedView()).toBe("Traces");
    Vitest.expect(Preferences.savedFilters({ ...source, name: "New name" })).toEqual(
      filters,
    );
    const empty = { query: "", facets: new Map() };
    Vitest.expect(Preferences.savedFilters({ ...source, notebook: null })).toEqual(
      empty,
    );
    Vitest.expect(Preferences.savedFilters({ ...source, host: "other" })).toEqual(
      empty,
    );
    Preferences.saveFilters(source, empty);
    Preferences.saveSource(null);
    Vitest.expect(storage.size).toBe(1);
  },
);

Vitest.test("blocked storage leaves the explorer usable", () => {
  Vitest.vi.stubGlobal("localStorage", undefined);
  Preferences.saveSource(source);
  Preferences.saveView("Traces");
  Vitest.expect(Preferences.savedView()).toBe("Timeline");
  Vitest.expect(Preferences.savedSource()).toBeNull();
  Vitest.expect(Preferences.savedFilters(source)).toEqual({
    query: "",
    facets: new Map(),
  });
});
