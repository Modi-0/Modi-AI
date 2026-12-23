# Modi — architecture and production boundaries

## Request lifecycle

1. Verify the student's Appwrite JWT on the server.
2. Validate the chat payload and verify ownership of the thread, subject and profile.
3. Reserve one active request lease for that Appwrite user ID. A second active request receives HTTP 429; the UI also exposes Stop for the currently active stream.
4. Read only the last seven saved messages and combine them with the new prompt, keeping the model context to eight messages plus the system instructions. Persist the accepted user question once before waiting for inference.
5. When Upstash REST is configured, use Redis sorted-set/Lua operations for a shared FIFO queue, global active-worker slots and per-student leases across Vercel isolates. Queue positions and lease renewals stay in Redis; the chat route does not write queue heartbeats to Appwrite.
6. If Redis is not configured, use an isolate-local memory fallback. That fallback is for local development and is explicitly not a distributed queue.
7. Emit SSE status events (`queued`, `thinking`, provider information), then stream text.
8. Persist Modi's completed or intentionally retained partial response once, then release Redis/student leases in `finally`. If providers are exhausted, retain the student's prompt and emit a visible capacity event.

## Provider order

1. Gemini `gemini-3.5-flash-lite`, round-robin over `GEMINI_API_KEYS`. Distinct Google projects may have distinct project quotas; multiple keys in the same project do not multiply the quota.
2. Groq, when `GROQ_API_KEY` is non-empty: `openai/gpt-oss-120b`, then `qwen/qwen3.8-27b`.
3. Optional Cloudflare Workers AI OpenAI-compatible endpoint, enabled only when both Cloudflare account ID and API token are configured.
4. OpenRouter `openrouter/free`, only after the preceding candidates.

The router fails over before the first text chunk. Once text has started, it does not splice an answer from another model into the partial response.

## Appwrite TablesDB

| Table | Purpose | Row security |
|---|---|---|
| `profiles` | Study stage, institution and goals | Enabled; owner read/update/delete |
| `subjects` | Student workspaces | Enabled; owner read/update/delete |
| `threads` | Conversations within subjects | Enabled; owner read/update/delete |
| `messages` | Student and Modi messages | Enabled; owner read/update/delete |
| `queue_state` | Reserved schema for queue diagnostics / future administration; not written by chat traffic | Enabled; owner-specific row permissions |

All tables have no table-wide permissions. The server API key bypasses row permissions, so every student row written by the server includes explicit row-level permissions. A completed chat turn normally causes two Appwrite row writes: one user prompt and one assistant response. No per-token, queue-position or lease-heartbeat writes are made to Appwrite.

## Why this is not a mathematical 300-answer guarantee

A queue can accept and order a burst; it cannot manufacture model tokens or provider quota. Gemini project limits, Groq RPM/TPM/RPD/TPD limits, Cloudflare Workers AI daily Neuron allowance, OpenRouter caps, Appwrite write budgets, Redis command budgets, Vercel execution time and proxy timeouts are independent constraints. Some queued questions may therefore end with a visible temporary-capacity response after their prompt has been saved. The load test reports actual completions and failures for the tested run.

## Data and privacy

The Appwrite project is hosted in Frankfurt. Data location alone does not certify GDPR compliance. The deploying organisation must provide appropriate notices, define lawful processing and retention, configure processors, assess risks for children, and complete any institutional review before onboarding pupils.
