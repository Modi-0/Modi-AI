import { Account, AppwriteException, Client, Query, TablesDB } from "node-appwrite";
import { getServerEnv } from "@/lib/env";

/** Admin clients use the server-only API key. Never import this module in a client component. */
export function createAdminClient(): Client {
  const env = getServerEnv();
  return new Client()
    .setEndpoint(env.NEXT_PUBLIC_APPWRITE_ENDPOINT)
    .setProject(env.NEXT_PUBLIC_APPWRITE_PROJECT_ID)
    .setKey(env.APPWRITE_API_KEY);
}

export function getAdminTablesDB(): TablesDB {
  return new TablesDB(createAdminClient());
}

let resolvedDatabaseId: Promise<string> | undefined;

function isDatabaseNotFound(error: unknown): boolean {
  if (!(error instanceof AppwriteException)) return false;
  return error.code === 404 || error.type === "database_not_found";
}

/**
 * Resolve APPWRITE_DATABASE_ID from the environment (default: modi_db).
 * If the configured ID is absent, use the first database already provisioned in
 * this Appwrite project. This mirrors setup-appwrite.mjs's Free-plan fallback.
 */
export async function getAppwriteDatabaseId(): Promise<string> {
  const env = getServerEnv();
  resolvedDatabaseId ??= (async () => {
    const db = getAdminTablesDB();
    try {
      await db.get({ databaseId: env.APPWRITE_DATABASE_ID });
      return env.APPWRITE_DATABASE_ID;
    } catch (error) {
      if (!isDatabaseNotFound(error)) throw error;
    }

    const existing = await db.list({ queries: [Query.limit(1)] });
    const first = existing.databases[0];
    if (!first?.$id) {
      throw new Error(
        `Appwrite database '${env.APPWRITE_DATABASE_ID}' does not exist and this project has no existing database. Run npm run appwrite:setup or create a database in Appwrite Console.`,
      );
    }
    console.warn(JSON.stringify({
      component: "modi_appwrite",
      event: "database_fallback_selected",
      configuredDatabaseId: env.APPWRITE_DATABASE_ID,
      resolvedDatabaseId: first.$id,
      reason: "configured database not found; using first existing project database",
    }));
    return first.$id;
  })();
  return resolvedDatabaseId;
}

/** Always create a fresh, request-scoped user session client. Never share it across users. */
export function createSessionAccount(sessionSecret: string): Account {
  const env = getServerEnv();
  const client = new Client()
    .setEndpoint(env.NEXT_PUBLIC_APPWRITE_ENDPOINT)
    .setProject(env.NEXT_PUBLIC_APPWRITE_PROJECT_ID)
    .setSession(sessionSecret);
  return new Account(client);
}
