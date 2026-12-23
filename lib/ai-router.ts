import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createGroq } from "@ai-sdk/groq";
import { streamText, type LanguageModel, type ModelMessage } from "ai";
import { getGeminiKeys, getServerEnv } from "@/lib/env";
import { reserveGeminiKeyIndex, reserveGroqBudget, reserveOpenRouterBudget } from "@/lib/distributed-queue";

export const MODI_MODELS = {
  gemini: "gemini-3.5-flash-lite",
  groqPrimary: "openai/gpt-oss-120b",
  groqSecondary: "qwen/qwen3.8-27b",
  openRouter: "openrouter/free"
} as const;

export type ProviderName = "gemini" | "groq" | "openrouter";
type ProviderCandidate = { provider: ProviderName; modelId: string; model: LanguageModel; keyOrdinal?: number };
export type RouterEvent =
  | { type: "provider_attempt"; provider: ProviderName; modelId: string }
  | { type: "provider_fallback"; from: ProviderName; to: ProviderName; reason: string }
  | { type: "provider_success"; provider: ProviderName; modelId: string };

export class AllProvidersExhaustedError extends Error {
  readonly code = "AI_CAPACITY_EXHAUSTED";
  readonly quotaExhausted: boolean;
  readonly providerErrors: Array<{ provider: string; modelId: string; statusCode?: number }>;
  constructor(providerErrors: Array<{ provider: string; modelId: string; statusCode?: number }>, quotaExhausted: boolean) {
    super("Modi has reached temporary free capacity for the moment—your question is saved, please try again shortly.");
    this.name = "AllProvidersExhaustedError";
    this.providerErrors = providerErrors;
    this.quotaExhausted = quotaExhausted;
  }
}

export class ProviderStreamInterruptedError extends Error {
  readonly code = "AI_STREAM_INTERRUPTED";
  constructor(provider: ProviderName, cause: unknown) {
    super(`The ${provider} stream stopped after output had started. The partial answer is retained in this session; retry to request a complete response.`, { cause });
    this.name = "ProviderStreamInterruptedError";
  }
}

// Round-robin state is isolate-local. Independent Google projects have independent quotas;
// duplicate keys from the same project do not multiply its quota.
function readStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const candidate = error as { statusCode?: unknown; status?: unknown; response?: { status?: unknown }; data?: { statusCode?: unknown } };
  return [candidate.statusCode, candidate.status, candidate.response?.status, candidate.data?.statusCode]
    .find((value): value is number => typeof value === "number");
}

function isRetryable(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  const status = readStatusCode(error);
  return status === 401 || status === 403 || status === 408 || status === 409 || status === 425 || status === 429 || status === 402 || (status !== undefined && status >= 500);
}

function abortError(): DOMException { return new DOMException("Request aborted", "AbortError"); }
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { signal?.removeEventListener("abort", onAbort); resolve(); }, ms);
    const onAbort = () => { clearTimeout(timeout); reject(abortError()); };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
function backoffMs(retryIndex: number): number {
  const base = Math.min(300 * 2 ** Math.min(retryIndex, 3), 2_400);
  return base + Math.floor(Math.random() * Math.max(80, base * 0.35));
}

async function buildCandidates(): Promise<ProviderCandidate[]> {
  const env = getServerEnv();
  const candidates: ProviderCandidate[] = [];
  const keys = getGeminiKeys();
  if (keys.length) {
    const start = await reserveGeminiKeyIndex(keys.length);
    for (let offset = 0; offset < keys.length; offset += 1) {
      const ordinal = (start + offset) % keys.length;
      candidates.push({
        provider: "gemini",
        modelId: MODI_MODELS.gemini,
        model: createGoogleGenerativeAI({ apiKey: keys[ordinal] })(MODI_MODELS.gemini),
        keyOrdinal: ordinal + 1
      });
    }
  }

  // Groq participates automatically whenever GROQ_API_KEY is non-empty.
  if (env.GROQ_API_KEY) {
    const groq = createGroq({ apiKey: env.GROQ_API_KEY });
    candidates.push(
      { provider: "groq", modelId: MODI_MODELS.groqPrimary, model: groq(MODI_MODELS.groqPrimary) },
      { provider: "groq", modelId: MODI_MODELS.groqSecondary, model: groq(MODI_MODELS.groqSecondary) }
    );
  }

  // OpenRouter remains last-resort overflow only.
  if (env.OPENROUTER_API_KEY) {
    const openRouter = createOpenAI({
      apiKey: env.OPENROUTER_API_KEY,
      baseURL: "https://openrouter.ai/api/v1",
      name: "openrouter",
      headers: {
        "HTTP-Referer": env.NEXT_PUBLIC_SITE_URL ?? "https://modupath-public-site.vercel.app",
        "X-Title": "Modi — Your Pathway to Excellence"
      }
    });
    candidates.push({ provider: "openrouter", modelId: MODI_MODELS.openRouter, model: openRouter.chat(MODI_MODELS.openRouter) });
  }
  return candidates;
}

export type StreamModiInput = {
  instructions: string;
  messages: ModelMessage[];
  abortSignal?: AbortSignal;
  onEvent?: (event: RouterEvent) => void | Promise<void>;
  maxOutputTokens?: number;
};

/**
 * Fail over before output starts only: Gemini keys -> Groq models -> OpenRouter free.
 * Once a token has reached the client, switching models would splice two different answers.
 */
export async function* streamModiResponse(input: StreamModiInput): AsyncGenerator<string, void, void> {
  const candidates = await buildCandidates();
  if (!candidates.length) throw new AllProvidersExhaustedError([], false);

  const errors: Array<{ provider: string; modelId: string; statusCode?: number }> = [];
  let previousProvider: ProviderName | undefined;
  let retries = 0;

  for (const candidate of candidates) {
    if (input.abortSignal?.aborted) throw abortError();
    if (candidate.provider === "groq" && !(await reserveGroqBudget(candidate.modelId))) {
      errors.push({ provider: candidate.provider, modelId: candidate.modelId, statusCode: 429 });
      previousProvider = candidate.provider;
      await input.onEvent?.({ type: "provider_fallback", from: "gemini", to: "groq", reason: `Groq Free-plan request budget exhausted for ${candidate.modelId}` });
      continue;
    }
    if (candidate.provider === "openrouter" && !(await reserveOpenRouterBudget())) {
      errors.push({ provider: candidate.provider, modelId: candidate.modelId, statusCode: 429 });
      await input.onEvent?.({ type: "provider_fallback", from: previousProvider ?? "groq", to: "openrouter", reason: "OpenRouter free-tier request budget exhausted" });
      continue;
    }
    if (previousProvider && previousProvider !== candidate.provider) {
      await input.onEvent?.({ type: "provider_fallback", from: previousProvider, to: candidate.provider, reason: "Previous provider key or model was unavailable or rate-limited" });
    }
    await input.onEvent?.({ type: "provider_attempt", provider: candidate.provider, modelId: candidate.modelId });

    let emitted = false;
    try {
      let streamError: unknown;
      const result = streamText({
        model: candidate.model,
        instructions: input.instructions,
        messages: input.messages,
        abortSignal: input.abortSignal,
        maxRetries: 0,
        maxOutputTokens: input.maxOutputTokens ?? 1_200,
        temperature: 0.25,
        onError: (event: { error: unknown }) => { streamError = event.error; }
      });
      for await (const part of result.textStream) {
        if (!emitted) {
          emitted = true;
          await input.onEvent?.({ type: "provider_success", provider: candidate.provider, modelId: candidate.modelId });
        }
        yield part;
      }
      if (streamError) {
        if (emitted) throw new ProviderStreamInterruptedError(candidate.provider, streamError);
        throw streamError;
      }
      if (emitted) return;
      throw new Error(`${candidate.provider} returned an empty stream.`);
    } catch (error) {
      if (error instanceof ProviderStreamInterruptedError) throw error;
      if (emitted) throw new ProviderStreamInterruptedError(candidate.provider, error);
      const statusCode = readStatusCode(error);
      errors.push({ provider: candidate.provider, modelId: candidate.modelId, statusCode });
      if (!isRetryable(error)) throw error;
      previousProvider = candidate.provider;
      await sleep(backoffMs(retries), input.abortSignal);
      retries += 1;
    }
  }
  const quotaExhausted = errors.length > 0 && errors.every((entry) => entry.statusCode === 429 || entry.statusCode === 402 || entry.statusCode === 403);
  throw new AllProvidersExhaustedError(errors, quotaExhausted);
}
