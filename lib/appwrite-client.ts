import { Account, Client } from "appwrite";

let browserClient: Client | undefined;
let browserAccount: Account | undefined;

/** Lazy construction keeps static builds working before deployment environment variables exist. */
export function getAppwriteClient(): Client {
  if (browserClient) return browserClient;

  const endpoint = process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT;
  const projectId = process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID;
  if (!endpoint || !projectId) {
    throw new Error("Missing NEXT_PUBLIC_APPWRITE_ENDPOINT or NEXT_PUBLIC_APPWRITE_PROJECT_ID.");
  }

  browserClient = new Client().setEndpoint(endpoint).setProject(projectId);
  return browserClient;
}

export function getAppwriteAccount(): Account {
  browserAccount ??= new Account(getAppwriteClient());
  return browserAccount;
}
