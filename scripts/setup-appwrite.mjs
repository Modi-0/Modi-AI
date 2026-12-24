import { Client, TablesDB, AppwriteException } from "node-appwrite";
import { loadEnvFile } from "node:process";

try { loadEnvFile(".env.local"); } catch { /* Environment may be injected by a host. */ }

const endpoint = process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT ?? "https://fra.cloud.appwrite.io/v1";
const projectId = process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID;
const apiKey = process.env.APPWRITE_API_KEY;
let databaseId = process.env.APPWRITE_DATABASE_ID?.trim() || "modi_db";
if (!projectId || !apiKey) {
  console.error("Set NEXT_PUBLIC_APPWRITE_PROJECT_ID and APPWRITE_API_KEY in .env.local first.");
  process.exit(1);
}

const ids = {
  profiles: process.env.APPWRITE_PROFILES_TABLE_ID ?? "profiles",
  subjects: process.env.APPWRITE_SUBJECTS_TABLE_ID ?? "subjects",
  threads: process.env.APPWRITE_THREADS_TABLE_ID ?? "threads",
  messages: process.env.APPWRITE_MESSAGES_TABLE_ID ?? "messages",
  queue: process.env.APPWRITE_QUEUE_TABLE_ID ?? "queue_state",
  papers: process.env.APPWRITE_ASSESSMENTS_TABLE_ID ?? "assessment_papers",
  schemes: process.env.APPWRITE_ASSESSMENT_SCHEMES_TABLE_ID ?? "assessment_schemes",
  attempts: process.env.APPWRITE_ATTEMPTS_TABLE_ID ?? "assessment_attempts",
  exams: process.env.APPWRITE_EXAMS_TABLE_ID ?? "exams",
  progress: process.env.APPWRITE_PROGRESS_TABLE_ID ?? "subject_progress"
};
const client = new Client().setEndpoint(endpoint).setProject(projectId).setKey(apiKey);
const db = new TablesDB(client);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const conflict = (error) => error instanceof AppwriteException && error.code === 409;
const resourceRestricted = (error) => error instanceof AppwriteException
  && (error.type === "additional_resource_not_allowed" || String(error.message).includes("additional_resource_not_allowed"));
const notFound = (error) => error instanceof AppwriteException
  && (error.code === 404 || error.type === "database_not_found");

const tables = [
  {
    id: ids.profiles, name: "Student Profiles",
    columns: [
      ["varchar", "userId", 36, true], ["varchar", "fullName", 120, true], ["varchar", "stage", 40, true],
      ["varchar", "yearGroup", 2, false], ["varchar", "privacyConsentVersion", 32, false],
      ["datetime", "privacyConsentAt", null, false], ["varchar", "privacyConsentMethod", 40, false],
      ["varchar", "institution", 180, false], ["text", "targetGoal", null, false], ["datetime", "createdAt", null, true]
    ],
    indexes: [{ key: "user_id_unique", type: "unique", columns: ["userId"] }]
  },
  {
    id: ids.subjects, name: "Student Subjects",
    columns: [
      ["varchar", "userId", 36, true], ["varchar", "name", 120, true], ["varchar", "qualification", 60, true],
      ["datetime", "createdAt", null, true]
    ],
    indexes: [
      { key: "owner_lookup", type: "key", columns: ["userId"] },
      { key: "owner_name", type: "key", columns: ["userId", "name"] }
    ]
  },
  {
    id: ids.threads, name: "Study Threads",
    columns: [
      ["varchar", "userId", 36, true], ["varchar", "subjectId", 36, true], ["varchar", "title", 180, true],
      ["datetime", "createdAt", null, true], ["datetime", "updatedAt", null, true]
    ],
    indexes: [
      { key: "owner_lookup", type: "key", columns: ["userId"] },
      { key: "subject_lookup", type: "key", columns: ["subjectId"] },
      { key: "owner_updated", type: "key", columns: ["userId", "updatedAt"] }
    ]
  },
  {
    id: ids.messages, name: "Chat Messages",
    columns: [
      ["varchar", "userId", 36, true], ["varchar", "threadId", 36, true], ["varchar", "role", 20, true],
      ["longtext", "content", null, true], ["varchar", "provider", 40, false], ["datetime", "createdAt", null, true]
    ],
    indexes: [
      { key: "owner_lookup", type: "key", columns: ["userId"] },
      { key: "thread_time", type: "key", columns: ["threadId", "createdAt"] },
      { key: "owner_thread_time", type: "key", columns: ["userId", "threadId", "createdAt"], orders: ["ASC", "ASC", "DESC"] }
    ]
  },
  {
    id: ids.queue, name: "Distributed Queue State",
    columns: [
      ["varchar", "jobId", 36, true], ["varchar", "userId", 36, true], ["varchar", "status", 20, true],
      ["integer", "position", null, true], ["datetime", "leaseUntil", null, false], ["datetime", "createdAt", null, true]
    ],
    indexes: [
      { key: "job_unique", type: "unique", columns: ["jobId"] },
      { key: "status_position", type: "key", columns: ["status", "position"] },
      { key: "user_status", type: "key", columns: ["userId", "status"] }
    ]
  },
  {
    id: ids.papers, name: "Assessment Papers",
    columns: [
      ["varchar", "userId", 36, true], ["varchar", "subjectId", 36, true], ["varchar", "subject", 120, true],
      ["varchar", "stage", 60, true], ["varchar", "title", 140, true], ["text", "instructions", null, true], ["varchar", "difficulty", 20, true],
      ["varchar", "mode", 12, true], ["integer", "durationSeconds", null, true], ["integer", "maxMarks", null, true],
      ["longtext", "questionsJson", null, true], ["varchar", "status", 20, true], ["datetime", "createdAt", null, true]
    ],
    indexes: [{ key: "owner_lookup", type: "key", columns: ["userId"] }]
  },
  {
    id: ids.schemes, name: "Private Assessment Mark Schemes",
    columns: [
      ["varchar", "userId", 36, true], ["varchar", "paperId", 36, true],
      ["longtext", "markSchemeJson", null, true], ["datetime", "createdAt", null, true]
    ],
    indexes: [
      { key: "paper_unique", type: "unique", columns: ["paperId"] },
      { key: "owner_lookup", type: "key", columns: ["userId"] }
    ]
  },
  {
    id: ids.attempts, name: "Timed Assessment Attempts",
    columns: [
      ["varchar", "userId", 36, true], ["varchar", "paperId", 36, true],
      ["datetime", "startedAt", null, true], ["datetime", "expiresAt", null, true],
      ["datetime", "submittedAt", null, false], ["varchar", "status", 20, true],
      ["varchar", "markStatus", 20, true], ["longtext", "answersJson", null, true],
      ["longtext", "markReportJson", null, false], ["integer", "score", null, false],
      ["integer", "maxMarks", null, true], ["datetime", "createdAt", null, true],
      ["datetime", "updatedAt", null, true]
    ],
    indexes: [
      { key: "paper_unique", type: "unique", columns: ["paperId"] },
      { key: "owner_status", type: "key", columns: ["userId", "status"] }
    ]
  },
  {
    id: ids.exams, name: "Modi Exam Papers",
    columns: [
      ["varchar", "userId", 36, true], ["varchar", "subjectId", 36, true],
      ["varchar", "subject", 120, true], ["varchar", "qualification", 60, true],
      ["varchar", "topic", 180, true], ["varchar", "format", 24, true],
      ["varchar", "mode", 16, true], ["integer", "durationSeconds", null, true],
      ["integer", "maxMarks", null, true], ["longtext", "questionsJson", null, true],
      ["varchar", "status", 24, true], ["datetime", "createdAt", null, true]
    ],
    indexes: [
      { key: "owner_lookup", type: "key", columns: ["userId"] },
      { key: "owner_subject", type: "key", columns: ["userId", "subjectId"] }
    ]
  },
  {
    id: ids.progress, name: "Server-Locked Subject Progress",
    columns: [
      ["varchar", "userId", 36, true], ["varchar", "subjectId", 36, true],
      ["varchar", "subject", 120, true], ["varchar", "qualification", 60, true],
      ["integer", "averageScore", null, true], ["integer", "examsCompleted", null, true],
      ["text", "strongTopics", null, false], ["text", "weakTopics", null, false],
      ["datetime", "lastExamAt", null, false], ["datetime", "updatedAt", null, true]
    ],
    indexes: [
      { key: "subject_unique", type: "unique", columns: ["subjectId"] },
      { key: "owner_lookup", type: "key", columns: ["userId"] }
    ]
  }
];

async function ensureDatabase() {
  try {
    await db.get({ databaseId });
    console.log(`Using configured database ${databaseId}`);
    return;
  } catch (error) {
    if (!notFound(error)) throw error;
  }

  try {
    await db.create({ databaseId, name: "Modi", enabled: true, specification: "serverless" });
    console.log(`Created database ${databaseId}`);
    return;
  } catch (error) {
    if (conflict(error)) {
      await db.get({ databaseId });
      console.log(`Database ${databaseId} already exists`);
      return;
    }
    if (!resourceRestricted(error)) throw error;
  }

  // Appwrite Free may refuse an additional database. Reuse the first existing one
  // and create/verify Modi's ten tables in that database instead.
  const existing = await db.list();
  const first = existing.databases?.[0];
  if (!first?.$id) {
    throw new Error(
      `Appwrite refused to create '${databaseId}' because of the project resource limit, and no existing database is available. Create a database manually or upgrade the Appwrite plan.`,
    );
  }
  const requestedId = databaseId;
  databaseId = first.$id;
  console.warn(JSON.stringify({
    component: "modi_appwrite_setup",
    event: "database_fallback_selected",
    requestedDatabaseId: requestedId,
    resolvedDatabaseId: databaseId,
    reason: "additional_resource_not_allowed",
  }));
  console.log(`Appwrite Free resource limit reached. Reusing existing database '${databaseId}'.`);
}

async function listColumns(tableId) {
  const result = await db.listColumns({ databaseId, tableId });
  return result.columns ?? [];
}

async function waitForColumn(tableId, key) {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    const current = (await listColumns(tableId)).find((column) => column.key === key);
    if (current?.status === "available") return;
    if (current?.status === "failed") throw new Error(`Column ${tableId}.${key} failed: ${current.error ?? "unknown error"}`);
    await pause(600);
  }
  throw new Error(`Timed out waiting for ${tableId}.${key}`);
}

async function ensureColumn(tableId, [type, key, size, required]) {
  const existing = (await listColumns(tableId)).find((column) => column.key === key);
  if (existing) {
    if (existing.status !== "available") await waitForColumn(tableId, key);
    return;
  }
  const base = { databaseId, tableId, key, required };
  try {
    if (type === "varchar") await db.createVarcharColumn({ ...base, size });
    else if (type === "text") await db.createTextColumn(base);
    else if (type === "longtext") await db.createLongtextColumn(base);
    else if (type === "integer") await db.createIntegerColumn(base);
    else if (type === "datetime") await db.createDatetimeColumn(base);
    else throw new Error(`Unsupported column type ${type}`);
  } catch (error) {
    if (!conflict(error)) throw error;
  }
  await waitForColumn(tableId, key);
  console.log(`  Column ready: ${key}`);
}

async function listIndexes(tableId) {
  const result = await db.listIndexes({ databaseId, tableId });
  return result.indexes ?? [];
}

async function ensureIndex(tableId, index) {
  const existing = (await listIndexes(tableId)).find((item) => item.key === index.key);
  if (!existing) {
    try {
      await db.createIndex({ databaseId, tableId, ...index });
    } catch (error) {
      if (!conflict(error)) throw error;
    }
  }
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    const current = (await listIndexes(tableId)).find((item) => item.key === index.key);
    if (current?.status === "available") return;
    if (current?.status === "failed") throw new Error(`Index ${index.key} failed: ${current.error ?? "unknown error"}`);
    await pause(600);
  }
  throw new Error(`Timed out waiting for index ${tableId}.${index.key}`);
}

async function ensureTable(definition) {
  try {
    await db.createTable({
      databaseId,
      tableId: definition.id,
      name: definition.name,
      permissions: [],
      rowSecurity: true,
      enabled: true
    });
    console.log(`Created table ${definition.id}`);
  } catch (error) {
    if (!conflict(error)) throw error;
    const existing = await db.getTable({ databaseId, tableId: definition.id });
    if (existing.rowSecurity !== true || (existing.$permissions?.length ?? 0) !== 0) {
      await db.updateTable({ databaseId, tableId: definition.id, name: definition.name, permissions: [], rowSecurity: true, enabled: true });
    }
    console.log(`Table ${definition.id} already exists; enforcing row security`);
  }
  for (const column of definition.columns) await ensureColumn(definition.id, column);
  for (const index of definition.indexes) await ensureIndex(definition.id, index);
}

async function main() {
  console.log(`Setting up Modi on ${endpoint} (${projectId})`);
  await ensureDatabase();
  for (const table of tables) await ensureTable(table);
  console.log("\nModi schema is ready.");
  console.log("All ten tables have rowSecurity=true and no table-level permissions.");
  console.log("Student-owned profile/workspace rows may use owner permissions; subject_progress rows must be created with read-only Permission.read(Role.user(userId)) permissions only.");
  console.log("Queue rows are created by the server and receive owner-only row permissions; never grant table-wide access.");
}

main().catch((error) => {
  console.error("Appwrite setup failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
