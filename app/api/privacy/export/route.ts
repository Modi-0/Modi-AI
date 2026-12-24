import { exportStudentData } from "@/lib/auth-server";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getAuthenticatedUser(request);
  if (!user) return unauthorizedResponse();

  try {
    const bundle = await exportStudentData(user);
    const filename = "modi-personal-data-" + new Date().toISOString().slice(0, 10) + ".json";
    return new Response(JSON.stringify(bundle, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="' + filename + '"',
        "Cache-Control": "no-store"
      }
    });
  } catch {
    return Response.json({ error: "Your personal-data export could not be prepared. Please try again." }, { status: 503 });
  }
}
