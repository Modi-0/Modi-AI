# Modi — deployment and configuration

This guide assumes the Appwrite project `Modi` in Frankfurt (`fra`) and the database `modi_db` already exist.

## 1. Create and configure the Appwrite API key

1. Open the [Appwrite Console](https://cloud.appwrite.io/console).
2. Select project **Modi** (`6b2c44a7001711eaf245`) in region **Frankfurt**.
3. Open **Overview → Integrations / API Keys** (the exact navigation label may vary with the Console version) and create a server API key named `modi-vercel-server`.
4. Grant only the database/table/row scopes required by the app: database read; table read; row read and write. If re-running `npm run appwrite:setup`, grant database/table/column/index create or write scopes temporarily for setup, then rotate the key to the narrower runtime scopes.
5. Copy the key directly into Vercel's encrypted environment variable. Do not commit it, put it in a browser variable, or paste it into chat.
6. Under **Auth → Settings → Platforms**, add a Web platform for `localhost`, the `*.vercel.app` deployment hostname and the final custom domain. Add each exact hostname used by the app.
7. Confirm that the project has these tables and row security enabled: `profiles`, `subjects`, `threads`, `messages`, `queue_state`. Chat requests write the accepted user message once and Modi's completed/partial assistant response once. Queue positions and lease heartbeats are not written to Appwrite.

The project endpoint and ID are public project configuration, not secrets:

```text
NEXT_PUBLIC_APPWRITE_ENDPOINT=https://fra.cloud.appwrite.io/v1
NEXT_PUBLIC_APPWRITE_PROJECT_ID=6b2c44a7001711eaf245
APPWRITE_DATABASE_ID=modi_db
```

## 2. Create Upstash Redis (recommended for multi-instance Vercel)

1. Create one Redis database in [Upstash](https://console.upstash.com/) and select a region close to Frankfurt / Western Europe.
2. Keep it on the Free plan unless you deliberately approve a paid plan.
3. Copy the **REST URL** and **REST token** from the database's REST API panel.
4. Add these values to Vercel as server-only variables:

```text
UPSTASH_REDIS_REST_URL=https://<your-db>.upstash.io
UPSTASH_REDIS_REST_TOKEN=<secret>
```

5. Keep both values private. Never prefix them with `NEXT_PUBLIC_`.
6. With both variables present, student concurrency, FIFO queue, provider budget counters and leases use Redis. If either is empty, the code falls back to per-isolate memory. That fallback is for local development only and does **not** coordinate separate Vercel instances.

Upstash currently lists 500,000 commands/month, 250 MB data and 10 GB bandwidth for its Free Redis tier. Lua scripts count the script plus commands executed inside it, so monitor the Usage panel. At 180 chat requests/minute sustained, a queue that checks positions and renews leases can exceed the monthly free command allocation quickly. See [Upstash billing limits](https://upstash.com/docs/redis/overall/billing).

## 3. Add AI provider credentials

In Vercel, open **Project → Settings → Environment Variables**. Add each variable for **Production** and **Preview** only when you want it available in those environments. Redeploy after changing variables.

| Variable | Value / purpose |
|---|---|
| `GEMINI_API_KEYS` | Comma-separated Gemini API keys. Prefer separate Google projects; several keys from one project do not multiply that project's quota. |
| `GROQ_API_KEY` | Groq API key. Groq is automatically included whenever this value is non-empty. |
| `GROQ_FREE_RPM_LIMIT` | Default `10`, a conservative budget guard for `openai/gpt-oss-120b` and `qwen/qwen3.8-27b`. Check your Groq Console limits; they are account/model dependent. |
| `GROQ_FREE_RPD_LIMIT` | Default `100`; adjust only to the current values shown for your organisation and model. |
| `CLOUDFLARE_ACCOUNT_ID` | Your Cloudflare Account ID. |
| `CLOUDFLARE_API_TOKEN` | A secret API token authorised for Workers AI inference on that account. Keep server-only. |
| `CLOUDFLARE_AI_MODEL` | Defaults to `@cf/meta/llama-3.1-8b-instruct`. |
| `OPENROUTER_API_KEY` | Optional final overflow provider. The router's conservative free-account guard defaults to 20 RPM / 50 RPD. |
| `OPENROUTER_FREE_RPM_LIMIT` | Default `20`; do not raise above your account's current allowance. |
| `OPENROUTER_FREE_RPD_LIMIT` | Default `50`; do not raise above your account's current allowance. |

Provider order is Gemini key pool → Groq's `openai/gpt-oss-120b` → Groq's `qwen/qwen3.8-27b` → optional Cloudflare Workers AI → OpenRouter `openrouter/free`. Groq is not disabled by default: a non-empty `GROQ_API_KEY` enables it automatically.

Current documented ceilings vary by account and model. Groq's live rate-limit page lists 10 RPM / 100 RPD for both requested models on the Free-plan table; use the limits shown in your own console as authoritative. Cloudflare Workers AI currently includes 10,000 Neurons/day on its free allocation; calls after the free allocation is exhausted fail unless the account upgrades. OpenRouter's free-account policy is also bounded. These are overflow/fallback lanes, not 180 RPM guarantees.

References: [Groq rate limits](https://console.groq.com/docs/rate-limits), [Cloudflare Workers AI OpenAI-compatible API](https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/), [Cloudflare Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/).

## 4. All Vercel environment variables

Add these in **Vercel → Project → Settings → Environment Variables**. Add secret values via the dashboard, not source control.

```dotenv
NEXT_PUBLIC_APPWRITE_ENDPOINT=https://fra.cloud.appwrite.io/v1
NEXT_PUBLIC_APPWRITE_PROJECT_ID=6b2c44a7001711eaf245
APPWRITE_API_KEY=<SERVER-ONLY-APPWRITE-KEY>
APPWRITE_DATABASE_ID=modi_db
APPWRITE_PROFILES_TABLE_ID=profiles
APPWRITE_SUBJECTS_TABLE_ID=subjects
APPWRITE_THREADS_TABLE_ID=threads
APPWRITE_MESSAGES_TABLE_ID=messages
APPWRITE_QUEUE_TABLE_ID=queue_state

GEMINI_API_KEYS=<KEY_1>,<KEY_2>,<KEY_3>,<KEY_4>,<KEY_5>,<KEY_6>,<KEY_7>,<KEY_8>
GROQ_API_KEY=<OPTIONAL-GROQ-KEY>
GROQ_FREE_RPM_LIMIT=10
GROQ_FREE_RPD_LIMIT=100
CLOUDFLARE_ACCOUNT_ID=<OPTIONAL-CLOUDFLARE-ACCOUNT-ID>
CLOUDFLARE_API_TOKEN=<OPTIONAL-WORKERS-AI-TOKEN>
CLOUDFLARE_AI_MODEL=@cf/meta/llama-3.1-8b-instruct
OPENROUTER_API_KEY=<OPTIONAL-OPENROUTER-KEY>
OPENROUTER_FREE_RPM_LIMIT=20
OPENROUTER_FREE_RPD_LIMIT=50

UPSTASH_REDIS_REST_URL=<UPSTASH-REST-URL>
UPSTASH_REDIS_REST_TOKEN=<UPSTASH-REST-TOKEN>
MODI_QUEUE_GLOBAL_CONCURRENCY=12
MODI_QUEUE_MAX_WAIT_MS=55000
MODI_QUEUE_POLL_MS=2000
MODI_QUEUE_LEASE_MS=120000
MODI_QUEUE_MAX_TICKETS=500
MODI_STUDENT_ACTIVE_LIMIT=1
MODI_STUDENT_LEASE_MS=120000

TRUST_CLOUDFLARE_HEADERS=false
NEXT_PUBLIC_SITE_URL=https://<YOUR-VERCEL-HOST>
```

Leave optional provider variables empty when unused. Keep `MODI_STUDENT_ACTIVE_LIMIT=1`; the student UI and server both enforce one active stream per authenticated student. The 12 global generation slots are an initial tunable setting, not a measured throughput guarantee. Gemini key round-robin is coordinated across Vercel instances through Upstash when configured; without Redis it falls back to isolate-local selection. At roughly four seconds average generation latency, 12 slots could theoretically sustain about 3 starts/second; real throughput depends on model latency, quotas, tokens, queue wait and serverless limits.

## 5. Deploy to Vercel

1. In GitHub, open `Modi-0/Modi-AI` and set **Settings → General → Danger Zone → Change repository visibility → Private**. Confirm the change. The repository is public at the time of this guide.
2. In [Vercel](https://vercel.com/), select **Add New → Project** and import `Modi-0/Modi-AI`.
3. Use the detected Next.js framework and root directory `./`.
4. Set the Node.js version to **22.x** in Project Settings if the option is exposed.
5. Add the environment variables in section 4 before the first production deploy.
6. Deploy, then open the deployment URL and test sign-up, email sign-in, onboarding, creating a subject/thread, a streamed answer and the Stop control.
7. Check Vercel **Deployments → Build Logs** and **Functions → Logs** for runtime errors. Never use an empty in-memory queue as a production multi-instance setup; provide Upstash credentials first.

**Important plan restriction:** Vercel's Hobby plan terms limit Hobby use to personal or non-commercial use. A product deployed for institutional or commercial adoption may not qualify for Hobby, even if traffic remains low. Verify the intended use against the current terms before inviting schools or charging for services; a paid plan may be required. See [Vercel Terms, section 4](https://vercel.com/legal/terms).

## 6. Cloudflare DNS, SSL and WAF

Vercel recommends connecting visitors directly to its CDN when Cloudflare is used only for DNS. An additional reverse proxy adds a hop and can hide the original visitor IP from Vercel Firewall. Use the DNS-only route unless you specifically require Cloudflare proxy/WAF in front of the origin. See [Vercel reverse proxy guidance](https://vercel.com/docs/security/reverse-proxy).

### DNS-only (recommended if Cloudflare is just your DNS provider)

1. Add your domain to Cloudflare and update its nameservers at the registrar.
2. In Vercel **Project → Settings → Domains**, add the apex domain and `www` hostname.
3. In Vercel's domain details, note the exact recommended apex A record and `www` CNAME target. Vercel assigns project-specific targets; do not blindly copy an IP from a tutorial.
4. In Cloudflare **DNS → Records**, create the apex A record and `www` CNAME record using the exact Vercel values. Set both to **DNS only** (grey cloud).
5. Return to Vercel and verify both hostnames. Vercel automatically provisions the public SSL certificate after DNS verification.

### Cloudflare reverse proxy (only when you need Cloudflare's edge WAF)

1. Follow steps 1–3 above, but set the web host DNS records to **Proxied** (orange cloud) only after Vercel has verified the domain and issued its certificate.
2. In Cloudflare **SSL/TLS → Overview**, select **Full (strict)**. This requires a valid origin certificate whose SAN matches the origin hostname. Vercel documents managed certificates for configured custom domains; verify the certificate before enabling Strict.
3. Enable **Always Use HTTPS** and keep the Vercel custom domain configured for the same hostname.
4. Keep `TRUST_CLOUDFLARE_HEADERS=false` unless you also configure and verify a supported trusted-proxy/origin restriction. Do not treat a client-supplied `CF-Connecting-IP` as trusted merely because it exists. This application does not need to trust that header for its authenticated per-user stream guard.
5. Test both the custom domain and the direct Vercel deployment URL. Cloudflare proxying alone does not prevent users from reaching the `vercel.app` hostname. Use Vercel's documented proxy/trusted-IP controls if you need to restrict direct-origin access.

Cloudflare's **Full (strict)** mode validates the origin certificate; it is not equivalent to Flexible mode. Reference: [Cloudflare Full (strict)](https://developers.cloudflare.com/ssl/origin-configuration/ssl-modes/full-strict/).

### One Free-plan WAF Rate Limiting rule

Cloudflare Free includes one rate-limiting rule and uses a 10-second counting period. The counter is per configured characteristic and Cloudflare data-centre scope, not a single globally synchronised counter. Schools often send traffic through a shared NAT IP; choose a threshold that does not block an entire classroom.

1. In Cloudflare **Security → Security rules → Create rule → Rate limiting rules**, name the rule `Modi chat burst guard`.
2. Set the expression to:

```text
http.request.method eq "POST" and http.request.uri.path eq "/api/chat"
```

3. Use **IP** as the characteristic.
4. Start with **250 requests per 10 seconds** for a shared school-NAT-safe ceiling. If your real traffic profile is materially lower, reduce it only after checking classroom NAT patterns. The application-level authenticated guard is the primary per-student control.
5. Select **Block** (the supported Free-plan action) and deploy the rule.
6. Review **Security → Events** during tests and adjust the threshold if legitimate school traffic is blocked.

Cloudflare Free rate-limit rule availability and parameters: [Rate limiting rules](https://developers.cloudflare.com/waf/rate-limiting-rules/) and [plan availability](https://developers.cloudflare.com/waf/rate-limiting-rules/).

## 7. Test the 180 RPM target

The script requires at least 100 different Appwrite user JWTs and one owned study thread per user. Generate these disposable test accounts and threads in a staging project; the script does not create accounts or change data permissions.

Create `load-test-users.json` locally (never commit it):

```json
[
  { "token": "APPWRITE_JWT_FOR_STUDENT_001", "threadId": "THREAD_ID_001" },
  { "token": "APPWRITE_JWT_FOR_STUDENT_002", "threadId": "THREAD_ID_002" }
]
```

Include 100 or more distinct users for the full test. Run:

```bash
API_BASE_URL=https://<staging-host> \
LOAD_TEST_USERS_JSON="$(cat load-test-users.json)" \
LOAD_TEST_REQUESTS=180 \
LOAD_TEST_DURATION_SECONDS=60 \
LOAD_TEST_TIMEOUT_MS=180000 \
npm run load-test
```

For a small local check, use fewer requests and a longer duration. To run an additional one-active-stream-per-student 429 probe, set `LOAD_TEST_GUARD_PROBE=true`.

The report separates successful complete streams, graceful capacity messages, HTTP 429 responses, other HTTP errors, server errors, timeouts and incomplete streams. A graceful capacity event is **not** counted as a successful AI answer. A successful one-off run is evidence for that exact environment and time window only; it is not a future availability guarantee.

## 8. Free-tier feasibility: read before school rollout

The architecture can accept and queue incoming requests, but it cannot promise 180 completed AI answers every minute on free provider accounts.

- 180 requests/minute sustained for 30 days equals **7,776,000 chat requests/month**.
- With one Appwrite write for the user question and one for Modi's answer, that workload requires approximately **15,552,000 row writes/month**, before onboarding or subject/thread writes.
- Upstash Free currently includes **500,000 Redis commands/month**. Queue Lua scripts count the script and the Redis commands inside it, so the queue's actual command consumption is higher than one command/request.
- Groq's current Free-plan table lists 10 RPM and 100 RPD for each of the requested GPT-OSS 120B and Qwen 3.8 27B models. The account's live limits and tokens/minute also apply.
- Cloudflare Workers AI includes 10,000 Neurons/day on Free. It is a useful fallback but not unlimited bulk inference.
- OpenRouter free overflow is limited; this project keeps it last in the provider chain.

Accordingly, **3 req/s is a target arrival-rate for a test window, not a zero-cost guaranteed sustained generation SLA**. For a school pilot, test actual quota headers, prompt/output lengths, Appwrite writes, Upstash command usage and generation latency. For institutional adoption, plan for quota-backed provider capacity, durable queueing, observability and a suitable Vercel plan.
