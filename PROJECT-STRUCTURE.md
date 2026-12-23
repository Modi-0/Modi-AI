# Modi project structure

```text
modi-ai/
├── .github/workflows/ci.yml       # TypeScript, lint and production build
├── app/
│   ├── api/chat/route.ts           # Authenticated SSE chat
│   ├── api/study/route.ts          # Profile, subject, thread and history APIs
│   ├── dashboard/page.tsx         # Student workspace route
│   ├── login/page.tsx             # Appwrite email/password auth
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx                   # Scottish-first landing page
├── components/modi-dashboard.tsx  # Subject/thread sidebar, onboarding and chat
├── lib/
│   ├── academic-system-prompt.ts
│   ├── ai-router.ts
│   ├── appwrite-client.ts
│   ├── appwrite-server.ts
│   ├── client-api.ts
│   ├── distributed-queue.ts       # Upstash Redis queue + isolate fallback
│   ├── env.ts
│   ├── owner-permissions.ts
│   ├── rate-limit.ts
│   └── server-auth.ts
├── scripts/
│   ├── setup-appwrite.mjs
│   └── load-test.mjs              # 100 × 3 simultaneous request test
├── .env.example
├── DEPLOYMENT.md
├── ARCHITECTURE.md
├── README.md
├── VERIFICATION.md
├── next.config.ts
└── package.json
```
