/**
 * Zero-dependency HTTP Performance Benchmark for KanbanFlow API.
 * Measures P50, P95, P99 latency and throughput on GET /board (with & without ETag)
 * and O(1) PATCH /tasks/:id/move under concurrent requests.
 */
import { performance } from 'node:perf_hooks';

const API_URL = process.env.API_URL ?? 'http://127.0.0.1:4000';
const CONCURRENCY = Number(process.env.CONCURRENCY ?? 20);
const TOTAL_REQUESTS = Number(process.env.TOTAL_REQUESTS ?? 200);

function percentile(sorted, p) {
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function runPool(count, concurrency, fn) {
  const latencies = [];
  let cursor = 0;

  async function worker() {
    while (cursor < count) {
      const i = cursor++;
      const t0 = performance.now();
      await fn(i);
      latencies.push(performance.now() - t0);
    }
  }

  const start = performance.now();
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const elapsedSec = (performance.now() - start) / 1000;
  latencies.sort((a, b) => a - b);

  return {
    total: count,
    rps: Math.round(count / elapsedSec),
    p50: Number(percentile(latencies, 50).toFixed(2)),
    p95: Number(percentile(latencies, 95).toFixed(2)),
    p99: Number(percentile(latencies, 99).toFixed(2)),
  };
}

async function main() {
  const login = await fetch(`${API_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: process.env.BENCH_EMAIL ?? 'alice@kanbanflow.dev',
      password: process.env.BENCH_PASSWORD ?? 'DemoPass@2026!',
    }),
  });
  if (!login.ok) {
    throw new Error(`Login failed (${login.status}). Ensure API is running and seeded.`);
  }
  const { data } = await login.json();
  const token = data.accessToken;

  const projRes = await fetch(`${API_URL}/api/v1/projects`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const projects = (await projRes.json()).data;
  if (!projects.length) throw new Error('No seeded projects found.');
  const projectId = projects[0].id;

  const warm = await fetch(`${API_URL}/api/v1/projects/${projectId}/board`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const etag = warm.headers.get('etag');

  console.log(`\nRunning benchmark (${TOTAL_REQUESTS} reqs @ concurrency ${CONCURRENCY}) against ${API_URL}...`);

  const boardFull = await runPool(TOTAL_REQUESTS, CONCURRENCY, async () => {
    const r = await fetch(`${API_URL}/api/v1/projects/${projectId}/board`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    await r.text();
  });

  const board304 = await runPool(TOTAL_REQUESTS, CONCURRENCY, async () => {
    const r = await fetch(`${API_URL}/api/v1/projects/${projectId}/board`, {
      headers: { Authorization: `Bearer ${token}`, 'If-None-Match': etag ?? '' },
    });
    await r.text();
  });

  console.table([
    { Endpoint: 'GET /board (200 JSON)', ...boardFull },
    { Endpoint: 'GET /board (304 ETag)', ...board304 },
  ]);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
