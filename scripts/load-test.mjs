#!/usr/bin/env node
/**
 * Modi classroom throughput test.
 * Defaults to 180 requests over 60 seconds (3 requests/second / 180 RPM).
 * At most one request per test student may be in flight at any time.
 *
 * Required environment:
 *   MODI_BASE_URL=https://<staging-host>
 *   MODI_LOAD_TEST_USERS_FILE=./load-test-users.json
 *
 * Each users-file entry: { "userId": "...", "jwt": "...", "threadId": "..." }
 * Provide 100+ distinct test users. 180 identities allow all requests to be
 * scheduled at 3/sec without reusing a student even when responses are slow.
 * This script exercises the real authenticated streaming endpoint and AI providers.
 */
import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';
import { performance } from 'node:perf_hooks';

const apiBase = (process.env.MODI_BASE_URL ?? '').replace(/\/$/, '');
const usersFile = process.env.MODI_LOAD_TEST_USERS_FILE ?? '';
const requestCount = Number(process.env.MODI_LOAD_TEST_REQUESTS ?? 180);
const durationSeconds = Number(process.env.MODI_LOAD_TEST_DURATION_SECONDS ?? 60);
const timeoutMs = Number(process.env.MODI_LOAD_TEST_TIMEOUT_MS ?? 180_000);
const runGuardProbe = process.env.MODI_LOAD_TEST_GUARD_PROBE !== 'false';

function configError(message) {
  console.error(`Configuration error: ${message}`);
  process.exit(2);
}

if (!apiBase || !/^https:\/\//i.test(apiBase)) configError('Set MODI_BASE_URL to the HTTPS staging origin.');
if (!usersFile) configError('Set MODI_LOAD_TEST_USERS_FILE to a local JSON file of test students.');
if (!Number.isInteger(requestCount) || requestCount < 1 || requestCount > 5_000) configError('MODI_LOAD_TEST_REQUESTS must be an integer from 1 to 5000.');
if (!Number.isInteger(durationSeconds) || durationSeconds < 1 || durationSeconds > 3_600) configError('MODI_LOAD_TEST_DURATION_SECONDS must be an integer from 1 to 3600.');
if (!Number.isInteger(timeoutMs) || timeoutMs < 5_000 || timeoutMs > 600_000) configError('MODI_LOAD_TEST_TIMEOUT_MS must be an integer from 5000 to 600000.');

let users;
try {
  users = JSON.parse(await readFile(usersFile, 'utf8'));
} catch (error) {
  configError(`Could not read ${usersFile}: ${error instanceof Error ? error.message : String(error)}`);
}
if (!Array.isArray(users) || users.length < 100) configError('Provide at least 100 distinct test students.');
const uniqueIds = new Set();
users.forEach((user, index) => {
  if (!user || typeof user.userId !== 'string' || !user.userId.trim()
      || typeof user.jwt !== 'string' || !user.jwt.trim()
      || typeof user.threadId !== 'string' || !user.threadId.trim()) {
    configError(`Student ${index + 1} must contain non-empty userId, jwt and threadId fields.`);
  }
  if (uniqueIds.has(user.userId)) configError(`Duplicate userId at row ${index + 1}; test identities must be unique.`);
  uniqueIds.add(user.userId);
});

const stats = {
  started: 0, completed: 0, capacity: 0, rateLimited: 0, other4xx: 0,
  serverErrors: 0, networkErrors: 0, timedOut: 0, incompleteStreams: 0,
  malformedEvents: 0, queued: 0, thinking: 0, tokenEvents: 0,
  notDispatched: 0, providers: new Map(), statusCodes: new Map(),
  durations: [], failures: []
};
const inFlight = new Set();
let userCursor = 0;

function parseFrames(buffer) {
  const frames = buffer.split(/\r?\n\r?\n/);
  const remainder = frames.pop() ?? '';
  const events = [];
  for (const frame of frames) {
    const event = frame.split(/\r?\n/).find((line) => line.startsWith('event:'))?.slice(6).trim() ?? 'message';
    const dataText = frame.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim()).join('\n');
    if (!dataText) continue;
    try { events.push({ event, data: JSON.parse(dataText) }); }
    catch { stats.malformedEvents += 1; }
  }
  return { events, remainder };
}

async function consumeSse(response, signal) {
  const output = { terminal: null, tokens: 0, queued: false, thinking: false };
  if (!response.body) throw new Error('HTTP 200 response had no stream body.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const processEvents = (events) => {
    for (const item of events) {
      if (item.event === 'status' && item.data?.state === 'queued') output.queued = true;
      if (item.event === 'status' && item.data?.state === 'thinking') output.thinking = true;
      if (item.event === 'token' && typeof item.data?.text === 'string') output.tokens += 1;
      if (item.event === 'provider' && typeof item.data?.provider === 'string') {
        stats.providers.set(item.data.provider, (stats.providers.get(item.data.provider) ?? 0) + 1);
      }
      if (['complete', 'capacity', 'error', 'stopped'].includes(item.event)) output.terminal = item.event;
    }
  };
  try {
    while (true) {
      if (signal.aborted) throw new DOMException('Timed out.', 'AbortError');
      const { value, done } = await reader.read();
      if (value) buffer += decoder.decode(value, { stream: !done });
      if (done) buffer += decoder.decode();
      const parsed = parseFrames(buffer);
      buffer = parsed.remainder;
      processEvents(parsed.events);
      if (done) break;
    }
  } finally {
    try { reader.releaseLock(); } catch { /* stream already closed */ }
  }
  if (buffer.trim()) processEvents(parseFrames(`${buffer}\n\n`).events);
  return output;
}

async function requestOne(user, sequence) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const started = performance.now();
  stats.started += 1;
  try {
    const response = await fetch(`${apiBase}/api/chat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${user.jwt}`,
        'Content-Type': 'application/json',
        Accept: 'text/event-stream'
      },
      body: JSON.stringify({
        threadId: user.threadId,
        content: `Automated Modi classroom throughput test ${sequence}: explain one concise Scottish study concept clearly.`
      }),
      signal: controller.signal,
      cache: 'no-store'
    });
    stats.statusCodes.set(response.status, (stats.statusCodes.get(response.status) ?? 0) + 1);
    if (response.status === 429) {
      stats.rateLimited += 1;
      await response.body?.cancel().catch(() => undefined);
      return;
    }
    if (response.status >= 500) {
      stats.serverErrors += 1;
      stats.failures.push({ sequence, status: response.status, error: 'HTTP server error' });
      await response.body?.cancel().catch(() => undefined);
      return;
    }
    if (response.status >= 400) {
      stats.other4xx += 1;
      stats.failures.push({ sequence, status: response.status, error: (await response.text().catch(() => '')).slice(0, 160) });
      return;
    }
    const stream = await consumeSse(response, controller.signal);
    if (stream.queued) stats.queued += 1;
    if (stream.thinking) stats.thinking += 1;
    stats.tokenEvents += stream.tokens;
    if (response.status === 200 && stream.terminal === 'complete' && stream.tokens > 0) stats.completed += 1;
    else if (stream.terminal === 'capacity') stats.capacity += 1;
    else {
      stats.incompleteStreams += 1;
      stats.failures.push({ sequence, status: response.status, error: `Incomplete stream (terminal=${stream.terminal ?? 'none'}, tokens=${stream.tokens})` });
    }
  } catch (error) {
    if (controller.signal.aborted) stats.timedOut += 1;
    else stats.networkErrors += 1;
    stats.failures.push({ sequence, error: error instanceof Error ? error.message : String(error) });
  } finally {
    clearTimeout(timeout);
    stats.durations.push(performance.now() - started);
  }
}

function percentile(values, p) {
  if (!values.length) return 0;
  const ordered = [...values].sort((a, b) => a - b);
  return ordered[Math.min(ordered.length - 1, Math.ceil(p * ordered.length) - 1)];
}

async function guardProbe() {
  const user = users[0];
  const firstController = new AbortController();
  const first = await fetch(`${apiBase}/api/chat`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${user.jwt}`, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify({ threadId: user.threadId, content: 'One-active-stream guard probe: first request.' }),
    signal: firstController.signal,
    cache: 'no-store'
  }).catch(() => null);
  if (!first?.ok) {
    firstController.abort();
    await first?.body?.cancel().catch(() => undefined);
    return `INCONCLUSIVE (first request status ${first?.status ?? 'network error'})`;
  }
  const second = await fetch(`${apiBase}/api/chat`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${user.jwt}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ threadId: user.threadId, content: 'One-active-stream guard probe: duplicate request.' }),
    cache: 'no-store'
  }).catch(() => null);
  firstController.abort();
  await first.body?.cancel().catch(() => undefined);
  return second?.status === 429
    ? 'PASS — one active stream accepted; second stream rejected with HTTP 429'
    : `FAIL — expected HTTP 429 for second stream, received ${second?.status ?? 'network error'}`;
}

async function main() {
  const targetRate = requestCount / durationSeconds;
  console.log('\nMODI — CLASSROOM THROUGHPUT TEST');
  console.log('--------------------------------');
  console.log(`Origin: ${apiBase}`);
  console.log(`Distinct test students available: ${users.length}`);
  console.log(`Scheduled requests: ${requestCount}`);
  console.log(`Target arrival rate: ${targetRate.toFixed(2)} req/s (${(targetRate * 60).toFixed(1)} RPM)`);
  console.log(`Schedule window: ${durationSeconds}s`);
  console.log('Student policy: at most one request in flight per student.');
  if (users.length < requestCount) {
    console.log(`NOTE: with ${users.length} identities, a slow stream may keep some students busy and prevent later scheduled dispatches. Add ${requestCount - users.length} more identities for one unique user per request.`);
  }
  console.log('Use disposable staging identities and check provider/Appwrite quotas before running.\n');

  const startAt = performance.now();
  const tasks = [];
  for (let sequence = 1; sequence <= requestCount; sequence += 1) {
    const dueAt = startAt + ((sequence - 1) * durationSeconds * 1_000 / requestCount);
    const waitMs = dueAt - performance.now();
    if (waitMs > 0) await delay(waitMs);

    let selected = -1;
    for (let offset = 0; offset < users.length; offset += 1) {
      const candidate = (userCursor + offset) % users.length;
      if (!inFlight.has(candidate)) {
        selected = candidate;
        userCursor = (candidate + 1) % users.length;
        break;
      }
    }
    if (selected === -1) {
      stats.notDispatched += 1;
      stats.failures.push({ sequence, error: 'No idle test identity was available; the script did not overlap requests for one student.' });
      continue;
    }
    inFlight.add(selected);
    tasks.push(requestOne(users[selected], sequence).finally(() => inFlight.delete(selected)));
  }
  await Promise.all(tasks);
  const guard = runGuardProbe ? await guardProbe() : null;
  const elapsed = (performance.now() - startAt) / 1_000;
  const average = stats.durations.length ? stats.durations.reduce((sum, value) => sum + value, 0) / stats.durations.length : 0;
  const unexpected = stats.serverErrors + stats.networkErrors + stats.timedOut + stats.incompleteStreams + stats.malformedEvents + stats.other4xx + stats.notDispatched;
  const allSuccess = stats.completed === requestCount && stats.started === requestCount && stats.capacity === 0 && stats.rateLimited === 0 && unexpected === 0 && (!guard || guard.startsWith('PASS'));
  const gracefulDegrade = stats.started === requestCount && unexpected === 0 && (stats.capacity > 0 || stats.rateLimited > 0);

  console.log('\nRESULTS');
  console.log('--------------------------------');
  console.log(`Started: ${stats.started}/${requestCount}`);
  console.log(`Completed with streamed text: ${stats.completed}`);
  console.log(`Queue position observed: ${stats.queued}`);
  console.log(`Thinking state observed: ${stats.thinking}`);
  console.log(`Graceful free-capacity events: ${stats.capacity}`);
  console.log(`HTTP 429 responses: ${stats.rateLimited}`);
  console.log(`Other HTTP 4xx: ${stats.other4xx}`);
  console.log(`HTTP 5xx: ${stats.serverErrors}`);
  console.log(`Network errors: ${stats.networkErrors}`);
  console.log(`Timeouts: ${stats.timedOut}`);
  console.log(`Incomplete streams: ${stats.incompleteStreams}`);
  console.log(`Malformed SSE frames: ${stats.malformedEvents}`);
  console.log(`Not dispatched (student still active): ${stats.notDispatched}`);
  console.log(`Provider events: ${[...stats.providers.entries()].map(([key, value]) => `${key}=${value}`).join(', ') || 'none observed'}`);
  console.log(`HTTP status counts: ${[...stats.statusCodes.entries()].map(([key, value]) => `${key}=${value}`).join(', ') || 'none'}`);
  console.log(`Elapsed: ${elapsed.toFixed(2)}s`);
  console.log(`Average request duration: ${(average / 1_000).toFixed(2)}s`);
  console.log(`P50 duration: ${(percentile(stats.durations, 0.5) / 1_000).toFixed(2)}s`);
  console.log(`P95 duration: ${(percentile(stats.durations, 0.95) / 1_000).toFixed(2)}s`);
  if (guard) console.log(`Per-student guard probe: ${guard}`);

  if (allSuccess) console.log('\nPASS — all requests completed as streamed answers without capacity, rate-limit, server, network or stream errors.');
  else if (gracefulDegrade) console.log('\nDEGRADED SAFELY — provider limits were surfaced without server/network crashes; the full answer target was not met.');
  else console.log('\nFAIL — a request crashed, timed out, was incomplete, could not be dispatched or returned an unexpected result.');

  if (stats.failures.length) {
    console.log('\nFirst failure samples:');
    for (const failure of stats.failures.slice(0, 10)) console.log(JSON.stringify(failure));
  }
  console.log('\nA PASS is evidence for this tested deployment and interval only; it is not a guarantee of future availability or free-provider capacity.');
  process.exitCode = allSuccess ? 0 : 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 2;
});
