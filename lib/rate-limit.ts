import { acquireStudentSlot } from "@/lib/distributed-queue";
import { getServerEnv } from "@/lib/env";

export function studentConcurrencyMessage(): string {
  const limit = Math.min(1, getServerEnv().MODI_STUDENT_ACTIVE_LIMIT);
  if (limit === 1) {
    return "You currently have a question active. Please wait for Modi to finish answering or stop the current response before sending another.";
  }
  return `You currently have ${limit} questions active. Please wait a moment for Modi to finish answering before sending another.`;
}

export class StudentConcurrencyLimitError extends Error {
  readonly statusCode = 429;
  readonly code = "STUDENT_CONCURRENCY_LIMIT";
  constructor() { super(studentConcurrencyMessage()); this.name = "StudentConcurrencyLimitError"; }
}

export type StudentSlotLease = { renew: () => Promise<void>; release: () => Promise<void> };

export async function enforceStudentConcurrency(userId: string, requestId?: string): Promise<StudentSlotLease> {
  const lease = await acquireStudentSlot(userId, requestId);
  if (!lease) throw new StudentConcurrencyLimitError();
  return lease;
}

/** Trust CF-Connecting-IP only when the Vercel origin is locked to Cloudflare proxy traffic. */
export function getTrustedClientIp(request: Request): string | null {
  if (process.env.TRUST_CLOUDFLARE_HEADERS !== "true") return null;
  const value = request.headers.get("cf-connecting-ip")?.trim();
  if (!value || value.length > 64 || /[\s,]/.test(value)) return null;
  return value;
}
