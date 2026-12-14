/** Discover local hosts through the browser session of the inspector. @module */
import type { HostSummary } from "@moku/proxy";

/** Exchange the launch key on startup. Refreshes use the current session cookie. */
export async function discover(launchKey: string | null): Promise<HostSummary[]> {
  if (launchKey) {
    const session = await fetch("/api/session", {
      method: "POST",
      headers: { Authorization: `Bearer ${launchKey}` },
    });
    // A different tab can already hold a valid session for this server.
    if (!session.ok && session.status !== 401)
      throw new Error("Could not start the Moku session.");
  }
  const result = await fetch("/api/hosts", { cache: "no-store" });
  if (result.status === 401) {
    throw new Error(
      "Sign in to see local hosts. Open the latest authenticated launch link in this browser profile. Refresh hosts cannot sign you in.",
    );
  }
  if (!result.ok) throw new Error("Host discovery failed.");
  return result.json();
}
