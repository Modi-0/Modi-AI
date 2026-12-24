import "server-only";

import { Query, Users } from "node-appwrite";
import { getAdminTablesDB, getAppwriteDatabaseId, createAdminClient } from "@/lib/appwrite-server";
import { getServerEnv } from "@/lib/env";

type DataTable = {
  key: string;
  tableId: string;
};

function getStudentTables(): DataTable[] {
  const env = getServerEnv();
  return [
    { key: "profiles", tableId: env.APPWRITE_PROFILES_TABLE_ID },
    { key: "subjects", tableId: env.APPWRITE_SUBJECTS_TABLE_ID },
    { key: "threads", tableId: env.APPWRITE_THREADS_TABLE_ID },
    { key: "messages", tableId: env.APPWRITE_MESSAGES_TABLE_ID },
    { key: "queue", tableId: env.APPWRITE_QUEUE_TABLE_ID },
    { key: "assessmentPapers", tableId: env.APPWRITE_ASSESSMENTS_TABLE_ID },
    { key: "assessmentMarkSchemes", tableId: env.APPWRITE_ASSESSMENT_SCHEMES_TABLE_ID },
    { key: "assessmentAttempts", tableId: env.APPWRITE_ATTEMPTS_TABLE_ID },
    { key: "exams", tableId: env.APPWRITE_EXAMS_TABLE_ID },
    { key: "subjectProgress", tableId: env.APPWRITE_PROGRESS_TABLE_ID }
  ].filter((table, index, all) => all.findIndex((candidate) => candidate.tableId === table.tableId) === index);
}

async function listAllOwnedRows(tableId: string, userId: string): Promise<Record<string, unknown>[]> {
  const db = getAdminTablesDB();
  const databaseId = await getAppwriteDatabaseId();
  const rows: Record<string, unknown>[] = [];
  let cursor: string | undefined;

  for (let pageNumber = 0; pageNumber < 500; pageNumber += 1) {
    const queries = [Query.equal("userId", userId), Query.limit(100)];
    if (cursor) queries.push(Query.cursorAfter(cursor));
    const page = await db.listRows({ databaseId, tableId, queries });
    rows.push(...(page.rows as unknown as Record<string, unknown>[]));
    if (page.rows.length < 100) break;
    cursor = page.rows[page.rows.length - 1]?.$id;
    if (!cursor) break;
  }

  return rows;
}

/**
 * Export a student's account and every Modi table row owned by that account.
 * Never include API keys, session secrets, JWTs or password material.
 */
export async function exportStudentData(user: { $id: string; name: string; email: string }) {
  const tables = getStudentTables();
  const data = await Promise.all(tables.map(async (table) => ({
    [table.key]: await listAllOwnedRows(table.tableId, user.$id)
  })));

  return {
    product: "Modi by Modupath",
    exportVersion: 1,
    exportedAt: new Date().toISOString(),
    account: {
      userId: user.$id,
      displayName: user.name,
      emailAddress: user.email
    },
    records: Object.assign({}, ...data)
  };
}

/**
 * Delete all student-owned records before removing the Appwrite Auth user.
 * Admin SDK access is server-only; students never receive a write-capable client
 * for subject_progress or assessment marking records.
 */
export async function eraseStudentAccount(userId: string): Promise<void> {
  const db = getAdminTablesDB();
  const databaseId = await getAppwriteDatabaseId();
  const tables = getStudentTables();
  const deleteOrder = [
    "messages",
    "threads",
    "assessmentAttempts",
    "assessmentMarkSchemes",
    "exams",
    "assessmentPapers",
    "subjectProgress",
    "subjects",
    "profiles",
    "queue"
  ];

  for (const key of deleteOrder) {
    const table = tables.find((item) => item.key === key);
    if (!table) continue;
    const rows = await listAllOwnedRows(table.tableId, userId);
    for (const row of rows) {
      if (typeof row.$id !== "string") continue;
      await db.deleteRow({ databaseId, tableId: table.tableId, rowId: row.$id });
    }
  }

  const users = new Users(createAdminClient());
  await users.delete({ userId });
}
