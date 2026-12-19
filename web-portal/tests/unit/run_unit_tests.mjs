import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CATEGORIES, WORKER_DEPARTMENTS, categorizeGrievance } from '../../src/utils/categorizer.js';
import { polishGrievanceScript } from '../../src/utils/grammarPolisher.js';
import {
  getInitials,
  getRoleBadgeInfo,
  getStatusStyle,
  sanitizeFileName,
  formatComplaintId,
  sortByUrgencyAndLikes,
  validateBatchAndGraduationYear,
  isVideoFile,
  formatDateTime,
  formatShortDate,
} from '../../src/utils/uiHelpers.js';
import { LANGUAGE_OPTIONS, TRANSLATIONS } from '../../src/utils/translations.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../../..');
const reportsDir = path.join(repoRoot, 'tests', 'reports');
fs.mkdirSync(reportsDir, { recursive: true });

const results = [];
let unitCounter = 1;

function nextId() {
  const id = `UNIT-${String(unitCounter).padStart(3, '0')}`;
  unitCounter += 1;
  return id;
}

function runCase(moduleName, fnName, inputSummary, expectedSummary, fn) {
  const id = nextId();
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

// =========================================================================
// 1. CATEGORIZER UNIT TESTS (120 CASES)
// =========================================================================
const keywordExpectations = [
  // Electrical (25)
  ['air conditioner', 'Electrical'], ['a/c', 'Electrical'], ['ac', 'Electrical'], ['geyser', 'Electrical'],
  ['heater', 'Electrical'], ['fan', 'Electrical'], ['tube light', 'Electrical'], ['tubelight', 'Electrical'],
  ['light', 'Electrical'], ['bulb', 'Electrical'], ['switch', 'Electrical'], ['socket', 'Electrical'],
  ['wiring', 'Electrical'], ['wire', 'Electrical'], ['power', 'Electrical'], ['current', 'Electrical'],
  ['voltage', 'Electrical'], ['short circuit', 'Electrical'], ['projector', 'Electrical'], ['inverter', 'Electrical'],
  ['ups', 'Electrical'], ['fridge', 'Electrical'], ['refrigerator', 'Electrical'], ['cooler', 'Electrical'],
  ['exhaust', 'Electrical'],
  // IT & Network (20)
  ['wi-fi', 'IT & Network'], ['wifi', 'IT & Network'], ['internet', 'IT & Network'], ['network', 'IT & Network'],
  ['router', 'IT & Network'], ['lan', 'IT & Network'], ['ethernet', 'IT & Network'], ['computer', 'IT & Network'],
  ['pc', 'IT & Network'], ['laptop', 'IT & Network'], ['monitor', 'IT & Network'], ['keyboard', 'IT & Network'],
  ['mouse', 'IT & Network'], ['printer', 'IT & Network'], ['scanner', 'IT & Network'], ['software', 'IT & Network'],
  ['server', 'IT & Network'], ['portal', 'IT & Network'], ['smartboard', 'IT & Network'], ['speaker', 'IT & Network'],
  // Plumbing (20)
  ['water purifier', 'Plumbing'], ['drinking water', 'Plumbing'], ['water supply', 'Plumbing'], ['overhead tank', 'Plumbing'],
  ['ro water', 'Plumbing'], ['tap', 'Plumbing'], ['pipe', 'Plumbing'], ['plumbing', 'Plumbing'],
  ['plumber', 'Plumbing'], ['drainage', 'Plumbing'], ['drain', 'Plumbing'], ['washroom', 'Plumbing'],
  ['toilet', 'Plumbing'], ['restroom', 'Plumbing'], ['bathroom', 'Plumbing'], ['sink', 'Plumbing'],
  ['basin', 'Plumbing'], ['flush', 'Plumbing'], ['commode', 'Plumbing'], ['sewage', 'Plumbing'],
  // Carpentry (15)
  ['glass pane', 'Carpentry'], ['bench', 'Carpentry'], ['desk', 'Carpentry'], ['chair', 'Carpentry'],
  ['table', 'Carpentry'], ['door', 'Carpentry'], ['window', 'Carpentry'], ['lock', 'Carpentry'],
  ['latch', 'Carpentry'], ['hinge', 'Carpentry'], ['cupboard', 'Carpentry'], ['wardrobe', 'Carpentry'],
  ['cot', 'Carpentry'], ['bed', 'Carpentry'], ['almirah', 'Carpentry'],
  // Canteen (10)
  ['food', 'Canteen'], ['canteen', 'Canteen'], ['mess', 'Canteen'], ['hygiene', 'Canteen'],
  ['lunch', 'Canteen'], ['breakfast', 'Canteen'], ['dinner', 'Canteen'], ['snacks', 'Canteen'],
  ['stale', 'Canteen'], ['utensil', 'Canteen'],
  // Academic & Faculty (10)
  ['faculty', 'Academic & Faculty'], ['professor', 'Academic & Faculty'], ['lecturer', 'Academic & Faculty'],
  ['teacher', 'Academic & Faculty'], ['hod', 'Academic & Faculty'], ['timetable', 'Academic & Faculty'],
  ['exam', 'Academic & Faculty'], ['attendance', 'Academic & Faculty'], ['syllabus', 'Academic & Faculty'],
  ['library', 'Academic & Faculty'],
];

for (const [kw, expectedCat] of keywordExpectations) {
  runCase(
    'categorizer.js',
    'categorizeGrievance',
    `title="Problem with ${kw} in campus", desc=""`,
    `category="${expectedCat}", matchedSource="Title"`,
    () => {
      const res = categorizeGrievance(`Problem with ${kw} in campus`, '', 'Campus');
      assert.equal(res.category, expectedCat);
      assert.equal(res.matchedSource, 'Title');
      return `category="${res.category}" (source=${res.matchedSource})`;
    }
  );
}

// Appliance & Title Priority vs Generic Symptom Tests (10)
const priorityPairs = [
  ['Air conditioner water leaking', 'Water dripping from AC unit', 'Classroom', 'Electrical', 'Title'],
  ['Geyser water leakage', 'Hot water dripping on floor', 'Hostel', 'Electrical', 'Title'],
  ['Water cooler malfunctioning', 'Cooling water unit sparks', 'Campus', 'Electrical', 'Title'],
  ['Wi-Fi router issue', 'Water spilled near router shelf', 'Hostel', 'IT & Network', 'Title'],
  ['Projector bulb fused', 'Water mark on wall near screen', 'Classroom', 'Electrical', 'Title'],
  ['Wooden window frame broken', 'Rain water leaking inside room', 'Classroom', 'Carpentry', 'Title'],
  ['Issue in corridor', 'Switch board spark detected', 'Campus', 'Electrical', 'Description'],
  ['Lab complaint', 'Printer not responding over LAN', 'Classroom', 'IT & Network', 'Description'],
  ['Hostel block issue', 'Bathroom flush leaking heavily', 'Hostel', 'Plumbing', 'Description'],
  ['General complaint', 'Stale dinner served in mess', 'Canteen', 'Canteen', 'Description'],
];

for (const [title, desc, loc, expCat, expSource] of priorityPairs) {
  runCase(
    'categorizer.js',
    'categorizeGrievance',
    `title="${title}", desc="${desc}"`,
    `category="${expCat}", matchedSource="${expSource}"`,
    () => {
      const res = categorizeGrievance(title, desc, loc);
      assert.equal(res.category, expCat);
      assert.equal(res.matchedSource, expSource);
      return `category="${res.category}", matchedSource="${res.matchedSource}"`;
    }
  );
}

// Fallbacks, generic plumbing symptoms & exported arrays (10)
const fallbackCases = [
  ['Water leaking near stairs', '', 'Campus', 'Plumbing'],
  ['Corridor floor check', 'Water leakage spotted', 'Campus', 'Plumbing'],
  ['General leak noticed', 'Sudden leak in ceiling', 'Campus', 'Plumbing'],
  ['', '', 'Canteen', 'Canteen'],
  ['', '', 'Campus', 'General Maintenance'],
  ['', '', 'Hostel', 'General Maintenance'],
  ['Routine paint peel', 'Wall needs touchup', 'Classroom', 'General Maintenance'],
  ['Garbage bin request', 'Need extra dustbin outside block', 'Campus', 'General Maintenance'],
];
for (const [title, desc, loc, expCat] of fallbackCases) {
  runCase(
    'categorizer.js',
    'categorizeGrievance',
    `title="${title}", desc="${desc}", loc="${loc}"`,
    `category="${expCat}"`,
    () => {
      const res = categorizeGrievance(title, desc, loc);
      assert.equal(res.category, expCat);
      return `category="${res.category}" (confidence=${res.confidence})`;
    }
  );
}

runCase('categorizer.js', 'CATEGORIES', 'Verify 7 complaint categories', '7 categories', () => {
  assert.equal(CATEGORIES.length, 7);
  return `${CATEGORIES.length} categories verified`;
});

runCase('categorizer.js', 'WORKER_DEPARTMENTS', 'Verify 6 worker departments match CATEGORIES', '6 matching departments', () => {
  assert.equal(WORKER_DEPARTMENTS.length, 6);
  WORKER_DEPARTMENTS.forEach((d) => assert.ok(CATEGORIES.includes(d)));
  return `${WORKER_DEPARTMENTS.length} worker departments aligned`;
});

// =========================================================================
// 2. GRAMMAR POLISHER UNIT TESTS (80 CASES)
// =========================================================================
const typoPairs = [
  ['greaser', 'geyser'], ['greeser', 'geyser'], ['geyserr', 'geyser'], ['hostler', 'hosteller'],
  ['hostelers', 'hostellers'], ['cantin', 'canteen'], ['canten', 'canteen'], ['cantean', 'canteen'],
  ['washrom', 'washroom'], ['washrooom', 'washroom'], ['batroom', 'bathroom'], ['bathrom', 'bathroom'],
  ['tolet', 'toilet'], ['waterr', 'water'], ['watter', 'water'], ['plumbng', 'plumbing'],
  ['pluming', 'plumbing'], ['electricty', 'electricity'], ['electrcity', 'electricity'], ['electical', 'electrical'],
  ['tublight', 'tubelight'], ['tubelightt', 'tubelight'], ['swich', 'switch'], ['sockt', 'socket'],
  ['maintanance', 'maintenance'], ['maintenence', 'maintenance'], ['maintainance', 'maintenance'], ['problm', 'problem'],
  ['probelm', 'problem'], ['issu', 'issue'], ['isue', 'issue'], ['diffcult', 'difficult'],
  ['dificult', 'difficult'], ['seasn', 'season'], ['wintr', 'winter'], ['sumer', 'summer'],
  ['immediatly', 'immediately'], ['imediately', 'immediately'], ['urgnt', 'urgent'], ['urjent', 'urgent'],
  ['brokenn', 'broken'], ['leeking', 'leaking'], ['leacking', 'leaking'], ['timetabel', 'timetable'],
  ['lectur', 'lecture'], ['profesr', 'professor'], ['proffesor', 'professor'], ['classrom', 'classroom'],
  ['clasroom', 'classroom'], ['coridor', 'corridor'], ['coridoor', 'corridor'], ['furnitur', 'furniture'],
  ['cupbord', 'cupboard'], ['windo', 'window'], ['windw', 'window'], ['fann', 'fan'],
  ['wifi', 'Wi-Fi'], ['netwrk', 'network'], ['projctor', 'projector'], ['comuter', 'computer'],
]; // 60 typo corrections

for (const [typo, fixed] of typoPairs) {
  runCase(
    'grammarPolisher.js',
    'polishGrievanceScript',
    `raw="the ${typo} needs attention"`,
    `correctedBody contains "${fixed}"`,
    () => {
      const res = polishGrievanceScript(`the ${typo} needs attention`, 'Facility Issue', 'Campus');
      assert.ok(
        res.correctedBody.toLowerCase().includes(fixed.toLowerCase()),
        `Expected "${fixed}" in "${res.correctedBody}"`
      );
      return `Replaced "${typo}" -> "${fixed}"`;
    }
  );
}

const grammarFormatCases = [
  ['empty input', '', 'Title', 'Campus', (r) => assert.equal(r.formalScript, '')],
  ['whitespace only', '    \t\n  ', 'Title', 'Campus', (r) => assert.equal(r.changesCount, 0)],
  ['phrase wi fi', 'wi fi down in lab', 'Lab Network', 'Classroom', (r) => assert.ok(r.correctedBody.includes('Wi-Fi'))],
  ['phrase not working', 'ac is not working', 'AC', 'Classroom', (r) => assert.ok(r.correctedBody.includes('not functioning properly'))],
  ['lowercase pronoun i', 'today i noticed leak', 'Leak', 'Hostel', (r) => assert.ok(r.correctedBody.includes(' I '))],
  ['contraction dont', 'lights dont turn on', 'Lights', 'Classroom', (r) => assert.ok(r.correctedBody.includes('do not'))],
  ['contraction cant', 'students cant study here', 'Power', 'Classroom', (r) => assert.ok(r.correctedBody.includes('cannot'))],
  ['contraction isnt', 'fan isnt spinning', 'Fan', 'Hostel', (r) => assert.ok(r.correctedBody.includes('is not'))],
  ['contraction arent', 'taps arent fixed', 'Tap', 'Hostel', (r) => assert.ok(r.correctedBody.includes('are not'))],
  ['contraction wont', 'door wont lock', 'Door', 'Hostel', (r) => assert.ok(r.correctedBody.includes('will not'))],
  ['contraction im', 'im reporting bad food', 'Food', 'Canteen', (r) => assert.ok(r.correctedBody.includes('I am'))],
  ['contraction ive', 'ive waited two days', 'Pipe', 'Hostel', (r) => assert.ok(r.correctedBody.includes('I have'))],
  ['slang plz', 'plz fix urgently', 'Tap', 'Campus', (r) => assert.ok(r.correctedBody.toLowerCase().includes('please'))],
  ['slang bcz', 'difficult bcz no water', 'Water', 'Hostel', (r) => assert.ok(r.correctedBody.includes('because'))],
  ['proper noun hostel', 'issue in Vaigai hostel', 'Water', 'Hostel', (r) => assert.ok(r.correctedBody.includes('Vaigai Hostel'))],
  ['punctuation spacing', 'tap broken ,please check.', 'Tap', 'Hostel', (r) => assert.ok(r.correctedBody.includes('broken, please'))],
  ['formal greeting added', 'tap broken in block', 'Tap Fault', 'Hostel', (r) => assert.ok(r.formalScript.startsWith('Respected Administration,'))],
  ['no duplicate greeting', 'Respected Sir, tap broken.', 'Tap Fault', 'Hostel', (r) => assert.ok(!r.formalScript.includes('Respected Administration, Respected Sir'))],
  ['formal closing added', 'tap broken in block', 'Tap Fault', 'Hostel', (r) => assert.ok(r.formalScript.endsWith('convenience.'))],
  ['location fallback phrase', 'tap broken in block', '', 'Hostel', (r) => assert.ok(r.formalScript.includes('hostel maintenance concern'))],
]; // 20 structural formatting checks

for (const [label, raw, title, loc, check] of grammarFormatCases) {
  runCase('grammarPolisher.js', 'polishGrievanceScript', `${label}: "${raw}"`, 'Formal grammar rule satisfied', () => {
    const res = polishGrievanceScript(raw, title, loc);
    check(res);
    return `Verified rule: ${label}`;
  });
}

// =========================================================================
// 3. UI HELPERS UNIT TESTS (60 CASES)
// =========================================================================
const batchCases = [
  ['2023', '2027', true], ['2020', '2024', true], ['2024', '2028', true], ['2025', '2029', true],
  ['2000', '2004', true], ['2095', '2099', true],
  ['2023-2027', '2027', false], ['2027', '2023', false], ['2023', '2023', false],
  ['1999', '2024', false], ['2023', '2100', false], ['abcd', '2027', false],
  ['', '2027', false], ['2023', '', false], ['202', '2027', false], ['2023', '202', false],
]; // 16 cases

for (const [b, g, isValid] of batchCases) {
  runCase(
    'uiHelpers.js',
    'validateBatchAndGraduationYear',
    `batch="${b}", grad="${g}"`,
    isValid ? 'null (valid)' : 'validation error string',
    () => {
      const err = validateBatchAndGraduationYear(b, g);
      if (isValid) assert.equal(err, null);
      else assert.ok(typeof err === 'string' && err.length > 10);
      return err === null ? 'Valid -> null' : 'Rejected with error message';
    }
  );
}

const statusList = [
  'Resolved', 'Pending Approval', 'Verification Pending', 'Reopened',
  'Rejected', 'Assigned', 'Approved', 'In Progress', 'Other', null,
]; // 10 cases
for (const st of statusList) {
  runCase('uiHelpers.js', 'getStatusStyle', `status="${st}"`, 'Returns {bg, color, border}', () => {
    const style = getStatusStyle(st);
    assert.ok(style.bg && style.color && style.border);
    return `color=${style.color}`;
  });
}

const roleBadgeCases = [
  [null, 'USER'],
  [{ role: 'principal' }, 'PRINCIPAL'],
  [{ role: 'worker', department: 'Electrical' }, 'WORKER · ELECTRICAL'],
  [{ role: 'worker', department: 'IT & Network' }, 'WORKER · IT & NETWORK'],
  [{ role: 'worker', department: '' }, 'WORKER'],
  [{ role: 'student', student_type: 'hosteller' }, 'STUDENT - HOSTELLER'],
  [{ role: 'student', student_type: 'day_scholar' }, 'STUDENT - DAY SCHOLAR'],
  [{ role: 'student' }, 'STUDENT - DAY SCHOLAR'],
]; // 8 cases
for (const [prof, expLabel] of roleBadgeCases) {
  runCase('uiHelpers.js', 'getRoleBadgeInfo', JSON.stringify(prof), `label="${expLabel}"`, () => {
    const info = getRoleBadgeInfo(prof);
    assert.equal(info.label, expLabel);
    return `label="${info.label}"`;
  });
}

const sortCases = [
  ['5+ likes beats High', { priority: 'Low', upvote_count: 5 }, { priority: 'High', upvote_count: 2 }, -1],
  ['High beats Medium', { priority: 'High', upvote_count: 1 }, { priority: 'Medium', upvote_count: 4 }, -1],
  ['Medium beats Low', { priority: 'Medium', upvote_count: 0 }, { priority: 'Low', upvote_count: 3 }, -1],
  ['Upvote tie-breaker within High', { priority: 'High', upvote_count: 4 }, { priority: 'High', upvote_count: 1 }, -1],
  ['Upvote tie-breaker within 5+', { priority: 'Low', upvote_count: 10 }, { priority: 'High', upvote_count: 5 }, -1],
  ['Date tie-breaker newer first', { priority: 'Medium', upvote_count: 2, created_at: '2026-12-10' }, { priority: 'Medium', upvote_count: 2, created_at: '2026-12-01' }, -1],
  ['Low behind Medium', { priority: 'Low', upvote_count: 1 }, { priority: 'Medium', upvote_count: 0 }, 1],
  ['Unknown priority defaults Medium', { priority: 'Unknown', upvote_count: 0 }, { priority: 'Low', upvote_count: 0 }, -1],
  ['Missing objects safe', undefined, { priority: 'High', upvote_count: 0 }, 1],
  ['Equal items return 0', { priority: 'Medium', upvote_count: 2, created_at: '2026-12-01' }, { priority: 'Medium', upvote_count: 2, created_at: '2026-12-01' }, 0],
]; // 10 cases
for (const [desc, a, b, sign] of sortCases) {
  runCase('uiHelpers.js', 'sortByUrgencyAndLikes', desc, `comparator sign=${sign}`, () => {
    const cmp = sortByUrgencyAndLikes(a, b);
    if (sign < 0) assert.ok(cmp < 0);
    else if (sign > 0) assert.ok(cmp > 0);
    else assert.equal(cmp, 0);
    return `cmp=${cmp}`;
  });
}

const miscHelperCases = [
  ['getInitials single word', () => assert.equal(getInitials('Srivalli'), 'SR')],
  ['getInitials two words', () => assert.equal(getInitials('Srivalli Guntikola'), 'SG')],
  ['getInitials three words', () => assert.equal(getInitials('Dr A K Sharma'), 'DS')],
  ['getInitials empty', () => assert.equal(getInitials(''), 'CP')],
  ['formatComplaintId uuid', () => assert.equal(formatComplaintId('a1b2c3d4-e5f6-7890'), '#CP-A1B2C3D4')],
  ['formatComplaintId empty', () => assert.equal(formatComplaintId(''), '#CP-00000000')],
  ['sanitizeFileName spaces', () => assert.equal(sanitizeFileName('evidence photo 1.jpg'), 'evidence_photo_1.jpg')],
  ['sanitizeFileName symbols', () => assert.equal(sanitizeFileName('a/b?c*d.png'), 'a_b_c_d.png')],
  ['sanitizeFileName default', () => assert.equal(sanitizeFileName(), 'file')],
  ['isVideoFile mp4', () => assert.equal(isVideoFile({ type: 'video/mp4' }), true)],
  ['isVideoFile webm', () => assert.equal(isVideoFile({ type: 'video/webm' }), true)],
  ['isVideoFile png', () => assert.equal(isVideoFile({ type: 'image/png' }), false)],
  ['isVideoFile null', () => assert.ok(!isVideoFile(null))],
  ['formatDateTime empty', () => assert.equal(formatDateTime(null), '—')],
  ['formatShortDate empty', () => assert.equal(formatShortDate(''), '—')],
  ['formatShortDate valid ISO', () => assert.ok(formatShortDate('2026-12-19T10:00:00Z').includes('2026'))],
]; // 16 cases
for (const [desc, fn] of miscHelperCases) {
  runCase('uiHelpers.js', desc.split(' ')[0], desc, 'Expected helper output', () => {
    fn();
    return `${desc} passed`;
  });
}

// =========================================================================
// 4. TRANSLATIONS UNIT TESTS (90 CASES)
// =========================================================================
for (const lang of ['en', 'ta', 'hi', 'te']) {
  runCase('translations.js', 'LANGUAGE_OPTIONS', `Check option "${lang}"`, 'Exists in LANGUAGE_OPTIONS & TRANSLATIONS', () => {
    const found = LANGUAGE_OPTIONS.find((l) => l.code === lang);
    assert.ok(found && found.nativeLabel && TRANSLATIONS[lang]);
    return `${found.englishLabel} (${found.nativeLabel})`;
  });
}

const enKeys = Object.keys(TRANSLATIONS.en).slice(0, 86);
for (const key of enKeys) {
  runCase(
    'translations.js',
    'TRANSLATIONS',
    `Key "${key}" across [en, ta, hi, te]`,
    'Non-empty string in all 4 languages',
    () => {
      for (const code of ['en', 'ta', 'hi', 'te']) {
        const val = TRANSLATIONS[code][key];
        assert.ok(typeof val === 'string' && val.trim().length > 0, `Empty/missing "${key}" in ${code}`);
      }
      return `en="${TRANSLATIONS.en[key].slice(0, 28)}" | all 4 locales valid`;
    }
  );
}

const outputPath = path.join(reportsDir, 'unit_results.json');
fs.writeFileSync(outputPath, JSON.stringify(results, null, 2), 'utf8');

const passed = results.filter((r) => r.status === 'PASS').length;
const failed = results.filter((r) => r.status === 'FAIL').length;
console.log(`Unit Tests Complete: ${passed}/${results.length} passed, ${failed} failed.`);
if (failed > 0) {
  process.exitCode = 1;
}
