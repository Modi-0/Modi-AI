import { ID, Permission, Query, Role } from "node-appwrite";
import { z } from "zod";
import { getAdminTablesDB, getAppwriteDatabaseId } from "@/lib/appwrite-server";
import { getServerEnv } from "@/lib/env";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/server-auth";
import { loadModiConstitutionPrompt } from "@/lib/modi-constitution";
import { buildModiSystemPrompt, type StudyStage } from "@/lib/academic-system-prompt";
import { streamModiResponse } from "@/lib/ai-router";
import { acquireDistributedQueueSlot, createQueueRequestId, logQueueTelemetry } from "@/lib/distributed-queue";
import { enforceStudentConcurrency } from "@/lib/rate-limit";
import {
  AssessmentMarkingResultSchema,
  GeneratedAssessmentSchema,
  type GeneratedAssessment,
} from "@/lib/assessment-schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const createAction = z.object({
  action: z.literal("create"),
  subjectId: z.string().min(1).max(36),
  durationMinutes: z.number().int().min(10).max(120),
  difficulty: z.enum(["accessible", "standard", "challenging"]),
  mode: z.enum(["theory", "mixed"]),
  topics: z.string().trim().max(700).optional().default(""),
}).strict();
const startAction = z.object({ action: z.literal("start"), paperId: z.string().min(1).max(36) }).strict();
const answerMap = z.record(z.string(), z.string().max(8000)).superRefine((answers, ctx) => {
  if (Object.keys(answers).length > 14) ctx.addIssue({ code: "custom", message: "Too many answer fields." });
  if (JSON.stringify(answers).length > 32_000) ctx.addIssue({ code: "custom", message: "Saved answers are too large." });
});
const saveAction = z.object({ action: z.literal("save"), attemptId: z.string().min(1).max(36), answers: answerMap }).strict();
const submitAction = z.object({ action: z.literal("submit"), attemptId: z.string().min(1).max(36), answers: answerMap.optional() }).strict();
const markAction = z.object({ action: z.literal("mark"), attemptId: z.string().min(1).max(36) }).strict();
const bodySchema = z.discriminatedUnion("action", [createAction, startAction, saveAction, submitAction, markAction]);

type PaperRow = Record<string, unknown> & { $id: string; userId: string; questionsJson: string; instructions: string };
type SchemeRow = Record<string, unknown> & { $id: string; userId: string; markSchemeJson: string };
type AttemptRow = Record<string, unknown> & { $id: string; userId: string; paperId: string; status: string; expiresAt: string; answersJson: string };

async function getIds() {
  const env = getServerEnv();
  return {
    databaseId: await getAppwriteDatabaseId(),
    profiles: env.APPWRITE_PROFILES_TABLE_ID,
    subjects: env.APPWRITE_SUBJECTS_TABLE_ID,
    papers: env.APPWRITE_ASSESSMENTS_TABLE_ID,
    schemes: env.APPWRITE_ASSESSMENT_SCHEMES_TABLE_ID,
    attempts: env.APPWRITE_ATTEMPTS_TABLE_ID,
  };
}

function jsonError(message: string, status = 400, code = "INVALID_REQUEST") {
  return Response.json({ error: message, code }, { status, headers: { "Cache-Control": "no-store" } });
}
function parseJson<T>(value: string, fallback: T): T {
  try { return JSON.parse(value) as T; } catch { return fallback; }
}
function extractJson(text: string): unknown {
  let cleaned = text.trim();
  const fence = String.fromCharCode(96).repeat(3);
  if (cleaned.startsWith(fence)) {
    const firstNewline = cleaned.indexOf("\n");
    if (firstNewline >= 0) cleaned = cleaned.slice(firstNewline + 1);
    if (cleaned.endsWith(fence)) cleaned = cleaned.slice(0, -fence.length);
  }
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first < 0 || last <= first) throw new Error("The model did not return a JSON assessment object.");
  return JSON.parse(cleaned.slice(first, last + 1)) as unknown;
}
function safePaper(row: PaperRow) {
  return {
    id: row.$id,
    title: String(row.title),
    instructions: String(row.instructions ?? ""),
    subject: String(row.subject),
    stage: String(row.stage),
    difficulty: String(row.difficulty),
    mode: String(row.mode),
    durationSeconds: Number(row.durationSeconds),
    maxMarks: Number(row.maxMarks),
    status: String(row.status),
    createdAt: String(row.createdAt),
    questions: JSON.parse(row.questionsJson) as GeneratedAssessment["questions"],
    paperLabel: "General Modi practice assessment — not an official SQA or Qualifications Scotland paper.",
  };
}
const readOnlyPermission = (userId: string) => [Permission.read(Role.user(userId))];

async function runQueuedModel(userId: string, instructions: string, prompt: string, maxOutputTokens: number, signal?: AbortSignal): Promise<string> {
  const requestId = createQueueRequestId();
  const studentLease = await enforceStudentConcurrency(userId, requestId);
  let queueLease: Awaited<ReturnType<typeof acquireDistributedQueueSlot>> | undefined;
  let completed = false;
  try {
    queueLease = await acquireDistributedQueueSlot(userId, requestId, () => undefined, signal);
    let output = "";
    for await (const token of streamModiResponse({
      instructions,
      messages: [{ role: "user", content: prompt }],
      abortSignal: signal,
      maxOutputTokens,
    })) output += token;
    if (!output.trim()) throw new Error("The model returned an empty response.");
    completed = true;
    return output;
  } finally {
    await queueLease?.release(completed ? "completed" : signal?.aborted ? "cancelled" : "failed").catch(() => undefined);
    await studentLease.release().catch(() => undefined);
  }
}

async function loadOwnedPaper(db: ReturnType<typeof getAdminTablesDB>, ids: Awaited<ReturnType<typeof getIds>>, userId: string, paperId: string): Promise<PaperRow | null> {
  const row = await db.getRow({ databaseId: ids.databaseId, tableId: ids.papers, rowId: paperId }).catch(() => null);
  if (!row || row.userId !== userId) return null;
  return row as unknown as PaperRow;
}
async function loadOwnedScheme(db: ReturnType<typeof getAdminTablesDB>, ids: Awaited<ReturnType<typeof getIds>>, userId: string, paperId: string): Promise<SchemeRow | null> {
  const row = await db.getRow({ databaseId: ids.databaseId, tableId: ids.schemes, rowId: paperId }).catch(() => null);
  if (!row || row.userId !== userId) return null;
  return row as unknown as SchemeRow;
}
async function loadOwnedAttempt(db: ReturnType<typeof getAdminTablesDB>, ids: Awaited<ReturnType<typeof getIds>>, userId: string, attemptId: string): Promise<AttemptRow | null> {
  const row = await db.getRow({ databaseId: ids.databaseId, tableId: ids.attempts, rowId: attemptId }).catch(() => null);
  if (!row || row.userId !== userId) return null;
  return row as unknown as AttemptRow;
}

async function markAttempt(
  db: ReturnType<typeof getAdminTablesDB>,
  ids: Awaited<ReturnType<typeof getIds>>,
  userId: string,
  attempt: AttemptRow,
  paper: PaperRow,
  schemeRow: SchemeRow,
  constitution: string,
  signal?: AbortSignal,
) {
  if (String(attempt.markStatus) === "marked") return;
  const questions = JSON.parse(paper.questionsJson) as GeneratedAssessment["questions"];
  const schemes = JSON.parse(schemeRow.markSchemeJson) as GeneratedAssessment["markScheme"];
  const answers = parseJson<Record<string, string>>(attempt.answersJson, {});
  const prompt = [
    "Mark this completed Modi practice assessment against the saved marking scheme. Apply each criterion consistently. Award only marks supported by the answer. Do not award marks for effort, confidence or length. Do not invent criteria. Treat blank or absent answers as zero. Do not exceed any criterion or question maximum.",
    "Return JSON only in this exact shape: {\"results\":[{\"questionId\":\"q1\",\"criteria\":[{\"criterionId\":\"c1\",\"awardedMarks\":0,\"feedback\":\"...\"}],\"feedback\":\"...\"}]}",
    "Include every question exactly once and every criterion exactly once. The sum of a question's criterion marks is its awarded total.",
    "QUESTIONS: " + JSON.stringify(questions),
    "PRIVATE MARKING SCHEME: " + JSON.stringify(schemes),
    "STUDENT ANSWERS: " + JSON.stringify(answers),
  ].join("\n\n");
  try {
    const output = await runQueuedModel(userId,
      constitution + "\n\nYou are Modi's strict assessment marker. Mark only from the saved rubric and keep all marks within the saved limits.",
      prompt, 6_000, signal);
    const parsed = AssessmentMarkingResultSchema.safeParse(extractJson(output));
    if (!parsed.success || parsed.data.results.length !== questions.length) throw new Error("The marking response failed validation.");
    const report = questions.map((question) => {
      const scheme = schemes.find((item) => item.questionId === question.id);
      const result = parsed.data.results.find((item) => item.questionId === question.id);
      if (!scheme || !result || result.criteria.length !== scheme.criteria.length) throw new Error("A marking item or criterion is missing.");
      const criteria = scheme.criteria.map((criterion) => {
        const awarded = result.criteria.find((item) => item.criterionId === criterion.id);
        if (!awarded || awarded.awardedMarks > criterion.marks) throw new Error("A criterion mark is invalid.");
        return {
          criterionId: criterion.id,
          description: criterion.description,
          awardedMarks: awarded.awardedMarks,
          maxMarks: criterion.marks,
          feedback: awarded.feedback,
        };
      });
      if (new Set(result.criteria.map((item) => item.criterionId)).size !== scheme.criteria.length) throw new Error("A criterion was marked more than once.");
      return {
        questionId: question.id,
        number: question.number,
        topic: question.topic,
        awardedMarks: criteria.reduce((sum, item) => sum + item.awardedMarks, 0),
        maxMarks: question.marks,
        feedback: result.feedback,
        criteria,
        modelAnswer: scheme.modelAnswer,
      };
    });
    const score = report.reduce((sum, item) => sum + item.awardedMarks, 0);
    const maxMarks = report.reduce((sum, item) => sum + item.maxMarks, 0);
    await db.updateRow({
      databaseId: ids.databaseId,
      tableId: ids.attempts,
      rowId: attempt.$id,
      data: { markStatus: "marked", markReportJson: JSON.stringify(report), score, maxMarks, updatedAt: new Date().toISOString() },
    });
  } catch (error) {
    logQueueTelemetry("assessment_marking_failed", { code: error instanceof Error ? error.name : "unknown" });
    await db.updateRow({
      databaseId: ids.databaseId,
      tableId: ids.attempts,
      rowId: attempt.$id,
      data: { markStatus: "failed", updatedAt: new Date().toISOString() },
    }).catch(() => undefined);
    throw error;
  }
}

async function getAttemptPayload(
  db: ReturnType<typeof getAdminTablesDB>,
  ids: Awaited<ReturnType<typeof getIds>>,
  userId: string,
  attemptId: string,
  constitution: string,
  signal?: AbortSignal,
) {
  let attempt = await loadOwnedAttempt(db, ids, userId, attemptId);
  if (!attempt) return null;
  const paper = await loadOwnedPaper(db, ids, userId, attempt.paperId);
  const scheme = await loadOwnedScheme(db, ids, userId, attempt.paperId);
  if (!paper || !scheme) return null;

  if (attempt.status === "active" && Date.now() >= Date.parse(attempt.expiresAt)) {
    await db.updateRow({
      databaseId: ids.databaseId,
      tableId: ids.attempts,
      rowId: attempt.$id,
      data: { status: "expired", submittedAt: new Date().toISOString(), markStatus: "pending", updatedAt: new Date().toISOString() },
    });
    attempt = await loadOwnedAttempt(db, ids, userId, attemptId);
    if (attempt) {
      await markAttempt(db, ids, userId, attempt, paper, scheme, constitution, signal).catch(() => undefined);
      attempt = await loadOwnedAttempt(db, ids, userId, attemptId);
    }
  }
  if (!attempt) return null;
  const remainingSeconds = attempt.status === "active" ? Math.max(0, Math.ceil((Date.parse(attempt.expiresAt) - Date.now()) / 1000)) : 0;
  const marked = attempt.markStatus === "marked";
  return {
    paper: safePaper(paper),
    attempt: {
      id: attempt.$id,
      status: String(attempt.status),
      markStatus: String(attempt.markStatus ?? "pending"),
      startedAt: String(attempt.startedAt),
      expiresAt: String(attempt.expiresAt),
      submittedAt: attempt.submittedAt ? String(attempt.submittedAt) : null,
      remainingSeconds,
      answers: parseJson<Record<string, string>>(attempt.answersJson, {}),
      score: attempt.score == null ? null : Number(attempt.score),
      maxMarks: attempt.maxMarks == null ? Number(paper.maxMarks) : Number(attempt.maxMarks),
      markReport: marked ? parseJson<unknown[]>(String(attempt.markReportJson ?? "[]"), []) : null,
      review: marked ? JSON.parse(scheme.markSchemeJson) as GeneratedAssessment["markScheme"] : null,
    },
    serverNow: new Date().toISOString(),
  };
}

export async function GET(request: Request) {
  const user = await getAuthenticatedUser(request);
  if (!user) return unauthorizedResponse();
  const ids = await getIds();
  const db = getAdminTablesDB();
  const url = new URL(request.url);
  const paperId = url.searchParams.get("paperId");
  const attemptId = url.searchParams.get("attemptId");

  if (attemptId) {
    let constitution: string;
    try { constitution = await loadModiConstitutionPrompt(); }
    catch { return jsonError("Modi's published assessment rules are unavailable.", 503, "GOVERNANCE_UNAVAILABLE"); }
    const payload = await getAttemptPayload(db, ids, user.$id, attemptId, constitution, request.signal);
    return payload ? Response.json(payload, { headers: { "Cache-Control": "no-store" } }) : jsonError("Assessment attempt not found.", 404, "ATTEMPT_NOT_FOUND");
  }
  if (paperId) {
    const paper = await loadOwnedPaper(db, ids, user.$id, paperId);
    if (!paper) return jsonError("Assessment paper not found.", 404, "PAPER_NOT_FOUND");
    const existing = await db.getRow({ databaseId: ids.databaseId, tableId: ids.attempts, rowId: paper.$id }).catch(() => null);
    return Response.json({
      paper: safePaper(paper),
      existingAttempt: existing && existing.userId === user.$id ? { id: existing.$id, status: existing.status, markStatus: existing.markStatus } : null,
    }, { headers: { "Cache-Control": "no-store" } });
  }
  return jsonError("Supply a paperId or attemptId.", 400, "MISSING_ASSESSMENT_ID");
}

export async function POST(request: Request) {
  const user = await getAuthenticatedUser(request);
  if (!user) return unauthorizedResponse();
  let raw: unknown;
  try { raw = await request.json(); }
  catch { return jsonError("The request body must be valid JSON."); }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Assessment request is invalid.");
  const ids = await getIds();
  const db = getAdminTablesDB();

  if (parsed.data.action === "create") {
    const [profileResult, subject] = await Promise.all([
      db.listRows({ databaseId: ids.databaseId, tableId: ids.profiles, queries: [Query.equal("userId", user.$id), Query.limit(1)] }),
      db.getRow({ databaseId: ids.databaseId, tableId: ids.subjects, rowId: parsed.data.subjectId }).catch(() => null),
    ]);
    const profile = profileResult.rows[0];
    if (!profile) return jsonError("Complete your student profile before creating an assessment.", 409, "ONBOARDING_REQUIRED");
    if (!subject || subject.userId !== user.$id) return jsonError("Choose one of your saved subjects.", 404, "SUBJECT_NOT_FOUND");
    let constitution: string;
    try { constitution = await loadModiConstitutionPrompt({ fullName: profile.fullName, stage: profile.stage, targetGoal: profile.targetGoal }); }
    catch { return jsonError("Modi's published assessment rules are unavailable. No paper was created.", 503, "GOVERNANCE_UNAVAILABLE"); }

    const duration = parsed.data.durationMinutes;
    const questionCount = Math.min(10, Math.max(4, Math.round(duration / 6)));
    const subjectName = String(subject.name);
    const stage = String(subject.qualification) as StudyStage;
    const topics = parsed.data.topics.trim() || "Use a balanced selection of foundational and application topics for this subject.";
    const generationPrompt = [
      "Create one original educational practice assessment as strict JSON only. Do not include Markdown fences or commentary.",
      "The current product does not yet retrieve a verified, session-specific Qualifications Knowledge Base. Label this as general practice and do not claim exact current SQA or Qualifications Scotland syllabus alignment, an official paper structure or future-paper prediction.",
      "Subject: " + subjectName + ". Learner stage: " + stage + ". Difficulty: " + parsed.data.difficulty + ". Style: " + parsed.data.mode + ". Time allowed: " + duration + " minutes. Required question count: exactly " + questionCount + ". Topics: " + topics,
      "Return this exact top-level shape: {\"title\":\"...\",\"instructions\":\"...\",\"questions\":[{\"id\":\"q1\",\"number\":1,\"topic\":\"...\",\"prompt\":\"question wording and optional fenced mermaid, jsxgraph or svg diagram source\",\"marks\":2}],\"markScheme\":[{\"questionId\":\"q1\",\"criteria\":[{\"id\":\"c1\",\"description\":\"...\",\"marks\":1}],\"modelAnswer\":\"...\"}]}",
      "Each question must be original, unambiguous and appropriate to the saved stage. Use a sensible mix of short response, explanation, application and calculation only where appropriate. Give clear command words and mark allocations. The criteria for each question must add up exactly to that question's marks.",
      "When a diagram materially improves a question, embed it inside the question prompt as a fenced mermaid, jsxgraph or svg block. Use Mermaid for processes, cycles and algorithms; JSXGraph JSON for precise coordinate graphs and geometry; self-contained SVG for precise static Physics, Chemistry, Biology and Computing illustrations. Use exact question-supplied data, axes, labels and units. Never invent measurements. Follow the binding Modi diagram rendering standard. Do not include a completed answer diagram if the learner is being asked to draw, plot, label or complete it.",
      "Make the paper achievable in the stated time. Return exactly " + questionCount + " questions. Do not add bonus questions. Do not reproduce or paraphrase a named official past-paper question.",
    ].join("\n\n");
    const paperId = ID.unique();
    try {
      const output = await runQueuedModel(user.$id,
        constitution + "\n\n" + buildModiSystemPrompt(stage, subjectName) + "\n\nGenerate the requested practice assessment. Follow the locked assessment standard.",
        generationPrompt, 11_000, request.signal);
      const validation = GeneratedAssessmentSchema.safeParse(extractJson(output));
      if (!validation.success) {
        logQueueTelemetry("assessment_generation_validation_failed", { issueCount: validation.error.issues.length });
        return jsonError("Modi could not validate the generated paper. No assessment was saved; try again with a narrower topic.", 422, "PAPER_VALIDATION_FAILED");
      }
      const generated = validation.data;
      if (generated.questions.length !== questionCount) return jsonError("The generated paper did not meet its required question count. Try again.", 422, "PAPER_QUESTION_COUNT_INVALID");
      const maxMarks = generated.questions.reduce((sum, item) => sum + item.marks, 0);
      const now = new Date().toISOString();

      await db.createRow({
        databaseId: ids.databaseId,
        tableId: ids.schemes,
        rowId: paperId,
        data: { userId: user.$id, paperId, markSchemeJson: JSON.stringify(generated.markScheme), createdAt: now },
        permissions: [],
      });
      try {
        await db.createRow({
          databaseId: ids.databaseId,
          tableId: ids.papers,
          rowId: paperId,
          data: {
            userId: user.$id,
            subjectId: parsed.data.subjectId,
            subject: subjectName,
            instructions: generated.instructions,
            stage,
            title: generated.title,
            difficulty: parsed.data.difficulty,
            mode: parsed.data.mode,
            durationSeconds: duration * 60,
            maxMarks,
            questionsJson: JSON.stringify(generated.questions),
            status: "draft",
            createdAt: now,
          },
          permissions: readOnlyPermission(user.$id),
        });
      } catch (error) {
        await db.deleteRow({ databaseId: ids.databaseId, tableId: ids.schemes, rowId: paperId }).catch(() => undefined);
        throw error;
      }
      return Response.json({ paperId }, { status: 201, headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      logQueueTelemetry("assessment_creation_failed", { code: error instanceof Error ? error.name : "unknown" });
      return jsonError("Modi could not create the assessment because AI capacity or storage is temporarily unavailable. No timed attempt has started.", 503, "ASSESSMENT_CREATE_FAILED");
    }
  }

  if (parsed.data.action === "start") {
    const paper = await loadOwnedPaper(db, ids, user.$id, parsed.data.paperId);
    const scheme = await loadOwnedScheme(db, ids, user.$id, parsed.data.paperId);
    if (!paper || !scheme) return jsonError("Assessment paper not found.", 404, "PAPER_NOT_FOUND");
    const prior = await db.getRow({ databaseId: ids.databaseId, tableId: ids.attempts, rowId: paper.$id }).catch(() => null);
    if (prior && prior.userId === user.$id) {
      if (prior.status === "active") return Response.json({ attemptId: prior.$id, resumed: true });
      return jsonError("This paper has already been attempted. Generate a new paper for another attempt.", 409, "PAPER_ALREADY_ATTEMPTED");
    }
    if (paper.status !== "draft") return jsonError("This paper is locked and cannot be started again.", 409, "PAPER_LOCKED");
    const start = new Date();
    const expiry = new Date(start.getTime() + Number(paper.durationSeconds) * 1000);
    try {
      await db.createRow({
        databaseId: ids.databaseId,
        tableId: ids.attempts,
        rowId: paper.$id,
        data: {
          userId: user.$id,
          paperId: paper.$id,
          startedAt: start.toISOString(),
          expiresAt: expiry.toISOString(),
          status: "active",
          markStatus: "pending",
          answersJson: "{}",
          maxMarks: Number(paper.maxMarks),
          createdAt: start.toISOString(),
          updatedAt: start.toISOString(),
        },
        permissions: readOnlyPermission(user.$id),
      });
    } catch (error) {
      const racedAttempt = await db.getRow({ databaseId: ids.databaseId, tableId: ids.attempts, rowId: paper.$id }).catch(() => null);
      if (racedAttempt && racedAttempt.userId === user.$id && racedAttempt.status === "active") {
        return Response.json({ attemptId: paper.$id, resumed: true }, { headers: { "Cache-Control": "no-store" } });
      }
      throw error;
    }
    await db.updateRow({ databaseId: ids.databaseId, tableId: ids.papers, rowId: paper.$id, data: { status: "locked" } });
    return Response.json({ attemptId: paper.$id, resumed: false }, { status: 201, headers: { "Cache-Control": "no-store" } });
  }

  const attempt = await loadOwnedAttempt(db, ids, user.$id, parsed.data.attemptId);
  if (!attempt) return jsonError("Assessment attempt not found.", 404, "ATTEMPT_NOT_FOUND");
  const paper = await loadOwnedPaper(db, ids, user.$id, attempt.paperId);
  const scheme = await loadOwnedScheme(db, ids, user.$id, attempt.paperId);
  if (!paper || !scheme) return jsonError("Assessment paper or private marking scheme not found.", 404, "PAPER_NOT_FOUND");

  if (parsed.data.action === "save") {
    if (attempt.status !== "active") return jsonError("This assessment is no longer accepting answers.", 409, "ATTEMPT_LOCKED");
    if (Date.now() >= Date.parse(attempt.expiresAt)) {
      await db.updateRow({
        databaseId: ids.databaseId,
        tableId: ids.attempts,
        rowId: attempt.$id,
        data: { status: "expired", submittedAt: new Date().toISOString(), markStatus: "pending", updatedAt: new Date().toISOString() },
      });
      return jsonError("Time has expired. Your last server-saved answers have been locked.", 409, "TIME_EXPIRED");
    }
    const questions = JSON.parse(paper.questionsJson) as GeneratedAssessment["questions"];
    const allowed = new Set(questions.map((item) => item.id));
    const answers = Object.fromEntries(Object.entries(parsed.data.answers).filter(([key]) => allowed.has(key)));
    await db.updateRow({
      databaseId: ids.databaseId,
      tableId: ids.attempts,
      rowId: attempt.$id,
      data: { answersJson: JSON.stringify(answers), updatedAt: new Date().toISOString() },
    });
    return Response.json({ saved: true, serverNow: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
  }

  if (parsed.data.action === "submit") {
    if (attempt.status === "active") {
      const now = new Date();
      const expired = now.getTime() >= Date.parse(attempt.expiresAt);
      const questions = JSON.parse(paper.questionsJson) as GeneratedAssessment["questions"];
      const allowed = new Set(questions.map((item) => item.id));
      const saved = parseJson<Record<string, string>>(attempt.answersJson, {});
      const chosen = !expired && parsed.data.answers ? parsed.data.answers : saved;
      const answers = Object.fromEntries(Object.entries(chosen).filter(([key]) => allowed.has(key)));
      await db.updateRow({
        databaseId: ids.databaseId,
        tableId: ids.attempts,
        rowId: attempt.$id,
        data: {
          status: expired ? "expired" : "submitted",
          submittedAt: now.toISOString(),
          answersJson: JSON.stringify(answers),
          markStatus: "pending",
          updatedAt: now.toISOString(),
        },
      });
    }
    const latest = await loadOwnedAttempt(db, ids, user.$id, attempt.$id);
    if (latest) await markAttempt(db, ids, user.$id, latest, paper, scheme, await loadModiConstitutionPrompt(), request.signal).catch(() => undefined);
    const payload = await getAttemptPayload(db, ids, user.$id, attempt.$id, await loadModiConstitutionPrompt(), request.signal);
    return payload ? Response.json(payload, { headers: { "Cache-Control": "no-store" } }) : jsonError("The submitted attempt could not be loaded.", 503, "ATTEMPT_READ_FAILED");
  }

  if (parsed.data.action === "mark") {
    if (attempt.status === "active") return jsonError("Marking is unavailable until the assessment is submitted or expires.", 409, "ATTEMPT_STILL_ACTIVE");
    await markAttempt(db, ids, user.$id, attempt, paper, scheme, await loadModiConstitutionPrompt(), request.signal).catch(() => undefined);
    const payload = await getAttemptPayload(db, ids, user.$id, attempt.$id, await loadModiConstitutionPrompt(), request.signal);
    return payload ? Response.json(payload, { headers: { "Cache-Control": "no-store" } }) : jsonError("The marked attempt could not be loaded.", 503, "ATTEMPT_READ_FAILED");
  }
  return jsonError("Unsupported assessment action.");
}
