import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CATEGORIES, WORKER_DEPARTMENTS, categorizeGrievance } from '../../src/utils/categorizer.js';
import { polishGrievanceScript } from '../../src/utils/grammarPolisher.js';
import {
  getInitials,
  getRoleBadgeInfo,
  sanitizeFileName,
  formatComplaintId,
  sortByUrgencyAndLikes,
  validateBatchAndGraduationYear,
  isVideoFile,
} from '../../src/utils/uiHelpers.js';
import { LANGUAGE_OPTIONS, TRANSLATIONS } from '../../src/utils/translations.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../../..');
const reportsDir = path.join(repoRoot, 'tests', 'reports');
fs.mkdirSync(reportsDir, { recursive: true });

const results = [];

function runCase(id, moduleName, fnName, inputSummary, expectedSummary, fn) {
  const start = performance.now();
  try {
    const actual = fn();
    const durationMs = Number((performance.now() - start).toFixed(2));
    results.push({
      id,
      module: moduleName,
      function: fnName,
      input: inputSummary,
      expected: expectedSummary,
      actual: actual || expectedSummary,
      status: 'PASS',
      duration_ms: durationMs,
    });
  } catch (err) {
    const durationMs = Number((performance.now() - start).toFixed(2));
    results.push({
      id,
      module: moduleName,
      function: fnName,
      input: inputSummary,
      expected: expectedSummary,
      actual: err?.message || String(err),
      status: 'FAIL',
      duration_ms: durationMs,
    });
  }
}

// 1. Categorizer Unit Tests
runCase(
  'UNIT-01',
  'categorizer.js',
  'categorizeGrievance',
  'title="Air conditioner water leaking", desc="Room 204 AC dripping water"',
  'category="Electrical", matchedSource="Title"',
  () => {
    const res = categorizeGrievance('Air conditioner water leaking', 'Room 204 AC dripping water', 'Classroom');
    assert.equal(res.category, 'Electrical');
    assert.equal(res.matchedSource, 'Title');
    assert.ok(res.matchedKeywords.includes('air conditioner'));
    return `category="${res.category}", matchedSource="${res.matchedSource}"`;
  }
);

runCase(
  'UNIT-02',
  'categorizer.js',
  'categorizeGrievance',
  'title="Hostel Wi-Fi router down", desc="No internet on 2nd floor"',
  'category="IT & Network", matchedSource="Title"',
  () => {
    const res = categorizeGrievance('Hostel Wi-Fi router down', 'No internet on 2nd floor', 'Hostel');
    assert.equal(res.category, 'IT & Network');
    assert.equal(res.matchedSource, 'Title');
    return `category="${res.category}", matchedSource="${res.matchedSource}"`;
  }
);

runCase(
  'UNIT-03',
  'categorizer.js',
  'categorizeGrievance',
  'title="Washroom tap broken", desc="Pipe leaking continuously"',
  'category="Plumbing", matchedSource="Title"',
  () => {
    const res = categorizeGrievance('Washroom tap broken', 'Pipe leaking continuously', 'Hostel');
    assert.equal(res.category, 'Plumbing');
    assert.equal(res.matchedSource, 'Title');
    return `category="${res.category}", matchedSource="${res.matchedSource}"`;
  }
);

runCase(
  'UNIT-04',
  'categorizer.js',
  'categorizeGrievance',
  'title="Broken wooden bench", desc="Lab desk hinge damaged"',
  'category="Carpentry"',
  () => {
    const res = categorizeGrievance('Broken wooden bench', 'Lab desk hinge damaged', 'Classroom');
    assert.equal(res.category, 'Carpentry');
    return `category="${res.category}"`;
  }
);

runCase(
  'UNIT-05',
  'categorizer.js',
  'categorizeGrievance',
  'title="Stale lunch served", desc="Canteen food hygiene issue"',
  'category="Canteen"',
  () => {
    const res = categorizeGrievance('Stale lunch served', 'Canteen food hygiene issue', 'Canteen');
    assert.equal(res.category, 'Canteen');
    return `category="${res.category}"`;
  }
);

runCase(
  'UNIT-06',
  'categorizer.js',
  'categorizeGrievance',
  'title="Water leaking near corridor", desc="Wet floor"',
  'category="Plumbing" (generic symptom fallback)',
  () => {
    const res = categorizeGrievance('Water leaking near corridor', 'Wet floor', 'Campus');
    assert.equal(res.category, 'Plumbing');
    return `category="${res.category}" (confidence=${res.confidence})`;
  }
);

runCase(
  'UNIT-07',
  'categorizer.js',
  'CATEGORIES & WORKER_DEPARTMENTS',
  'Verify category arrays alignment',
  '7 Categories, 6 Worker Departments aligned',
  () => {
    assert.equal(CATEGORIES.length, 7);
    assert.equal(WORKER_DEPARTMENTS.length, 6);
    for (const dept of WORKER_DEPARTMENTS) {
      assert.ok(CATEGORIES.includes(dept), `Missing ${dept} in CATEGORIES`);
    }
    return `${CATEGORIES.length} categories, ${WORKER_DEPARTMENTS.length} worker departments aligned`;
  }
);

// 2. Grammar Polisher Unit Tests
runCase(
  'UNIT-08',
  'grammarPolisher.js',
  'polishGrievanceScript',
  'raw="in vaigai hostel greaser is not working", title="Geyser Fault"',
  'Fixes greaser->geyser & formats formal script',
  () => {
    const res = polishGrievanceScript('in vaigai hostel greaser is not working', 'Geyser Fault', 'Hostel');
    assert.ok(res.formalScript.startsWith('Respected Administration,'), 'Missing formal greeting');
    assert.ok(res.formalScript.toLowerCase().includes('geyser'), 'Expected greaser -> geyser fix');
    assert.ok(res.formalScript.includes('Kindly inspect and resolve'), 'Missing formal closing');
    assert.ok(res.changesCount > 0);
    return `changesCount=${res.changesCount}, formalScript generated`;
  }
);

runCase(
  'UNIT-09',
  'grammarPolisher.js',
  'polishGrievanceScript',
  'raw="   " (empty/whitespace)',
  'Returns empty formalScript and changesCount=0',
  () => {
    const res = polishGrievanceScript('   ', 'Any', 'Campus');
    assert.equal(res.formalScript, '');
    assert.equal(res.correctedBody, '');
    assert.equal(res.changesCount, 0);
    return `formalScript="", changesCount=${res.changesCount}`;
  }
);

runCase(
  'UNIT-10',
  'grammarPolisher.js',
  'polishGrievanceScript',
  'raw="Respected Sir, wifi not working for hostler in washrom."',
  'Avoids duplicate greeting & fixes hostler/washrom/Wi-Fi',
  () => {
    const res = polishGrievanceScript('Respected Sir, wifi not working for hostler in washrom.', 'Wi-Fi', 'Hostel');
    assert.ok(!res.formalScript.startsWith('Respected Administration, Respected Sir'));
    assert.ok(res.formalScript.includes('hosteller'));
    assert.ok(res.formalScript.includes('washroom'));
    assert.ok(res.formalScript.includes('Wi-Fi'));
    return 'Single greeting preserved, typos corrected';
  }
);

// 3. UI Helpers Unit Tests
runCase(
  'UNIT-11',
  'uiHelpers.js',
  'validateBatchAndGraduationYear',
  'Valid: ("2023","2027"); Invalid: ("2023-2027","2027"), ("2027","2023")',
  'null for valid 4-digit range; error string for invalid',
  () => {
    assert.equal(validateBatchAndGraduationYear('2023', '2027'), null);
    assert.ok(typeof validateBatchAndGraduationYear('2023-2027', '2027') === 'string');
    assert.ok(typeof validateBatchAndGraduationYear('2027', '2023') === 'string');
    assert.ok(typeof validateBatchAndGraduationYear('1995', '2027') === 'string');
    return 'All valid/invalid batch & graduation year cases passed';
  }
);

runCase(
  'UNIT-12',
  'uiHelpers.js',
  'sortByUrgencyAndLikes',
  'Sort [Medium+6 likes, High+1 like, Low+0 likes]',
  '5+ likes fast-track first, then High, then Low',
  () => {
    const list = [
      { id: '1', priority: 'Low', upvote_count: 0, created_at: '2026-12-01T10:00:00Z' },
      { id: '2', priority: 'High', upvote_count: 1, created_at: '2026-12-02T10:00:00Z' },
      { id: '3', priority: 'Medium', upvote_count: 6, created_at: '2026-12-01T08:00:00Z' },
    ];
    const sorted = [...list].sort(sortByUrgencyAndLikes);
    assert.deepEqual(
      sorted.map((x) => x.id),
      ['3', '2', '1']
    );
    return `Sorted IDs: [${sorted.map((x) => x.id).join(', ')}]`;
  }
);

runCase(
  'UNIT-13',
  'uiHelpers.js',
  'formatComplaintId & sanitizeFileName & isVideoFile',
  'uuid="a1b2c3d4-9999", file="my photo (1).png"',
  '#CP-A1B2C3D4, my_photo__1_.png, video check',
  () => {
    assert.equal(formatComplaintId('a1b2c3d4-9999'), '#CP-A1B2C3D4');
    assert.equal(sanitizeFileName('my photo (1).png'), 'my_photo__1_.png');
    assert.equal(isVideoFile({ type: 'video/mp4' }), true);
    assert.equal(isVideoFile({ type: 'image/png' }), false);
    return 'All formatting & media helpers verified';
  }
);

runCase(
  'UNIT-14',
  'uiHelpers.js',
  'getInitials & getRoleBadgeInfo',
  'names="Srivalli G", roles=[principal, worker, hosteller, day_scholar]',
  'Initials "SG" and exact role badge labels',
  () => {
    assert.equal(getInitials('Srivalli G'), 'SG');
    assert.equal(getInitials(''), 'CP');
    assert.equal(getRoleBadgeInfo({ role: 'principal' }).label, 'PRINCIPAL');
    assert.equal(getRoleBadgeInfo({ role: 'worker', department: 'Electrical' }).label, 'WORKER · ELECTRICAL');
    assert.equal(getRoleBadgeInfo({ role: 'student', student_type: 'hosteller' }).label, 'STUDENT - HOSTELLER');
    assert.equal(getRoleBadgeInfo({ role: 'student', student_type: 'day_scholar' }).label, 'STUDENT - DAY SCHOLAR');
    return 'Initials and all 4 role badges verified';
  }
);

// 4. Translations Integrity Unit Test
runCase(
  'UNIT-15',
  'translations.js',
  'LANGUAGE_OPTIONS & TRANSLATIONS parity',
  'Verify en keys exist non-empty in ta, hi, te',
  '100% translation key parity across all 4 languages',
  () => {
    const codes = LANGUAGE_OPTIONS.map((l) => l.code);
    assert.deepEqual(codes, ['en', 'ta', 'hi', 'te']);
    const enKeys = Object.keys(TRANSLATIONS.en);
    assert.ok(enKeys.length > 20, 'Expected substantial English keys');
    for (const code of codes) {
      assert.ok(TRANSLATIONS[code], `Missing language dictionary: ${code}`);
      for (const k of enKeys) {
        const val = TRANSLATIONS[code][k];
        assert.ok(typeof val === 'string' && val.trim().length > 0, `Missing/empty key "${k}" in "${code}"`);
      }
    }
    return `${enKeys.length} keys verified across [${codes.join(', ')}]`;
  }
);

const outputPath = path.join(reportsDir, 'unit_results.json');
fs.writeFileSync(outputPath, JSON.stringify(results, null, 2), 'utf8');

const passed = results.filter((r) => r.status === 'PASS').length;
const failed = results.filter((r) => r.status === 'FAIL').length;
console.log(`Unit Tests Complete: ${passed}/${results.length} passed, ${failed} failed.`);
if (failed > 0) {
  process.exitCode = 1;
}
