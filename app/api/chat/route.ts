import { ID, Query } from "node-appwrite";
import { z } from "zod";
import type { ModelMessage } from "ai";
import { getAdminTablesDB, getAppwriteDatabaseId } from "@/lib/appwrite-server";
import { getServerEnv } from "@/lib/env";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/server-auth";
import { ownerOnlyPermissions } from "@/lib/owner-permissions";
import { buildModiSystemPrompt, type StudyStage } from "@/lib/academic-system-prompt";
import { loadModiConstitutionPrompt } from "@/lib/modi-constitution";
import {
  AllProvidersExhaustedError,
  ProviderStreamInterruptedError,
  streamModiResponse,
} from "@/lib/ai-router";
import {
  acquireDistributedQueueSlot,
  createQueueRequestId,
  logQueueTelemetry,
  QueueOverloadedError,
  QueueWaitTimeoutError,
} from "@/lib/distributed-queue";
import {
  enforceStudentConcurrency,
  StudentConcurrencyLimitError,
  type StudentSlotLease,
} from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300; // Vercel Hobby Fluid Compute maximum; the queue wait default is 90 seconds.

const bodySchema = z.object({
  threadId: z.string().min(1).max(36),
  content: z.string().trim().min(1).max(12_000),
}).strict();

async function tableIds() {
  const env = getServerEnv();
  return {
    databaseId: await getAppwriteDatabaseId(),
    profiles: env.APPWRITE_PROFILES_TABLE_ID,
    subjects: env.APPWRITE_SUBJECTS_TABLE_ID,
    threads: env.APPWRITE_THREADS_TABLE_ID,
    messages: env.APPWRITE_MESSAGES_TABLE_ID,
  };
}

function jsonError(message: string, status: number, code: string) {
  return Response.json({ error: message, code }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function isCapacityError(error: unknown): error is AllProvidersExhaustedError | QueueWaitTimeoutError | QueueOverloadedError {
  return error instanceof AllProvidersExhaustedError
    || error instanceof QueueWaitTimeoutError
    || error instanceof QueueOverloadedError;
}

export async function POST(request: Request) {
  const user = await getAuthenticatedUser(request);
  if (!user) return unauthorizedResponse();

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return jsonError("The request body must be valid JSON.", 400, "INVALID_JSON");
  }

  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return jsonError("Please enter a question and select a study thread.", 400, "INVALID_REQUEST");
  }

  const ids = await tableIds();
  const db = getAdminTablesDB();
  const [thread, profileResult] = await Promise.all([
    db.getRow({ databaseId: ids.databaseId, tableId: ids.threads, rowId: parsed.data.threadId }).catch(() => null),
    db.listRows({
      databaseId: ids.databaseId,
      tableId: ids.profiles,
      queries: [Query.equal("userId", user.$id), Query.limit(1)],
    }),
  ]);

  if (!thread || thread.userId !== user.$id) return jsonError("Study thread not found.", 404, "THREAD_NOT_FOUND");
  const profile = profileResult.rows[0];
  if (!profile) return jsonError("Complete your study profile before using Modi.", 409, "ONBOARDING_REQUIRED");

  const subject = await db.getRow({
    databaseId: ids.databaseId,
    tableId: ids.subjects,
    rowId: String(thread.subjectId),
  }).catch(() => null);
  if (!subject || subject.userId !== user.$id) return jsonError("Study subject not found.", 404, "SUBJECT_NOT_FOUND");

  let constitutionPrompt: string;
  try {
    constitutionPrompt = await loadModiConstitutionPrompt({
      fullName: profile.fullName,
      stage: subject.qualification,
      yearGroup: profile.yearGroup,
      targetGoal: profile.targetGoal,
    });
  } catch (error) {
    logQueueTelemetry("governance_library_load_failed", { code: error instanceof Error ? error.name : "unknown" });
    return jsonError("Modi's learning rules are temporarily unavailable. Please retry shortly.", 503, "GOVERNANCE_UNAVAILABLE");
  }

  const requestId = createQueueRequestId();
  let studentLease: StudentSlotLease;
  try {
    studentLease = await enforceStudentConcurrency(user.$id, requestId);
  } catch (error) {
    if (error instanceof StudentConcurrencyLimitError) return jsonError(error.message, 429, error.code);
    logQueueTelemetry("student_slot_error", { userHash: user.$id.slice(0, 8), code: "student_slot_unavailable" });
    return jsonError("Modi could not reserve your study session. Please retry shortly.", 503, "CAPACITY_UNAVAILABLE");
  }

  const permissions = ownerOnlyPermissions(user.$id);
  let priorMessages: ModelMessage[];
  try {
    // Read prior context before saving this prompt so simultaneous requests cannot echo each other.
    const history = await db.listRows({
      databaseId: ids.databaseId,
      tableId: ids.messages,
      queries: [
        Query.equal("userId", user.$id),
        Query.equal("threadId", parsed.data.threadId),
        Query.orderDesc("createdAt"),
        Query.limit(7),
      ],
    });
    priorMessages = history.rows.reverse()
      .filter((row) => row.role === "user" || row.role === "assistant")
      .map((row) => ({ role: row.role as "user" | "assistant", content: String(row.content) }));
  } catch {
    await studentLease.release().catch(() => undefined);
    return jsonError("Modi could not load your recent study context. Please retry.", 503, "HISTORY_UNAVAILABLE");
  }

  const acceptedAt = new Date().toISOString();
  try {
    // Save the question before queuing so free-capacity exhaustion never loses the student's prompt.
    await db.createRow({
      databaseId: ids.databaseId,
      tableId: ids.messages,
      rowId: ID.unique(),
      data: {
        userId: user.$id,
        threadId: parsed.data.threadId,
        role: "user",
        content: parsed.data.content,
        createdAt: acceptedAt,
      },
      permissions,
    });
  } catch (error) {
    await studentLease.release().catch(() => undefined);
    logQueueTelemetry("request_persist_failed", {
      userHash: user.$id.slice(0, 8),
      code: error instanceof Error ? error.name : "unknown",
    });
    return jsonError("Your question could not be saved. Please try again.", 503, "MESSAGE_SAVE_FAILED");
  }

  const encoder = new TextEncoder();
  const abortController = new AbortController();
  const abortFromRequest = () => abortController.abort();
  request.signal.addEventListener("abort", abortFromRequest, { once: true });

  const emit = (controller: ReadableStreamDefaultController<Uint8Array>, event: string, payload: unknown) => {
    try {
      controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`));
    } catch {
      // The browser disconnected. The abort signal will release leases.
    }
  };

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let queueLease: Awaited<ReturnType<typeof acquireDistributedQueueSlot>> | undefined;
      let leaseTimer: ReturnType<typeof setInterval> | undefined;
      let heartbeatTimer: ReturnType<typeof setInterval> | undefined;
      let answer = "";
      let provider = "unknown";
      let completed = false;
      let assistantSaved = false;
      const saveAssistant = async (providerValue: string) => {
        if (assistantSaved || !answer.trim()) return;
        await db.createRow({
          databaseId: ids.databaseId,
          tableId: ids.messages,
          rowId: ID.unique(),
          data: {
            userId: user.$id,
            threadId: parsed.data.threadId,
            role: "assistant",
            content: answer,
            provider: providerValue,
            createdAt: new Date().toISOString(),
          },
          permissions,
        });
        assistantSaved = true;
      };

      try {
        // Normal requests go straight to the provider race. The queue is only
        // entered below if every configured provider pool returns HTTP 429.
        heartbeatTimer = setInterval(() => {
          try { controller.enqueue(encoder.encode(`: keep-alive\n\n`)); } catch { /* disconnected */ }
        }, 15_000);

        leaseTimer = setInterval(() => {
          void Promise.all([
            studentLease.renew(),
            queueLease?.renew(),
          ]).catch((error) => {
            logQueueTelemetry("lease_renewal_failed", { code: error instanceof Error ? error.name : "unknown" });
          });
        }, 25_000);

        const messages: ModelMessage[] = [
          ...priorMessages.slice(-7),
          { role: "user" as const, content: parsed.data.content },
        ].slice(-8);
        emit(controller, "status", { state: "thinking" });

        const diagramRelatedRequest = /\b(diagram|draw|illustrat|label(?:led|ed)?|schematic|flowchart|graph|plot|circuit|apparatus|lens|cell structure|particle model|logic gate|molecule|anatomy)\b/i.test(parsed.data.content);

        const streamAnswer = async () => {
          for await (const token of streamModiResponse({
            instructions: [constitutionPrompt, buildModiSystemPrompt(String(subject.qualification) as StudyStage, String(subject.name))].join("\n\n"),
            messages,
            abortSignal: abortController.signal,
            maxOutputTokens: diagramRelatedRequest ? 2_400 : 1_200,
            onEvent: (event) => {
              if (event.type === "provider_attempt") {
                provider = event.provider;
                emit(controller, "provider", { provider: event.provider, model: event.modelId });
              } else if (event.type === "provider_fallback") {
                provider = event.to;
                emit(controller, "provider", { provider: event.to, fallback: true, reason: event.reason });
              } else if (event.type === "provider_success") {
                provider = event.provider;
                emit(controller, "status", { state: "generating", provider });
              }
            },
          })) {
            answer += token;
            emit(controller, "token", { text: token });
          }
        };

        try {
          await streamAnswer();
        } catch (error) {
          if (!(error instanceof AllProvidersExhaustedError) || !error.quotaExhausted) throw error;

          logQueueTelemetry("all_provider_pools_rate_limited", {
            userHash: user.$id.slice(0, 8),
            failures: error.providerErrors.length,
          });
          queueLease = await acquireDistributedQueueSlot(user.$id, requestId, async (status) => {
            if (status.type === "queued") {
              emit(controller, "status", { state: "queued", position: status.position });
            } else {
              emit(controller, "status", { state: "thinking" });
            }
          }, abortController.signal);

          // This queued retry is reserved for the all-pools-HTTP-429 case.
          // Standard requests bypass the global requests-per-second gate.
          await streamAnswer();
        }

        if (!answer.trim()) throw new Error("The AI provider returned an empty answer.");
        await saveAssistant(provider);
        if (!thread.title || ["New study session", "Getting started"].includes(String(thread.title))) {
          try {
            const titleTokens: string[] = [];
            for await (const token of streamModiResponse({
              instructions: "Create a concise, meaningful title of 3 to 7 words for this educational conversation. Return only the title, without quotes or explanation.",
              messages: [{
                role: "user",
                content: `Subject: ${String(subject.name)}\nStudent's first message: ${parsed.data.content}\nModi's response summary: ${answer.slice(0, 900)}`,
              }],
              abortSignal: abortController.signal,
              maxOutputTokens: 32,
            })) titleTokens.push(token);
            const title = titleTokens.join("").replace(/[\r\n"'\x60#*_]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
            if (title) await db.updateRow({
              databaseId: ids.databaseId, tableId: ids.threads, rowId: thread.$id,
              data: { title, updatedAt: new Date().toISOString() },
            });
          } catch (titleError) {
            logQueueTelemetry("thread_title_generation_failed", { code: titleError instanceof Error ? titleError.name : "unknown" });
          }
        }
        completed = true;
        emit(controller, "complete", { provider });
        logQueueTelemetry("answer_completed", { provider, userHash: user.$id.slice(0, 8), chars: answer.length });
      } catch (error) {
        if (isCapacityError(error)) {
          const message = "Modi has reached temporary free capacity for the moment—your question is saved, please try again shortly";
          emit(controller, "capacity", { message, code: error.code });
          logQueueTelemetry("free_capacity_exhausted", { userHash: user.$id.slice(0, 8), code: error.code });
        } else if (error instanceof ProviderStreamInterruptedError) {
          await saveAssistant(`interrupted:${provider}`).catch(() => undefined);
          emit(controller, "error", {
            message: answer.trim()
              ? "The stream stopped after a partial answer. The partial response has been saved; send another question to request a complete explanation."
              : "The AI response was interrupted. Press Send to request a complete answer.",
          });
          logQueueTelemetry("provider_stream_interrupted", { provider, userHash: user.$id.slice(0, 8), partialChars: answer.length });
        } else if (abortController.signal.aborted) {
          await saveAssistant(`stopped:${provider}`).catch(() => undefined);
          emit(controller, "stopped", { message: "Generation stopped." });
          logQueueTelemetry("student_stopped_generation", { userHash: user.$id.slice(0, 8), partialChars: answer.length });
        } else {
          emit(controller, "error", { message: "Modi could not complete this answer. Your question is saved; please try again." });
          logQueueTelemetry("chat_stream_failed", { userHash: user.$id.slice(0, 8), code: error instanceof Error ? error.name : "unknown" });
        }
      } finally {
        if (leaseTimer) clearInterval(leaseTimer);
        if (heartbeatTimer) clearInterval(heartbeatTimer);
        request.signal.removeEventListener("abort", abortFromRequest);
        await queueLease?.release(completed ? "completed" : abortController.signal.aborted ? "cancelled" : "failed").catch(() => undefined);
        await studentLease.release().catch(() => undefined);
        try { controller.close(); } catch { /* consumer already closed */ }
      }
    },
    cancel() {
      abortController.abort();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
