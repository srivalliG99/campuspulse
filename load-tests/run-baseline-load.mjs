#!/usr/bin/env node
/**
 * CampusPulse Baseline / Load Testing Runner
 *
 * Simulates normal expected concurrent traffic:
 *   - 100 Virtual Users (VUs) running concurrently
 *   - Continuous execution for 60 seconds (1 minute)
 *   - Connection pooling via HTTP keep-alive
 *   - Measures RPS, Min / Avg / p50 / p90 / p95 / p99 / Max latency, throughput, and status codes
 *
 * Outputs:
 *   - load-tests/reports/baseline-load-report.md
 *   - load-tests/reports/baseline-load-report.xlsx
 *   - load-tests/reports/baseline-load-results.json
 */

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const WEB_PORTAL_DIR = path.join(REPO_ROOT, 'web-portal');
const REPORTS_DIR = path.join(__dirname, 'reports');

const VUS = Number(process.env.VUS || 100);
const DURATION_SECONDS = Number(process.env.DURATION_SECONDS || 60);
const THINK_TIME_MS = Number(process.env.THINK_TIME_MS ?? 400);
const TARGET_URL = (process.env.TARGET_URL || 'http://127.0.0.1:4175').replace(/\/+$/, '');

// ---------------------------------------------------------------------------
// Server Helpers
// ---------------------------------------------------------------------------
function checkHttpReady(url) {
  const lib = url.startsWith('https://') ? https : http;
  return new Promise((resolve) => {
    const req = lib.get(url, (res) => {
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(1500, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function ensureTargetServer() {
  if (await checkHttpReady(TARGET_URL)) {
    return { startedByUs: false, proc: null };
  }
  const parsed = new URL(TARGET_URL);
  const port = parsed.port || '4175';
  const host = parsed.hostname || '127.0.0.1';
  const viteBin = path.join(WEB_PORTAL_DIR, 'node_modules', 'vite', 'bin', 'vite.js');
  const distDir = path.join(WEB_PORTAL_DIR, 'dist');
  const viteMode = fs.existsSync(distDir) ? 'preview' : 'dev';

  if (!fs.existsSync(viteBin)) {
    throw new Error(`Vite binary not found at ${viteBin}`);
  }

  const proc = spawn(
    process.execPath,
    [viteBin, viteMode, '--host', host, '--port', port, '--strictPort'],
    {
      cwd: WEB_PORTAL_DIR,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    }
  );

  let errBuf = '';
  proc.stderr.on('data', (d) => {
    errBuf += d.toString();
  });

  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(`Target Vite server exited early (${proc.exitCode}): ${errBuf}`);
    }
    if (await checkHttpReady(TARGET_URL)) {
      return { startedByUs: true, proc };
    }
    await new Promise((r) => setTimeout(r, 200));
  }

  proc.kill();
  throw new Error(`Timed out waiting for target server at ${TARGET_URL}`);
}

function discoverRoutes() {
  const routes = [
    { name: 'SPA Root Entry (/)', path: '/' },
    { name: 'App Icon (/favicon.svg)', path: '/favicon.svg' },
    { name: 'Recovery Deep Link (/?type=recovery)', path: '/?type=recovery' },
    { name: 'Complaint Deep Link (/?complaint=baseline)', path: '/?complaint=baseline' },
  ];

  const distHtml = path.join(WEB_PORTAL_DIR, 'dist', 'index.html');
  if (fs.existsSync(distHtml)) {
    const html = fs.readFileSync(distHtml, 'utf8');
    const jsMatch = html.match(/src="(\/assets\/[^"]+\.js)"/);
    const cssMatch = html.match(/href="(\/assets\/[^"]+\.css)"/);
    if (jsMatch) routes.push({ name: `Main JS Bundle (${jsMatch[1]})`, path: jsMatch[1] });
    if (cssMatch) routes.push({ name: `Main CSS Bundle (${cssMatch[1]})`, path: cssMatch[1] });
  }
  return routes;
}

// ---------------------------------------------------------------------------
// Percentile & Stats Helpers
// ---------------------------------------------------------------------------
function percentile(sortedArr, p) {
  if (sortedArr.length === 0) return 0;
  const idx = Math.min(sortedArr.length - 1, Math.floor((p / 100) * sortedArr.length));
  return Number(sortedArr[idx].toFixed(2));
}

function computeLatencyStats(samples) {
  if (samples.length === 0) {
    return { count: 0, min: 0, avg: 0, p50: 0, p90: 0, p95: 0, p99: 0, max: 0 };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    count: sorted.length,
    min: Number(sorted[0].toFixed(2)),
    avg: Number((sum / sorted.length).toFixed(2)),
    p50: percentile(sorted, 50),
    p90: percentile(sorted, 90),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: Number(sorted[sorted.length - 1].toFixed(2)),
  };
}

// ---------------------------------------------------------------------------
// Single HTTP Request with Timing
// ---------------------------------------------------------------------------
function sendTimedRequest(fullUrl, agent) {
  const isHttps = fullUrl.startsWith('https://');
  const lib = isHttps ? https : http;
  const startNs = process.hrtime.bigint();

  return new Promise((resolve) => {
    const req = lib.get(fullUrl, { agent }, (res) => {
      let bytes = 0;
      res.on('data', (chunk) => {
        bytes += chunk.length;
      });
      res.on('end', () => {
        const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1e6;
        resolve({
          ok: res.statusCode >= 200 && res.statusCode < 400,
          statusCode: res.statusCode || 0,
          durationMs: elapsedMs,
          bytes,
        });
      });
    });
    req.on('error', (err) => {
      const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      resolve({
        ok: false,
        statusCode: 0,
        error: err.code || err.message,
        durationMs: elapsedMs,
        bytes: 0,
      });
    });
    req.setTimeout(10000, () => {
      req.destroy(new Error('TIMEOUT'));
    });
  });
}

// ---------------------------------------------------------------------------
// Virtual User Runner
// ---------------------------------------------------------------------------
async function runBaselineLoadTest(routes) {
  const isHttps = TARGET_URL.startsWith('https://');
  const AgentCtor = isHttps ? https.Agent : http.Agent;
  const agent = new AgentCtor({ keepAlive: true, maxSockets: VUS + 20, maxFreeSockets: VUS });

  const testStartMs = Date.now();
  const endTimeMs = testStartMs + DURATION_SECONDS * 1000;

  const allDurations = [];
  const statusCounts = {};
  const perRoute = {};
  const intervalBuckets = new Map(); // 10s bucket index -> { durations, ok, fail, bytes }

  for (const r of routes) {
    perRoute[r.path] = { name: r.name, durations: [], ok: 0, fail: 0, bytes: 0 };
  }

  let totalRequests = 0;
  let totalSuccess = 0;
  let totalFailed = 0;
  let totalBytes = 0;

  const progressInterval = setInterval(() => {
    const elapsedSec = Math.round((Date.now() - testStartMs) / 1000);
    const rps = elapsedSec > 0 ? (totalRequests / elapsedSec).toFixed(1) : '0.0';
    console.log(
      `  [${String(elapsedSec).padStart(2, '0')}s/${DURATION_SECONDS}s] Requests: ${totalRequests} | Current Avg RPS: ${rps} req/sec | Errors: ${totalFailed}`
    );
  }, 10000);

  async function virtualUser(vuId) {
    let iter = vuId;
    while (Date.now() < endTimeMs) {
      const route = routes[iter % routes.length];
      iter += 1;
      const res = await sendTimedRequest(`${TARGET_URL}${route.path}`, agent);

      const bucketIdx = Math.min(
        Math.floor((Date.now() - testStartMs) / 10000),
        Math.max(0, Math.ceil(DURATION_SECONDS / 10) - 1)
      );
      if (!intervalBuckets.has(bucketIdx)) {
        intervalBuckets.set(bucketIdx, { durations: [], ok: 0, fail: 0, bytes: 0 });
      }
      const bucket = intervalBuckets.get(bucketIdx);

      totalRequests += 1;
      totalBytes += res.bytes;
      allDurations.push(res.durationMs);
      bucket.durations.push(res.durationMs);
      bucket.bytes += res.bytes;

      const codeKey = String(res.statusCode || res.error || 'ERR');
      statusCounts[codeKey] = (statusCounts[codeKey] || 0) + 1;

      const rp = perRoute[route.path];
      rp.durations.push(res.durationMs);
      rp.bytes += res.bytes;

      if (res.ok) {
        totalSuccess += 1;
        bucket.ok += 1;
        rp.ok += 1;
      } else {
        totalFailed += 1;
        bucket.fail += 1;
        rp.fail += 1;
      }

      if (THINK_TIME_MS > 0 && Date.now() < endTimeMs) {
        await new Promise((r) => setTimeout(r, THINK_TIME_MS));
      }
    }
  }

  try {
    await Promise.all(Array.from({ length: VUS }, (_, i) => virtualUser(i)));
  } finally {
    clearInterval(progressInterval);
    agent.destroy();
  }

  const actualDurationSec = Number(((Date.now() - testStartMs) / 1000).toFixed(2));
  const rps = Number((totalRequests / actualDurationSec).toFixed(2));
  const throughputMBps = Number((totalBytes / (1024 * 1024) / actualDurationSec).toFixed(2));
  const overallLatency = computeLatencyStats(allDurations);

  const routeMetrics = Object.entries(perRoute).map(([routePath, data]) => {
    const stats = computeLatencyStats(data.durations);
    return {
      name: data.name,
      path: routePath,
      requests: data.durations.length,
      rps: Number((data.durations.length / actualDurationSec).toFixed(2)),
      success: data.ok,
      failed: data.fail,
      mbTransferred: Number((data.bytes / (1024 * 1024)).toFixed(2)),
      ...stats,
    };
  });

  const timelineMetrics = [...intervalBuckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([idx, b]) => {
      const stats = computeLatencyStats(b.durations);
      return {
        window: `${idx * 10}s - ${(idx + 1) * 10}s`,
        requests: b.durations.length,
        rps: Number((b.durations.length / 10).toFixed(2)),
        success: b.ok,
        failed: b.fail,
        avgMs: stats.avg,
        minMs: stats.min,
        p95Ms: stats.p95,
        maxMs: stats.max,
      };
    });

  return {
    executedAt: new Date().toISOString(),
    targetUrl: TARGET_URL,
    vus: VUS,
    configuredDurationSec: DURATION_SECONDS,
    actualDurationSec,
    thinkTimeMs: THINK_TIME_MS,
    totalRequests,
    totalSuccess,
    totalFailed,
    successRatePct: totalRequests > 0 ? Number(((totalSuccess / totalRequests) * 100).toFixed(2)) : 0,
    rps,
    totalMB: Number((totalBytes / (1024 * 1024)).toFixed(2)),
    throughputMBps,
    latency: overallLatency,
    statusCounts,
    routeMetrics,
    timelineMetrics,
  };
}

// ---------------------------------------------------------------------------
// Report Writers (Markdown + Excel)
// ---------------------------------------------------------------------------
async function generateReports(summary) {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });

  // Markdown report
  const md = `# Baseline / Load Test Report

**Target URL:** \`${summary.targetUrl}\`  
**Executed:** ${summary.executedAt}  
**Virtual Users (Concurrency):** ${summary.vus} concurrent virtual users  
**Duration:** ${summary.actualDurationSec}s (target: ${summary.configuredDurationSec}s)  
**Think Time per VU:** ${summary.thinkTimeMs}ms

---

## Key Results

- **Total Requests Sent:** ${summary.totalRequests.toLocaleString()}
- **Requests per Second (RPS):** **${summary.rps} req/sec**
- **Successful Requests (HTTP 2xx/3xx):** ${summary.totalSuccess.toLocaleString()} (${summary.successRatePct}%)
- **Failed Requests:** ${summary.totalFailed}
- **Total Data Transferred:** ${summary.totalMB} MB (${summary.throughputMBps} MB/sec)

### Response Time Breakdown

| Metric | Latency (ms) |
| --- | ---: |
| **Min (Fastest)** | ${summary.latency.min} ms |
| **Average** | **${summary.latency.avg} ms** |
| **Median (p50)** | ${summary.latency.p50} ms |
| **p90** | ${summary.latency.p90} ms |
| **p95** | ${summary.latency.p95} ms |
| **p99** | ${summary.latency.p99} ms |
| **Max (Slowest)** | ${summary.latency.max} ms |

## Per-Endpoint Load Breakdown

| Endpoint | Requests | RPS | Avg (ms) | Min (ms) | p95 (ms) | Max (ms) | Success | Failed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${summary.routeMetrics
  .map(
    (r) =>
      `| \`${r.path}\` | ${r.requests} | ${r.rps} | ${r.avg} | ${r.min} | ${r.p95} | ${r.max} | ${r.success} | ${r.failed} |`
  )
  .join('\n')}

## 10-Second Interval Timeline

| Window | Requests | RPS | Avg (ms) | Min (ms) | p95 (ms) | Max (ms) | Failed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${summary.timelineMetrics
  .map(
    (t) =>
      `| ${t.window} | ${t.requests} | ${t.rps} | ${t.avgMs} | ${t.minMs} | ${t.p95Ms} | ${t.maxMs} | ${t.failed} |`
  )
  .join('\n')}
`;

  fs.writeFileSync(path.join(REPORTS_DIR, 'baseline-load-report.md'), md, 'utf8');
  fs.writeFileSync(
    path.join(REPORTS_DIR, 'baseline-load-results.json'),
    JSON.stringify(summary, null, 2),
    'utf8'
  );

  // Excel report
  const wb = new ExcelJS.Workbook();
  wb.creator = 'CampusPulse Load Testing Suite';
  wb.created = new Date();

  const sSum = wb.addWorksheet('Load Test Summary', { views: [{ showGridLines: true }] });
  sSum.columns = [{ width: 34 }, { width: 26 }];
  sSum.mergeCells('A1:B1');
  const tCell = sSum.getCell('A1');
  tCell.value = 'CampusPulse — Baseline / Load Test Summary (100 VUs / 60s)';
  tCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  tCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
  tCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sSum.getRow(1).height = 30;

  const kpis = [
    ['Target URL', summary.targetUrl],
    ['Concurrent Virtual Users (VUs)', summary.vus],
    ['Test Duration (seconds)', summary.actualDurationSec],
    ['Total Requests Sent', summary.totalRequests],
    ['Requests per Second (RPS)', `${summary.rps} req/sec`],
    ['Success Rate (%)', `${summary.successRatePct}%`],
    ['Failed Requests', summary.totalFailed],
    ['Response Time — Min (Fastest)', `${summary.latency.min} ms`],
    ['Response Time — Average', `${summary.latency.avg} ms`],
    ['Response Time — Median (p50)', `${summary.latency.p50} ms`],
    ['Response Time — p95', `${summary.latency.p95} ms`],
    ['Response Time — p99', `${summary.latency.p99} ms`],
    ['Response Time — Max (Slowest)', `${summary.latency.max} ms`],
    ['Throughput (MB/sec)', `${summary.throughputMBps} MB/sec`],
  ];
  kpis.forEach(([k, v], i) => {
    const r = sSum.getRow(3 + i);
    r.values = [k, v];
    r.getCell(1).font = { name: 'Calibri', size: 11, bold: true };
    r.getCell(2).font = { name: 'Calibri', size: 11, bold: true };
    r.height = 20;
    [1, 2].forEach((c) => {
      r.getCell(c).border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
    });
  });

  const sRoutes = wb.addWorksheet('Endpoint Metrics', { views: [{ state: 'frozen', ySplit: 1 }] });
  sRoutes.columns = [
    { header: 'Endpoint Name', key: 'name', width: 38 },
    { header: 'Path', key: 'path', width: 32 },
    { header: 'Requests', key: 'requests', width: 12 },
    { header: 'RPS', key: 'rps', width: 12 },
    { header: 'Avg (ms)', key: 'avg', width: 12 },
    { header: 'Min (ms)', key: 'min', width: 12 },
    { header: 'p95 (ms)', key: 'p95', width: 12 },
    { header: 'Max (ms)', key: 'max', width: 12 },
    { header: 'Success', key: 'success', width: 12 },
    { header: 'Failed', key: 'failed', width: 12 },
  ];
  sRoutes.getRow(1).eachCell((c) => {
    c.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
  });
  summary.routeMetrics.forEach((rm) => sRoutes.addRow(rm));

  const sTime = wb.addWorksheet('10s Interval Timeline', { views: [{ state: 'frozen', ySplit: 1 }] });
  sTime.columns = [
    { header: 'Time Window', key: 'window', width: 16 },
    { header: 'Requests', key: 'requests', width: 12 },
    { header: 'RPS', key: 'rps', width: 12 },
    { header: 'Avg (ms)', key: 'avgMs', width: 12 },
    { header: 'Min (ms)', key: 'minMs', width: 12 },
    { header: 'p95 (ms)', key: 'p95Ms', width: 12 },
    { header: 'Max (ms)', key: 'maxMs', width: 12 },
    { header: 'Success', key: 'success', width: 12 },
    { header: 'Failed', key: 'failed', width: 12 },
  ];
  sTime.getRow(1).eachCell((c) => {
    c.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
  });
  summary.timelineMetrics.forEach((tm) => sTime.addRow(tm));

  await wb.xlsx.writeFile(path.join(REPORTS_DIR, 'baseline-load-report.xlsx'));
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log(`Starting Baseline Load Test: ${VUS} Virtual Users for ${DURATION_SECONDS}s -> ${TARGET_URL}`);
  let server = { startedByUs: false, proc: null };

  try {
    server = await ensureTargetServer();
    console.log(
      server.startedByUs
        ? `Started local Vite preview server at ${TARGET_URL}`
        : `Connected to running server at ${TARGET_URL}`
    );

    const routes = discoverRoutes();
    console.log(`Testing ${routes.length} routes concurrently across ${VUS} virtual users...`);

    const summary = await runBaselineLoadTest(routes);
    await generateReports(summary);

    console.log('\n=== BASELINE LOAD TEST SUMMARY ===');
    console.log(`Virtual Users   : ${summary.vus}`);
    console.log(`Duration        : ${summary.actualDurationSec}s`);
    console.log(`Total Requests  : ${summary.totalRequests} (${summary.totalSuccess} OK, ${summary.totalFailed} Failed)`);
    console.log(`Throughput      : ${summary.rps} req/sec (${summary.throughputMBps} MB/sec)`);
    console.log(
      `Response Time   : Avg=${summary.latency.avg}ms | Min=${summary.latency.min}ms | p95=${summary.latency.p95}ms | Max=${summary.latency.max}ms`
    );
    console.log(`Excel Report    : ${path.join(REPORTS_DIR, 'baseline-load-report.xlsx')}`);
    console.log(`Markdown Report : ${path.join(REPORTS_DIR, 'baseline-load-report.md')}`);
  } finally {
    if (server.startedByUs && server.proc) {
      server.proc.kill();
    }
  }
}

main().catch((err) => {
  console.error('Load test failed:', err);
  process.exit(1);
});
