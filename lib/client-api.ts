import { getAppwriteAccount } from "@/lib/appwrite-client";

export async function authenticatedFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const account = getAppwriteAccount();
  const jwt = await account.createJWT();
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${jwt.jwt}`);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(input, { ...init, headers, cache: "no-store" });
}
