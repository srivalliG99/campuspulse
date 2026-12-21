#!/usr/bin/env node
/**
 * Backend Technology Stack Detector
 * Automatically detects backend framework, language, database, auth model, and API style
 * across Java Spring Boot, Node.js (Express/NestJS/Fastify), Python (Django/Flask/FastAPI),
 * PHP Laravel, ASP.NET, Go, Ruby on Rails, and Supabase BaaS architectures.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../..');
const outFile = path.join(__dirname, 'detected-stack.json');

function walkFiles(dir, ignoreDirs = new Set(['node_modules', '.git', '.venv', '.appium', 'dist', 'build', '.gradle', 'Vulnerability Test Results'])) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ignoreDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, ignoreDirs));
    } else {
      results.push(full);
    }
  }
  return results;
}

const files = walkFiles(repoRoot);
const relFiles = files.map((f) => path.relative(repoRoot, f).replace(/\\/g, '/'));

const detections = [];
const packageJsons = relFiles.filter((f) => f.endsWith('package.json'));

let hasSupabase = false;
let hasExpress = false;
let hasNest = false;
let hasReact = false;
let hasCapacitor = false;

for (const pj of packageJsons) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(repoRoot, pj), 'utf8'));
    const allDeps = { ...(data.dependencies || {}), ...(data.devDependencies || {}) };
    if (allDeps['@supabase/supabase-js']) hasSupabase = true;
    if (allDeps['express']) hasExpress = true;
    if (allDeps['@nestjs/core']) hasNest = true;
    if (allDeps['react']) hasReact = true;
    if (allDeps['@capacitor/core']) hasCapacitor = true;
  } catch {
    // ignore malformed package.json
  }
}

if (hasSupabase) {
  detections.push({
    type: 'Backend-as-a-Service (BaaS)',
    framework: 'Supabase (PostgREST + GoTrue + Realtime + Storage)',
    language: 'PostgreSQL / SQL + TypeScript/JavaScript Client SDK',
    architecture: 'Serverless BaaS REST, RPC, Storage & WebSocket Channels',
    auth: 'Supabase GoTrue JWT (Bearer Access + Refresh Tokens)',
    authorization: 'PostgreSQL Row-Level Security (RLS) + Client Role Routing',
    database: 'PostgreSQL (Managed via Supabase)',
    orm: 'PostgREST Query Builder (@supabase/supabase-js v2.49.1)',
  });
}
if (hasExpress) detections.push({ type: 'REST API', framework: 'Node.js / Express', language: 'JavaScript/TypeScript' });
if (hasNest) detections.push({ type: 'REST API', framework: 'NestJS', language: 'TypeScript' });
if (relFiles.some((f) => f.endsWith('pom.xml') || f.endsWith('build.gradle') && !f.startsWith('android-app/android'))) {
  detections.push({ type: 'JVM Backend', framework: 'Java / Spring Boot (Gradle/Maven)', language: 'Java/Kotlin' });
}
if (relFiles.some((f) => f.endsWith('manage.py'))) detections.push({ type: 'Web/API', framework: 'Django', language: 'Python' });
if (relFiles.some((f) => f.endsWith('requirements.txt') && !f.includes('tests/'))) {
  const reqFiles = relFiles.filter((f) => f.endsWith('requirements.txt') && !f.includes('tests/'));
  for (const rf of reqFiles) {
    const txt = fs.readFileSync(path.join(repoRoot, rf), 'utf8').toLowerCase();
    if (txt.includes('fastapi')) detections.push({ type: 'REST API', framework: 'FastAPI', language: 'Python' });
    if (txt.includes('flask')) detections.push({ type: 'REST API', framework: 'Flask', language: 'Python' });
  }
}
if (relFiles.some((f) => f.endsWith('go.mod'))) detections.push({ type: 'REST API', framework: 'Go net/http / Gin / Fiber', language: 'Go' });
if (relFiles.some((f) => f.endsWith('composer.json'))) detections.push({ type: 'Web/API', framework: 'PHP / Laravel', language: 'PHP' });
if (relFiles.some((f) => f.endsWith('.csproj'))) detections.push({ type: 'Web/API', framework: 'ASP.NET Core', language: 'C#' });
if (relFiles.some((f) => f.endsWith('Gemfile'))) detections.push({ type: 'Web/API', framework: 'Ruby on Rails', language: 'Ruby' });

const stackSummary = {
  scannedAt: new Date().toISOString(),
  repoRoot,
  totalFilesScanned: relFiles.length,
  primaryBackend: detections[0] || {
    type: 'Unknown',
    framework: 'No standard backend detected',
    language: 'N/A',
  },
  allDetectedBackends: detections,
  frontends: [
    ...(hasReact ? ['React 18 + Vite (web-portal)'] : []),
    ...(hasCapacitor ? ['Capacitor 9 Android Hybrid WebView (android-app)'] : []),
  ],
  packageManifests: packageJsons,
};

fs.writeFileSync(outFile, JSON.stringify(stackSummary, null, 2), 'utf8');
console.log(`Detected Primary Backend: ${stackSummary.primaryBackend.framework}`);
console.log(`Saved stack summary to ${outFile}`);
