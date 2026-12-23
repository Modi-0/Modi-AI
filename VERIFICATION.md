# Modi verification record

## Implemented in source

- [x] Next.js App Router + TypeScript project structure
- [x] Appwrite Frankfurt configuration and server/client SDK wrappers
- [x] Appwrite TablesDB setup script for `profiles`, `subjects`, `threads`, `messages` and `queue_state`
- [x] Appwrite owner-only row permission helper
- [x] Appwrite-JWT authenticated study and chat endpoints
- [x] Profile onboarding and default Scottish subject workspaces
- [x] SSE chat status and streamed text events
- [x] Per-student active-request limit capped at three
- [x] Upstash Redis distributed student leases and FIFO global queue when configured
- [x] Process-local fallback explicitly documented as non-distributed
- [x] Gemini round-robin, optional Groq, OpenRouter last-resort routing
- [x] Groq and OpenRouter conservative request budget counters
- [x] Load-test script for up to 100 distinct students × 3 simultaneous streams
- [x] GitHub Actions workflow for typecheck, lint and production build
- [x] Vercel, Appwrite, Upstash and Cloudflare setup runbook

## Live Appwrite checks performed

- [x] Appwrite project `Modi` (`6b2c44a7001711eaf245`) was visible and active in Frankfurt (`fra`).
- [x] Database `modi_db` was created and observed as `ready`.
- [x] All five TablesDB tables were observed: `profiles`, `subjects`, `threads`, `messages`, `queue_state`.
- [x] Owner lookup and message/thread indexes were observed as `available`.

## Not yet verified

- [ ] Dependency installation in the authoring sandbox: `npm install` exceeded the sandbox command timeout; no node_modules directory was produced.
- [ ] TypeScript check, ESLint and production build: not run successfully locally. GitHub Actions CI is included to run these after the push.
- [ ] Live AI provider streaming: provider keys were not available to this workspace.
- [ ] Redis multi-instance queue: requires the user's Upstash REST URL/token in Vercel and must be verified from deployed logs.
- [ ] 180-request / 60-second throughput test: script is included, but no staging JWTs/threads were supplied and no live test was run.
- [ ] Cloudflare proxy/WAF: not configured from this workspace.

## Engineering caveat

A passing load-test run only demonstrates success for the exact tested deployment, keys, models, quotas and time window. It is not a guarantee of future free provider capacity. Vercel serverless instances are coordinated through Upstash only when both Redis environment variables are configured. With no Redis, the local fallback is isolate-scoped.
