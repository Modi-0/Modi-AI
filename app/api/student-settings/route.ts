import { ID, Query } from "node-appwrite";
import { z } from "zod";
import { getAdminTablesDB, getAppwriteDatabaseId } from "@/lib/appwrite-server";
import { getServerEnv } from "@/lib/env";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/server-auth";
import { ownerOnlyPermissions } from "@/lib/owner-permissions";
import { QUALIFICATION_LEVELS, SECONDARY_YEAR_GROUPS, SQA_SUBJECTS } from "@/lib/sqa-subjects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const subjectSchema = z.object({
  name: z.enum(SQA_SUBJECTS),
  qualification: z.enum(QUALIFICATION_LEVELS)
}).strict();

const onboardingSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  yearGroup: z.enum(SECONDARY_YEAR_GROUPS),
  targetGoal: z.string().trim().max(500).optional().default(""),
  subjects: z.array(subjectSchema).min(1).max(80),
  privacyAccepted: z.literal(true),
  ageAttestation: z.enum(["13_or_older", "under_13_guardian"]),
  guardianAttestation: z.boolean().optional().default(false)
}).strict().superRefine((value, context) => {
  const names = value.subjects.map((subject) => subject.name);
  if (new Set(names).size !== names.length) {
    context.addIssue({ code: "custom", path: ["subjects"], message: "Choose each subject only once." });
  }
  if (value.ageAttestation === "under_13_guardian" && value.guardianAttestation !== true) {
    context.addIssue({ code: "custom", path: ["guardianAttestation"], message: "A parent or guardian must confirm this step for a pupil under 13." });
  }
});

const settingsSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  yearGroup: z.enum(SECONDARY_YEAR_GROUPS),
  targetGoal: z.string().trim().max(500).optional().default(""),
  subjects: z.array(subjectSchema).min(1).max(80)
}).strict().superRefine((value, context) => {
  const names = value.subjects.map((subject) => subject.name);
  if (new Set(names).size !== names.length) {
    context.addIssue({ code: "custom", path: ["subjects"], message: "Choose each subject only once." });
  }
});

async function getIds() {
  const env = getServerEnv();
  return {
    databaseId: await getAppwriteDatabaseId(),
    profiles: env.APPWRITE_PROFILES_TABLE_ID,
    subjects: env.APPWRITE_SUBJECTS_TABLE_ID,
    threads: env.APPWRITE_THREADS_TABLE_ID,
    messages: env.APPWRITE_MESSAGES_TABLE_ID
  };
}

async function removeWorkspace(db: ReturnType<typeof getAdminTablesDB>, ids: Awaited<ReturnType<typeof getIds>>, userId: string, subjectId: string) {
  const threads = await db.listRows({
    databaseId: ids.databaseId,
    tableId: ids.threads,
    queries: [Query.equal("userId", userId), Query.equal("subjectId", subjectId), Query.limit(100)]
  });
  for (const thread of threads.rows) {
    let cursor: string | undefined;
    for (;;) {
      const queries = [Query.equal("userId", userId), Query.equal("threadId", thread.$id), Query.limit(100)];
      if (cursor) queries.push(Query.cursorAfter(cursor));
      const messages = await db.listRows({ databaseId: ids.databaseId, tableId: ids.messages, queries });
      for (const message of messages.rows) {
        await db.deleteRow({ databaseId: ids.databaseId, tableId: ids.messages, rowId: message.$id });
      }
      if (messages.rows.length < 100) break;
      cursor = messages.rows[messages.rows.length - 1]?.$id;
      if (!cursor) break;
    }
    await db.deleteRow({ databaseId: ids.databaseId, tableId: ids.threads, rowId: thread.$id });
  }
}

/** Read-only bootstrap data for Settings. All queries are scoped to the verified account. */
export async function GET(request: Request) {
  const user = await getAuthenticatedUser(request);
  if (!user) return unauthorizedResponse();

  const ids = await getIds();
  const db = getAdminTablesDB();
  const [profileRows, subjectRows] = await Promise.all([
    db.listRows({ databaseId: ids.databaseId, tableId: ids.profiles, queries: [Query.equal("userId", user.$id), Query.limit(1)] }),
    db.listRows({ databaseId: ids.databaseId, tableId: ids.subjects, queries: [Query.equal("userId", user.$id), Query.orderAsc("name"), Query.limit(100)] })
  ]);

  return Response.json({
    user: { id: user.$id, name: user.name, email: user.email },
    profile: profileRows.rows[0] ?? null,
    subjects: subjectRows.rows
  }, { headers: { "Cache-Control": "no-store" } });
}

/** One-time onboarding. Existing profiles cannot be overwritten through this route. */
export async function POST(request: Request) {
  const user = await getAuthenticatedUser(request);
  if (!user) return unauthorizedResponse();

  const raw = await request.json().catch(() => null);
  const parsed = onboardingSchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: "Complete each required profile and privacy-consent field.", details: parsed.error.flatten() }, { status: 400 });
  }

  const ids = await getIds();
  const db = getAdminTablesDB();
  const existing = await db.listRows({
    databaseId: ids.databaseId,
    tableId: ids.profiles,
    queries: [Query.equal("userId", user.$id), Query.limit(1)]
  });
  if (existing.rows.length > 0) {
    return Response.json({ error: "A study profile already exists. Open Settings to make changes." }, { status: 409 });
  }

  const now = new Date().toISOString();
  const stage = parsed.data.subjects.find((subject) => subject.qualification !== "BGE")?.qualification ?? "National 4";
  const createdSubjects: string[] = [];

  try {
    for (const subject of parsed.data.subjects) {
      const row = await db.createRow({
        databaseId: ids.databaseId,
        tableId: ids.subjects,
        rowId: ID.unique(),
        data: { userId: user.$id, name: subject.name, qualification: subject.qualification, createdAt: now },
        permissions: ownerOnlyPermissions(user.$id)
      });
      createdSubjects.push(row.$id);
    }

    const profile = await db.createRow({
      databaseId: ids.databaseId,
      tableId: ids.profiles,
      rowId: ID.unique(),
      data: {
        userId: user.$id,
        fullName: parsed.data.fullName,
        stage,
        yearGroup: parsed.data.yearGroup,
        institution: "",
        targetGoal: parsed.data.targetGoal,
        privacyConsentVersion: "modi-privacy-2026-12-24",
        privacyConsentAt: now,
        privacyConsentMethod: parsed.data.ageAttestation === "13_or_older" ? "student_13_plus" : "guardian_attested_under_13",
        createdAt: now
      },
      permissions: ownerOnlyPermissions(user.$id)
    });
    const subjects = await db.listRows({
      databaseId: ids.databaseId,
      tableId: ids.subjects,
      queries: [Query.equal("userId", user.$id), Query.orderAsc("name"), Query.limit(100)]
    });
    return Response.json({ profile, subjects: subjects.rows }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch {
    for (const rowId of createdSubjects) {
      await db.deleteRow({ databaseId: ids.databaseId, tableId: ids.subjects, rowId }).catch(() => undefined);
    }
    return Response.json({ error: "Your study profile could not be created. No partial profile was retained; please try again." }, { status: 503 });
  }
}

/** Update the profile and reconcile subject workspaces in one authenticated operation. */
export async function PATCH(request: Request) {
  const user = await getAuthenticatedUser(request);
  if (!user) return unauthorizedResponse();

  const raw = await request.json().catch(() => null);
  const parsed = settingsSchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: "Check your name, year group and subject selections.", details: parsed.error.flatten() }, { status: 400 });
  }

  const ids = await getIds();
  const db = getAdminTablesDB();
  const profileRows = await db.listRows({
    databaseId: ids.databaseId,
    tableId: ids.profiles,
    queries: [Query.equal("userId", user.$id), Query.limit(1)]
  });
  const existingProfile = profileRows.rows[0];
  if (!existingProfile) return Response.json({ error: "Complete onboarding before editing Settings." }, { status: 409 });

  const currentSubjects = await db.listRows({
    databaseId: ids.databaseId,
    tableId: ids.subjects,
    queries: [Query.equal("userId", user.$id), Query.limit(100)]
  });
  const selectedNames = new Set(parsed.data.subjects.map((subject) => subject.name));
  const currentByName = new Map(currentSubjects.rows.map((row) => [String(row.name), row]));
  const matchedExistingIds = new Set<string>();
  const now = new Date().toISOString();

  for (const selected of parsed.data.subjects) {
    const exact = currentByName.get(selected.name);
    const legacy = exact ? undefined : currentSubjects.rows.find((row) =>
      !matchedExistingIds.has(row.$id) && String(row.name).endsWith(" " + selected.name)
    );
    const existing = exact ?? legacy;
    if (existing) {
      matchedExistingIds.add(existing.$id);
      await db.updateRow({
        databaseId: ids.databaseId,
        tableId: ids.subjects,
        rowId: existing.$id,
        data: { name: selected.name, qualification: selected.qualification }
      });
    } else {
      await db.createRow({
        databaseId: ids.databaseId,
        tableId: ids.subjects,
        rowId: ID.unique(),
        data: { userId: user.$id, name: selected.name, qualification: selected.qualification, createdAt: now },
        permissions: ownerOnlyPermissions(user.$id)
      });
    }
  }

  for (const existing of currentSubjects.rows) {
    if (!matchedExistingIds.has(existing.$id)) {
      await removeWorkspace(db, ids, user.$id, existing.$id);
      await db.deleteRow({ databaseId: ids.databaseId, tableId: ids.subjects, rowId: existing.$id });
    }
  }

  const stage = parsed.data.subjects.find((subject) => subject.qualification !== "BGE")?.qualification ?? "National 4";
  const profile = await db.updateRow({
    databaseId: ids.databaseId,
    tableId: ids.profiles,
    rowId: existingProfile.$id,
    data: {
      fullName: parsed.data.fullName,
      stage,
      yearGroup: parsed.data.yearGroup,
      targetGoal: parsed.data.targetGoal
    }
  });

  const updatedSubjects = await db.listRows({
    databaseId: ids.databaseId,
    tableId: ids.subjects,
    queries: [Query.equal("userId", user.$id), Query.orderAsc("name"), Query.limit(100)]
  });

  return Response.json({ profile, subjects: updatedSubjects.rows }, { headers: { "Cache-Control": "no-store" } });
}
