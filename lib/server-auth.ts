import { Account, Client } from "node-appwrite";
import { getServerEnv } from "@/lib/env";

export type AuthenticatedUser = {
  $id: string;
  name: string;
  email: string;
};

/** Verifies a short-lived Appwrite JWT on every server request. */
export async function getAuthenticatedUser(request: Request): Promise<AuthenticatedUser | null> {
  const authorization = request.headers.get("authorization");
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!token || token.length > 8_192) return null;

  const env = getServerEnv();
  const client = new Client()
    .setEndpoint(env.NEXT_PUBLIC_APPWRITE_ENDPOINT)
    .setProject(env.NEXT_PUBLIC_APPWRITE_PROJECT_ID)
    .setJWT(token);
  const account = new Account(client);

  try {
    const user = await account.get();
    return { $id: user.$id, name: user.name, email: user.email };
  } catch {
    return null;
  }
}

export function unauthorizedResponse(): Response {
  return Response.json({ error: "Your session has expired. Please sign in again." }, { status: 401 });
}
