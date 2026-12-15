/** Highlight the same protocol ID in tables, trace groups and JSON. @module */
import * as React from "react";

import { sameId, type TypedId } from "../capture/references.ts";
import { Highlight } from "./Filters.tsx";

/** Share one pinned identity and a transient pointer or keyboard preview across views. */
export function useIdLinks() {
  const [pinned, setPinned] = React.useState<TypedId | null>(null);
  const [hovered, setHovered] = React.useState<TypedId | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  const hover = React.useCallback((ref: TypedId | null) => {
    clearTimeout(timer.current);
    // Allow the pointer to reach an offscreen-match button before dismissing its preview.
    if (ref) setHovered(ref);
    else timer.current = setTimeout(() => setHovered(null), 200);
  }, []);
  const pin = React.useCallback((ref: TypedId | null) => {
    clearTimeout(timer.current);
    setHovered(null);
    setPinned((previous) => (sameId(previous, ref) ? null : ref));
  }, []);
  return { pinned, hovered, active: hovered ?? pinned, hover, pin };
}

/** Shared ID preview and selection. */
export type Links = ReturnType<typeof useIdLinks>;

/** Highlight or pin a typed protocol ID across capture views. */
export function IdLink({
  identity,
  links,
  query,
  json = false,
  compact = false,
}: {
  identity: TypedId;
  links: Links;
  query: string;
  json?: boolean;
  compact?: boolean;
}) {
  const name = identity.type + " " + identity.id;
  const display =
    compact && identity.id.length > 18 && !query.trim()
      ? identity.type + " " + identity.id.slice(0, 8) + "…" + identity.id.slice(-6)
      : name;
  return (
    <button
      type="button"
      className={json ? "tl-json-id" : "tl-ref"}
      data-id-type={identity.type}
      title={name}
      aria-label={`Pin ${name}`}
      aria-pressed={sameId(identity, links.pinned)}
      onClick={() => links.pin(identity)}
      onMouseEnter={() => links.hover(identity)}
      onMouseLeave={() => links.hover(null)}
      onFocus={() => links.hover(identity)}
      onBlur={() => links.hover(null)}
    >
      <Highlight text={json ? JSON.stringify(identity.id) : display} query={query} />
    </button>
  );
}
