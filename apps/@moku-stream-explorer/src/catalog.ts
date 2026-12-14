/** Follow the selected host's catalog for the lifetime of the inspector view. @module */
import * as Host from "@moku/core/Host";
import { Cause, Effect, Stream } from "effect";
import { FetchHttpClient } from "effect/http";
import { AsyncResult, Atom, AtomRegistry } from "effect/reactivity";
import * as React from "react";

interface Catalog {
  /** Undefined until the host finishes its first catalog snapshot. */
  readonly notebooks?: readonly Host.State["notebooks"][string][];
  readonly error?: string;
}

/** Subscribe to Moku's notebook catalog through the authenticated same-origin proxy. */
export function useCatalog(hostId: string): Catalog {
  const [catalog, setCatalog] = React.useState<Catalog>({});
  React.useEffect(() => {
    const observe = Effect.gen(function* () {
      const host = yield* Host.make({
        baseUrl: new URL(`/api/hosts/${encodeURIComponent(hostId)}`, location.origin),
      });
      yield* Stream.runForEach(Atom.toStream(host.state), (result) =>
        Effect.sync(() => {
          if (AsyncResult.isSuccess(result)) {
            setCatalog({ notebooks: Object.values(result.value.notebooks) });
          } else if (AsyncResult.isFailure(result)) {
            setCatalog((previous) => ({
              ...previous,
              error: Cause.pretty(result.cause),
            }));
          }
        }),
      );
    });
    return Effect.runCallback(
      observe.pipe(
        Effect.scoped,
        Effect.provide(FetchHttpClient.layer),
        Effect.provide(AtomRegistry.layer),
      ),
    );
  }, [hostId]);
  return catalog;
}
