import { getAppwriteAccount } from "@/lib/appwrite-client";

export async function authenticatedFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const account = getAppwriteAccount();
  const jwt = await account.createJWT();
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${jwt.jwt}`);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(input, { ...init, headers, cache: "no-store" });
}


/** Read a JSON API response without leaking raw parser errors to the interface. */
export async function readApiJson<T>(response: Response): Promise<T> {
  const body = await response.text();
  if (!body.trim()) {
    if (response.status === 401) {
      throw new Error("Your session has expired. Sign in again.");
    }
    throw new Error(`Modi returned an empty response (HTTP ${response.status}). Refresh and try again.`);
  }

  try {
    return JSON.parse(body) as T;
  } catch {
    if (!response.ok) {
      throw new Error(`Modi could not complete the request (HTTP ${response.status}). Try again.`);
    }
    throw new Error("Modi returned an unreadable response. Refresh and try again.");
  }
}
