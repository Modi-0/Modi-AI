# Modi — Your Pathway to Excellence

A Scottish-first AI study companion for National 4, National 5, Higher, Advanced Higher, Scottish college and university learners.

## Stack

- Next.js App Router, React and TypeScript
- Tailwind CSS v4
- Appwrite Cloud in Frankfurt (`fra`) for Auth and TablesDB
- Vercel AI SDK with Gemini, Groq and OpenRouter adapters
- Upstash Redis REST for distributed student leases, FIFO queue admission and provider request-budget counters
- GitHub Actions for TypeScript, lint and production-build checks

## Features in this repository

- Landing page and email/password sign-up/sign-in
- Appwrite JWT-authenticated server routes
- First-time Scottish study-stage onboarding
- Owner-scoped subjects, threads and messages
- SQA command-word tutoring system prompt
- Streaming chat over Server-Sent Events with queue position, thinking, provider and token events
- Maximum one active stream per authenticated student, with a Stop control
- Gemini key rotation, Groq fallback when configured, and OpenRouter overflow
- Per-provider free-tier request guards and visible graceful-capacity errors
- Appwrite schema setup script
- 180 RPM (3 req/s) classroom throughput test with one active stream per student
- GitHub Actions CI

## Local setup

1. Use Node.js 22 or later.
2. Copy `.env.example` to `.env.local` and set the Appwrite server API key and one or more AI provider keys.
3. For globally coordinated queue/lease state across Vercel instances, configure Upstash REST URL and token. Without Redis, the fallback is process-local and is not a production distributed queue.
4. Install dependencies with `npm install`.
5. Run `npm run appwrite:setup` only if you need to create/repair the schema and the API key has schema write scopes.
6. Run `npm run dev`.

## Important capacity note

The application can accept and queue a burst, but cannot guarantee 180 successful AI responses per minute on free tiers. Google/Groq/Cloudflare/OpenRouter quotas, TPM/TPD limits, temporary provider availability, Appwrite write quotas, Vercel execution limits and Upstash free-tier command budgets are independent constraints. The queue reduces burst pressure and makes exhaustion explicit; it does not create provider capacity.

## Deployment

See [DEPLOYMENT.md](./DEPLOYMENT.md) for Vercel environment variables, Upstash setup, model keys, Cloudflare DNS/SSL/WAF configuration and staging load testing.
