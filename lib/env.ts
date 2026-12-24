import { z } from "zod";

const serverEnvSchema = z.object({
  NEXT_PUBLIC_APPWRITE_ENDPOINT: z.string().url(),
  NEXT_PUBLIC_APPWRITE_PROJECT_ID: z.string().min(1),
  APPWRITE_API_KEY: z.string().min(1),
  APPWRITE_DATABASE_ID: z.string().default("modi_db"),
  APPWRITE_PROFILES_TABLE_ID: z.string().default("profiles"),
  APPWRITE_SUBJECTS_TABLE_ID: z.string().default("subjects"),
  APPWRITE_THREADS_TABLE_ID: z.string().default("threads"),
  APPWRITE_MESSAGES_TABLE_ID: z.string().default("messages"),
  APPWRITE_QUEUE_TABLE_ID: z.string().default("queue_state"),
  APPWRITE_ASSESSMENTS_TABLE_ID: z.string().default("assessment_papers"),
  APPWRITE_ASSESSMENT_SCHEMES_TABLE_ID: z.string().default("assessment_schemes"),
  APPWRITE_ATTEMPTS_TABLE_ID: z.string().default("assessment_attempts"),
  APPWRITE_EXAMS_TABLE_ID: z.string().default("exams"),
  APPWRITE_PROGRESS_TABLE_ID: z.string().default("subject_progress"),
  GEMINI_API_KEYS: z.string().optional().default(""),
  GROQ_API_KEY: z.string().optional().default(""),
  CEREBRAS_API_KEY: z.string().optional().default(""),
  CLOUDFLARE_ACCOUNT_ID: z.string().optional().default(""),
  CLOUDFLARE_API_TOKEN: z.string().optional().default(""),
  CLOUDFLARE_AI_MODEL: z.string().optional().default("@cf/meta/llama-3.1-8b-instruct"),
  OPENROUTER_API_KEY: z.string().optional().default(""),
  UPSTASH_REDIS_REST_URL: z.string().url().optional().or(z.literal("")),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional().default(""),
  GROQ_FREE_RPM_LIMIT: z.coerce.number().int().min(1).max(10).default(10),
  GROQ_FREE_RPD_LIMIT: z.coerce.number().int().min(1).max(100).default(100),
  OPENROUTER_FREE_RPM_LIMIT: z.coerce.number().int().min(1).max(20).default(20),
  OPENROUTER_FREE_RPD_LIMIT: z.coerce.number().int().min(1).max(50).default(50),
  MODI_QUEUE_GLOBAL_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(12),
  MODI_QUEUE_MAX_WAIT_MS: z.coerce.number().int().min(5_000).max(90_000).default(90_000),
  MODI_QUEUE_POLL_MS: z.coerce.number().int().min(50).max(5_000).default(100),
  MODI_QUEUE_GLOBAL_RPS: z.coerce.number().int().min(1).max(30).default(3),
  MODI_QUEUE_LEASE_MS: z.coerce.number().int().min(30_000).max(300_000).default(120_000),
  MODI_QUEUE_MAX_TICKETS: z.coerce.number().int().min(50).max(2_000).default(500),
  MODI_STUDENT_ACTIVE_LIMIT: z.coerce.number().int().min(1).max(3).default(1),
  MODI_STUDENT_LEASE_MS: z.coerce.number().int().min(30_000).max(300_000).default(120_000),
  NEXT_PUBLIC_SITE_URL: z.string().url().optional(),
  NEXT_PUBLIC_MAX_ACTIVE_PER_STUDENT: z.coerce.number().int().min(1).max(3).default(1)
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;
let cachedServerEnv: ServerEnv | undefined;

export function getServerEnv(): ServerEnv {
  if (cachedServerEnv) return cachedServerEnv;
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
    throw new Error(`Invalid server environment: ${issues.join("; ")}`);
  }
  cachedServerEnv = parsed.data;
  return cachedServerEnv;
}

export function getGeminiKeys(): string[] {
  return [...new Set(getServerEnv().GEMINI_API_KEYS.split(",").map((key) => key.trim()).filter(Boolean))];
}
