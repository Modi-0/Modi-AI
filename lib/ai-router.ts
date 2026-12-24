import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { createOpenAI } from "@ai-sdk/openai";
import { streamText, type LanguageModel, type ModelMessage } from "ai";
import { getGeminiKeys, getServerEnv } from "@/lib/env";

export const MODI_MODELS = {
  gemini: "gemini-3.5-flash-lite",
  groqPrimary: "openai/gpt-oss-120b",
  groqSecondary: "qwen/qwen3.8-27b",
  cerebras: "gpt-oss-120b",
  openRouter: "openrouter/free",
} as const;

export type ProviderName = "gemini" | "groq" | "cerebras" | "cloudflare" | "openrouter";

type ProviderCandidate = {
  provider: ProviderName;
  modelId: string;
  model: LanguageModel;
  keyOrdinal?: number;
};

type ProviderPool = {
  id: string;
  provider: ProviderName;
  candidates: ProviderCandidate[];
  controller: AbortController;
};

export type RouterEvent =
  | { type: "provider_attempt"; provider: ProviderName; modelId: string }
  | { type: "provider_fallback"; from: ProviderName; to: ProviderName; reason: string }
  | { type: "provider_success"; provider: ProviderName; modelId: string };

export class AllProvidersExhaustedError extends Error {
  readonly code = "AI_CAPACITY_EXHAUSTED";
  readonly quotaExhausted: boolean;
  readonly providerErrors: Array<{ provider: string; modelId: string; statusCode?: number }>;

  constructor(
    providerErrors: Array<{ provider: string; modelId: string; statusCode?: number }>,
    quotaExhausted: boolean,
  ) {
    super(
      quotaExhausted
        ? "Every configured Modi AI provider returned HTTP 429. The request may enter the capacity queue."
        : "No configured Modi AI provider could complete this request.",
    );
    this.name = "AllProvidersExhaustedError";
    this.providerErrors = providerErrors;
    this.quotaExhausted = quotaExhausted;
  }
}

export class ProviderStreamInterruptedError extends Error {
  readonly code = "AI_STREAM_INTERRUPTED";

  constructor(provider: ProviderName, cause: unknown) {
    super(
      "The " + provider + " stream stopped after output had started. The partial answer is retained; retry to request a complete response.",
      { cause },
    );
    this.name = "ProviderStreamInterruptedError";
  }
}

export type StreamModiInput = {
  instructions: string;
  messages: ModelMessage[];
  abortSignal?: AbortSignal;
  onEvent?: (event: RouterEvent) => void | Promise<void>;
  maxOutputTokens?: number;
};

function readStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const candidate = error as {
    statusCode?: unknown;
    status?: unknown;
    response?: { status?: unknown };
    data?: { statusCode?: unknown };
  };
  return [
    candidate.statusCode,
    candidate.status,
    candidate.response?.status,
    candidate.data?.statusCode,
  ].find((value): value is number => typeof value === "number");
}

function isRetryableBeforeOutput(error: unknown): boolean {
  const status = readStatusCode(error);
  if (
    status === 400 || status === 401 || status === 402 || status === 403
    || status === 404 || status === 408 || status === 409 || status === 425
    || status === 429 || (status !== undefined && status >= 500)
  ) {
    return true;
  }
  return error instanceof TypeError
    || (error instanceof Error && /returned an empty stream/i.test(error.message));
}

function abortError(): DOMException {
  return new DOMException("Request aborted", "AbortError");
}

function notify(input: StreamModiInput, event: RouterEvent): void {
  try {
    const result = input.onEvent?.(event);
    if (result && typeof result.then === "function") {
      void result.catch(() => undefined);
    }
  } catch {
    // UI/telemetry callbacks must never block model dispatch.
  }
}

function linkedAbortSignal(...signals: Array<AbortSignal | undefined>): {
  signal: AbortSignal;
  dispose: () => void;
} {
  const controller = new AbortController();
  const listeners: Array<{ signal: AbortSignal; listener: () => void }> = [];

  for (const signal of signals) {
    if (!signal) continue;
    if (signal.aborted) {
      controller.abort(signal.reason);
      break;
    }
    const listener = () => controller.abort(signal.reason);
    signal.addEventListener("abort", listener, { once: true });
    listeners.push({ signal, listener });
  }

  return {
    signal: controller.signal,
    dispose: () => {
      for (const entry of listeners) {
        entry.signal.removeEventListener("abort", entry.listener);
      }
    },
  };
}

function createAsyncQueue<T>() {
  const values: T[] = [];
  const waiters: Array<{
    resolve: (result: IteratorResult<T>) => void;
    reject: (error: unknown) => void;
  }> = [];
  let ended = false;
  let failure: unknown;

  function push(value: T): void {
    if (ended) return;
    const waiter = waiters.shift();
    if (waiter) waiter.resolve({ value, done: false });
    else values.push(value);
  }

  function close(): void {
    if (ended) return;
    ended = true;
    while (waiters.length) waiters.shift()?.resolve({ done: true, value: undefined });
  }

  function fail(error: unknown): void {
    if (ended) return;
    ended = true;
    failure = error;
    while (waiters.length) waiters.shift()?.reject(error);
  }

  function next(): Promise<IteratorResult<T>> {
    if (values.length) return Promise.resolve({ value: values.shift() as T, done: false });
    if (failure !== undefined) return Promise.reject(failure);
    if (ended) return Promise.resolve({ done: true, value: undefined });
    return new Promise((resolve, reject) => waiters.push({ resolve, reject }));
  }

  return {
    push,
    close,
    fail,
    [Symbol.asyncIterator]() {
      return { next };
    },
  };
}

let localGeminiRoundRobin = 0;

function nextGeminiStartIndex(keyCount: number): number {
  const index = localGeminiRoundRobin % keyCount;
  localGeminiRoundRobin = (localGeminiRoundRobin + 1) % Math.max(1, keyCount);
  return index;
}

function buildProviderPools(): {
  pools: ProviderPool[];
  allFourPoolsConfigured: boolean;
} {
  const env = getServerEnv();
  const pools: ProviderPool[] = [];

  // Pool A: round-robin through up to 12 distinct Gemini keys. If one returns
  // 429, the next key starts immediately; there is no backoff or sleep.
  const geminiKeys = getGeminiKeys().slice(0, 12);
  if (geminiKeys.length) {
    const start = nextGeminiStartIndex(geminiKeys.length);
    const orderedKeys = geminiKeys.map((_, offset) => geminiKeys[(start + offset) % geminiKeys.length]);
    const candidates = orderedKeys.map((apiKey, index): ProviderCandidate => ({
      provider: "gemini",
      modelId: MODI_MODELS.gemini,
      keyOrdinal: ((start + index) % geminiKeys.length) + 1,
      model: createGoogleGenerativeAI({ apiKey })(MODI_MODELS.gemini),
    }));
    pools.push({
      id: "gemini-pool",
      provider: "gemini",
      candidates,
      controller: new AbortController(),
    });
  }

  // Pool B: Groq primary followed immediately by the Qwen fallback on failure.
  if (env.GROQ_API_KEY) {
    const groq = createGroq({ apiKey: env.GROQ_API_KEY });
    pools.push({
      id: "groq-pool",
      provider: "groq",
      candidates: [
        { provider: "groq", modelId: MODI_MODELS.groqPrimary, model: groq(MODI_MODELS.groqPrimary) },
        { provider: "groq", modelId: MODI_MODELS.groqSecondary, model: groq(MODI_MODELS.groqSecondary) },
      ],
      controller: new AbortController(),
    });
  }

  // Pool C: Cerebras OpenAI-compatible Chat Completions endpoint.
  if (env.CEREBRAS_API_KEY) {
    const cerebras = createOpenAI({
      apiKey: env.CEREBRAS_API_KEY,
      baseURL: "https://api.cerebras.ai/v1",
      name: "cerebras",
    });
    pools.push({
      id: "cerebras-pool",
      provider: "cerebras",
      candidates: [{
        provider: "cerebras",
        modelId: MODI_MODELS.cerebras,
        model: cerebras.chat(MODI_MODELS.cerebras),
      }],
      controller: new AbortController(),
    });
  }

  // Pool D1: Cloudflare Workers AI OpenAI-compatible endpoint.
  if (env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_API_TOKEN) {
    const cloudflare = createOpenAI({
      apiKey: env.CLOUDFLARE_API_TOKEN,
      baseURL: "https://api.cloudflare.com/client/v4/accounts/" + env.CLOUDFLARE_ACCOUNT_ID + "/ai/v1",
      name: "cloudflare",
    });
    pools.push({
      id: "cloudflare-pool",
      provider: "cloudflare",
      candidates: [{
        provider: "cloudflare",
        modelId: env.CLOUDFLARE_AI_MODEL,
        model: cloudflare.chat(env.CLOUDFLARE_AI_MODEL),
      }],
      controller: new AbortController(),
    });
  }

  // Pool D2: OpenRouter races with Cloudflare rather than waiting behind it.
  if (env.OPENROUTER_API_KEY) {
    const openRouter = createOpenAI({
      apiKey: env.OPENROUTER_API_KEY,
      baseURL: "https://openrouter.ai/api/v1",
      name: "openrouter",
      headers: {
        "HTTP-Referer": env.NEXT_PUBLIC_SITE_URL ?? "https://modupath-public-site.vercel.app",
        "X-Title": "Modi — Your Pathway to Excellence",
      },
    });
    pools.push({
      id: "openrouter-pool",
      provider: "openrouter",
      candidates: [{
        provider: "openrouter",
        modelId: MODI_MODELS.openRouter,
        model: openRouter.chat(MODI_MODELS.openRouter),
      }],
      controller: new AbortController(),
    });
  }

  const allFourPoolsConfigured = Boolean(
    geminiKeys.length
    && env.GROQ_API_KEY
    && env.CEREBRAS_API_KEY
    && env.CLOUDFLARE_ACCOUNT_ID
    && env.CLOUDFLARE_API_TOKEN
    && env.OPENROUTER_API_KEY,
  );

  return { pools, allFourPoolsConfigured };
}

/**
 * Race all configured providers immediately.
 *
 * The first provider to yield text wins. Only that provider's stream reaches the
 * caller; every losing provider is cancelled. Within Gemini and Groq, a failed
 * candidate advances immediately to the next configured key/model.
 *
 * quotaExhausted is intentionally strict: it is true only when all four provider
 * pools are configured and every attempted candidate returns HTTP 429. The chat
 * route may put the request into its waiting queue only in that case.
 */
export async function* streamModiResponse(input: StreamModiInput): AsyncGenerator<string, void, void> {
  if (input.abortSignal?.aborted) throw abortError();

  const { pools, allFourPoolsConfigured } = await buildProviderPools();
  if (!pools.length) {
    throw new AllProvidersExhaustedError([], false);
  }

  const output = createAsyncQueue<string>();
  const failures: Array<{ provider: string; modelId: string; statusCode?: number }> = [];
  let winnerPoolId: string | null = null;
  let winnerProvider: ProviderCandidate | null = null;
  let remainingPools = pools.length;

  const abortLosers = (winnerId: string) => {
    for (const pool of pools) {
      if (pool.id !== winnerId && !pool.controller.signal.aborted) {
        pool.controller.abort();
      }
    }
  };

  const finishPool = () => {
    remainingPools -= 1;
    if (remainingPools !== 0 || winnerPoolId !== null) return;

    const quotaExhausted = allFourPoolsConfigured
      && failures.length > 0
      && failures.every((entry) => entry.statusCode === 429);
    output.fail(new AllProvidersExhaustedError(failures, quotaExhausted));
  };

  const runPool = async (pool: ProviderPool): Promise<void> => {
    for (let index = 0; index < pool.candidates.length; index += 1) {
      const candidate = pool.candidates[index];

      if (input.abortSignal?.aborted) return;
      if (pool.controller.signal.aborted || winnerPoolId !== null) return;

      notify(input, {
        type: "provider_attempt",
        provider: candidate.provider,
        modelId: candidate.modelId,
      });

      const linked = linkedAbortSignal(input.abortSignal, pool.controller.signal);
      let emittedByThisPool = false;
      let streamError: unknown;

      try {
        const result = streamText({
          model: candidate.model,
          instructions: input.instructions,
          messages: input.messages,
          abortSignal: linked.signal,
          maxRetries: 0,
          maxOutputTokens: input.maxOutputTokens ?? 1_200,
          temperature: 0.25,
          onError: (event: { error: unknown }) => {
            streamError = event.error;
          },
        });

        for await (const token of result.textStream) {
          if (input.abortSignal?.aborted || pool.controller.signal.aborted) break;
          if (!token) continue;

          if (winnerPoolId === null) {
            winnerPoolId = pool.id;
            winnerProvider = candidate;
            emittedByThisPool = true;
            notify(input, {
              type: "provider_success",
              provider: candidate.provider,
              modelId: candidate.modelId,
            });
            abortLosers(pool.id);
          } else if (winnerPoolId !== pool.id) {
            return;
          }

          if (winnerPoolId === pool.id) {
            emittedByThisPool = true;
            output.push(token);
          }
        }

        if (input.abortSignal?.aborted) throw abortError();
        if (winnerPoolId !== null && winnerPoolId !== pool.id) return;
        if (streamError) throw streamError;

        if (emittedByThisPool && winnerPoolId === pool.id) {
          output.close();
          return;
        }

        if (winnerPoolId !== null) return;
        throw new Error(candidate.provider + " returned an empty stream.");
      } catch (error) {
        if (input.abortSignal?.aborted) {
          output.fail(abortError());
          return;
        }

        if (pool.controller.signal.aborted && winnerPoolId !== pool.id) {
          return;
        }

        if (emittedByThisPool && winnerPoolId === pool.id) {
          output.fail(new ProviderStreamInterruptedError(candidate.provider, error));
          abortLosers(pool.id);
          return;
        }

        const statusCode = readStatusCode(error);
        failures.push({
          provider: candidate.provider,
          modelId: candidate.modelId,
          ...(statusCode === undefined ? {} : { statusCode }),
        });

        const canTryNext = index < pool.candidates.length - 1 && isRetryableBeforeOutput(error);
        if (!canTryNext) break;

        const next = pool.candidates[index + 1];
        notify(input, {
          type: "provider_fallback",
          from: candidate.provider,
          to: next.provider,
          reason: statusCode === 429
            ? "HTTP 429 received; skipping this key/model immediately."
            : "The provider failed before output; trying its configured fallback immediately.",
        });
      } finally {
        linked.dispose();
      }
    }

    if (winnerPoolId === null) finishPool();
  };

  const onExternalAbort = () => {
    for (const pool of pools) pool.controller.abort();
    output.fail(abortError());
  };
  input.abortSignal?.addEventListener("abort", onExternalAbort, { once: true });

  const tasks = pools.map((pool) => runPool(pool));
  for (const task of tasks) {
    void task.catch((error) => {
      if (input.abortSignal?.aborted) return;
      output.fail(error);
    });
  }

  try {
    for await (const token of output) {
      yield token;
    }
  } finally {
    input.abortSignal?.removeEventListener("abort", onExternalAbort);
    if (winnerPoolId !== null) abortLosers(winnerPoolId);
    else for (const pool of pools) pool.controller.abort();
  }

  if (input.abortSignal?.aborted) throw abortError();
  if (!winnerProvider) {
    throw new AllProvidersExhaustedError(
      failures,
      allFourPoolsConfigured && failures.length > 0 && failures.every((entry) => entry.statusCode === 429),
    );
  }
}
