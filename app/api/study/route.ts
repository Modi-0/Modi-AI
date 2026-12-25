import { ID, Query } from "node-appwrite";
import { z } from "zod";
import { getAdminTablesDB, getAppwriteDatabaseId } from "@/lib/appwrite-server";
import { getServerEnv } from "@/lib/env";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/server-auth";
import { ownerOnlyPermissions } from "@/lib/owner-permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const stageSchema = z.enum([
  "BGE",
  "National 4",
  "National 5",
  "Higher",
  "Advanced Higher",
  "College NC",
  "College HNC",
  "College HND",
  "University Undergraduate",
  "University Postgraduate"
]);

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("onboard"),
    fullName: z.string().trim().min(2).max(120),
    stage: stageSchema,
    institution: z.string().trim().max(180).optional().default(""),
    targetGoal: z.string().trim().max(500).optional().default("")
  }),
  z.object({
    action: z.literal("createSubject"),
    name: z.string().trim().min(2).max(120),
    qualification: stageSchema
  }),
  z.object({
    action: z.literal("createThread"),
    subjectId: z.string().min(1).max(36),
    title: z.string().trim().min(1).max(180).default("New study session")
  }),
  z.object({
    action: z.literal("deleteThread"),
    threadId: z.string().min(1).max(36)
  })
]);

async function ids() {
  const env = getServerEnv();
  return {
    databaseId: await getAppwriteDatabaseId(),
    profiles: env.APPWRITE_PROFILES_TABLE_ID,
    subjects: env.APPWRITE_SUBJECTS_TABLE_ID,
    threads: env.APPWRITE_THREADS_TABLE_ID,
    messages: env.APPWRITE_MESSAGES_TABLE_ID
  };
}

export async function GET(request: Request) {
  const user = await getAuthenticatedUser(request);
  if (!user) return unauthorizedResponse();

  try {
    const tableIds = await ids();
    const db = getAdminTablesDB();
    const url = new URL(request.url);
    const threadId = url.searchParams.get("threadId");

    const [profiles, subjects, threads] = await Promise.all([
      db.listRows({ databaseId: tableIds.databaseId, tableId: tableIds.profiles, queries: [Query.equal("userId", user.$id), Query.limit(1)] }),
      db.listRows({ databaseId: tableIds.databaseId, tableId: tableIds.subjects, queries: [Query.equal("userId", user.$id), Query.orderAsc("name"), Query.limit(100)] }),
      db.listRows({ databaseId: tableIds.databaseId, tableId: tableIds.threads, queries: [Query.equal("userId", user.$id), Query.orderDesc("updatedAt"), Query.limit(100)] })
    ]);

    let messages: unknown[] = [];
    if (threadId) {
      const thread = threads.rows.find((row) => row.$id === threadId);
      if (!thread) return Response.json({ error: "Study thread not found." }, { status: 404 });
      const result = await db.listRows({
        databaseId: tableIds.databaseId,
        tableId: tableIds.messages,
        queries: [Query.equal("userId", user.$id), Query.equal("threadId", threadId), Query.orderAsc("createdAt"), Query.limit(100)]
      });
      messages = result.rows;
    }

    return Response.json({
      user: { id: user.$id, name: user.name, email: user.email },
      profile: profiles.rows[0] ?? null,
      subjects: subjects.rows,
      threads: threads.rows,
      messages
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[modi] study bootstrap GET failed:", error instanceof Error ? error.name : "unknown");
    return Response.json(
      { error: "Your study space could not be loaded. The service is temporarily unavailable; please try again shortly." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function POST(request: Request) {
  const user = await getAuthenticatedUser(request);
  if (!user) return unauthorizedResponse();

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ error: "The request body must be valid JSON." }, { status: 400 });
  }
  const parsed = actionSchema.safeParse(raw);
  if (!parsed.success) return Response.json({ error: "Please check the submitted details.", details: parsed.error.flatten() }, { status: 400 });

  const tableIds = await ids();
  const db = getAdminTablesDB();
  const permissions = ownerOnlyPermissions(user.$id);
  const now = new Date().toISOString();

  if (parsed.data.action === "deleteThread") {
    const thread = await db.getRow({
      databaseId: tableIds.databaseId, tableId: tableIds.threads, rowId: parsed.data.threadId,
    }).catch(() => null);
    if (!thread || thread.userId !== user.$id) return Response.json({ error: "Study conversation not found." }, { status: 404 });
    while (true) {
      const page = await db.listRows({
        databaseId: tableIds.databaseId,
        tableId: tableIds.messages,
        queries: [Query.equal("userId", user.$id), Query.equal("threadId", parsed.data.threadId), Query.limit(100)],
      });
      if (page.rows.length === 0) break;
      for (const row of page.rows) {
        await db.deleteRow({ databaseId: tableIds.databaseId, tableId: tableIds.messages, rowId: row.$id });
      }
      if (page.rows.length < 100) break;
    }
    await db.deleteRow({ databaseId: tableIds.databaseId, tableId: tableIds.threads, rowId: parsed.data.threadId });
    return Response.json({ deleted: true, threadId: parsed.data.threadId });
  }

  if (parsed.data.action === "onboard") {
    const existing = await db.listRows({ databaseId: tableIds.databaseId, tableId: tableIds.profiles, queries: [Query.equal("userId", user.$id), Query.limit(1)] });
    const profileData = {
      userId: user.$id,
      fullName: parsed.data.fullName,
      stage: parsed.data.stage,
      institution: parsed.data.institution,
      targetGoal: parsed.data.targetGoal,
      createdAt: existing.rows[0]?.createdAt ?? now
    };
    const profile = existing.rows[0]
      ? await db.updateRow({ databaseId: tableIds.databaseId, tableId: tableIds.profiles, rowId: existing.rows[0].$id, data: profileData })
      : await db.createRow({ databaseId: tableIds.databaseId, tableId: tableIds.profiles, rowId: ID.unique(), data: profileData, permissions });

    if (existing.rows.length === 0) {
      const defaults = [
        { name: "Higher Mathematics", qualification: parsed.data.stage },
        { name: "National 5 English", qualification: "National 5" },
        { name: "Higher Biology", qualification: "Higher" },
        { name: "Higher Computing Science", qualification: "Higher" },
        { name: "Higher Modern Studies", qualification: "Higher" },
        { name: "Higher History", qualification: "Higher" }
      ];
      await Promise.all(defaults.map((subject) => db.createRow({
        databaseId: tableIds.databaseId,
        tableId: tableIds.subjects,
        rowId: ID.unique(),
        data: { userId: user.$id, ...subject, createdAt: now },
        permissions
      })));
    }
    return Response.json({ profile }, { status: 201 });
  }

  if (parsed.data.action === "createSubject") {
    const subject = await db.createRow({
      databaseId: tableIds.databaseId,
      tableId: tableIds.subjects,
      rowId: ID.unique(),
      data: { userId: user.$id, name: parsed.data.name, qualification: parsed.data.qualification, createdAt: now },
      permissions
    });
    return Response.json({ subject }, { status: 201 });
  }

  if (parsed.data.action !== "createThread") return Response.json({ error: "Unsupported study action." }, { status: 400 });
  const subject = await db.getRow({ databaseId: tableIds.databaseId, tableId: tableIds.subjects, rowId: parsed.data.subjectId });
  if (subject.userId !== user.$id) return Response.json({ error: "You do not have access to this subject." }, { status: 403 });
  const thread = await db.createRow({
    databaseId: tableIds.databaseId,
    tableId: tableIds.threads,
    rowId: ID.unique(),
    data: {
      userId: user.$id,
      subjectId: parsed.data.subjectId,
      title: parsed.data.title,
      createdAt: now,
      updatedAt: now
    },
    permissions
  });
  return Response.json({ thread }, { status: 201 });
}
