import { z } from "zod";
import { eraseStudentAccount } from "@/lib/auth-server";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({ confirmation: z.literal("DELETE") }).strict();

export async function DELETE(request: Request) {
  const user = await getAuthenticatedUser(request);
  if (!user) return unauthorizedResponse();

  const raw = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: 'Type "DELETE" to confirm permanent account deletion.' }, { status: 400 });
  }

  try {
    await eraseStudentAccount(user.$id);
    return Response.json({ deleted: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({
      error: "Account deletion could not be completed. Some data may already have been removed; contact Modupath support before trying again."
    }, { status: 503 });
  }
}
