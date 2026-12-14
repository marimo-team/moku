/** Read fields from unvalidated stream payloads. @module */
/** Read a field without changing the received frame. */
export function field(value: unknown, name: string): unknown {
  return value && typeof value === "object"
    ? Object.getOwnPropertyDescriptor(value, name)?.value
    : undefined;
}
