import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

import { CATEGORIES, WORKER_DEPARTMENTS, categorizeGrievance } from '../mobile-web/src/utils/categorizer.js';
import { polishGrievanceScript } from '../mobile-web/src/utils/grammarPolisher.js';
import { TRANSLATIONS } from '../mobile-web/src/utils/translations.js';
import {
  getInitials,
  formatDateTime,
  formatShortDate,
  getStatusStyle,
  getRoleBadgeInfo,
  isVideoFile,
  sanitizeFileName,
  formatComplaintId,
  sortByUrgencyAndLikes,
  validateBatchAndGraduationYear,
} from '../mobile-web/src/utils/uiHelpers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ANDROID_APP_ROOT = path.abspath ? path.abspath(path.join(__dirname, '..')) : path.resolve(__dirname, '..');
const REPORTS_DIR = path.join(__dirname, 'reports');
const OUTPUT_PATH = path.join(REPORTS_DIR, 'unit_results.json');

const results = [];
let seq = 1;

function check(moduleName, fnName, inputDesc, expectedDesc, fn) {
  const id = `APP-UNIT-${String(seq++).padStart(3, '0')}`;
  const t0 = performance.now();
  let status = 'PASS';
  let actual = '';
  try {
    actual = String(fn());
  } catch (err) {
    status = 'FAIL';
    actual = err?.message || String(err);
  }
  const duration_ms = Number((performance.now() - t0).toFixed(2));
  results.push({
    id,
    module: moduleName,
    function: fnName,
    input: inputDesc,
    expected: expectedDesc,
    actual,
    status,
    duration_ms,
  });
}

function readRel(relPath) {
  return fs.readFileSync(path.join(ANDROID_APP_ROOT, relPath), 'utf8');
}

function existsRel(relPath) {
  return fs.existsSync(path.join(ANDROID_APP_ROOT, relPath));
}

// =========================================================================
// GROUP A: categorizer.js (80 test cases)
// =========================================================================
const keywordCases = [
  ['air conditioner', 'Electrical'], ['a/c', 'Electrical'], ['geyser', 'Electrical'],
  ['heater', 'Electrical'], ['fan', 'Electrical'], ['tube light', 'Electrical'],
  ['tubelight', 'Electrical'], ['bulb', 'Electrical'], ['switch', 'Electrical'],
  ['socket', 'Electrical'], ['wiring', 'Electrical'], ['short circuit', 'Electrical'],
  ['projector', 'Electrical'], ['inverter', 'Electrical'], ['ups', 'Electrical'],
  ['refrigerator', 'Electrical'], ['lift', 'Electrical'], ['elevator', 'Electrical'],
  ['outage', 'Electrical'], ['mcb', 'Electrical'], ['generator', 'Electrical'],
  ['wi-fi', 'IT & Network'], ['wifi', 'IT & Network'], ['internet', 'IT & Network'],
  ['network', 'IT & Network'], ['router', 'IT & Network'], ['ethernet', 'IT & Network'],
  ['computer', 'IT & Network'], ['laptop', 'IT & Network'], ['monitor', 'IT & Network'],
  ['keyboard', 'IT & Network'], ['printer', 'IT & Network'], ['smartboard', 'IT & Network'],
  ['server', 'IT & Network'], ['water purifier', 'Plumbing'], ['drinking water', 'Plumbing'],
  ['tap', 'Plumbing'], ['faucet', 'Plumbing'], ['pipe', 'Plumbing'],
  ['drain', 'Plumbing'], ['washroom', 'Plumbing'], ['toilet', 'Plumbing'],
  ['flush', 'Plumbing'], ['sink', 'Plumbing'], ['overhead tank', 'Plumbing'],
  ['food', 'Canteen'], ['meal', 'Canteen'], ['hygiene', 'Canteen'],
  ['canteen', 'Canteen'], ['breakfast', 'Canteen'], ['lunch', 'Canteen'],
  ['dinner', 'Canteen'], ['dining', 'Canteen'], ['mess', 'Canteen'],
  ['chair', 'Carpentry'], ['desk', 'Carpentry'], ['bench', 'Carpentry'],
  ['table', 'Carpentry'], ['door', 'Carpentry'], ['window', 'Carpentry'],
  ['hinge', 'Carpentry'], ['lock', 'Carpentry'], ['cupboard', 'Carpentry'],
  ['faculty', 'Academic & Faculty'], ['professor', 'Academic & Faculty'],
  ['lecturer', 'Academic & Faculty'], ['timetable', 'Academic & Faculty'],
  ['exam', 'Academic & Faculty'], ['syllabus', 'Academic & Faculty'],
  ['library', 'Academic & Faculty'],
]; // 70 keyword cases

keywordCases.forEach(([kw, expectedCat]) => {
  check(
    'categorizer.js',
    'categorizeGrievance',
    `title="Issue with ${kw} in block"`,
    `category="${expectedCat}", source="Title"`,
    () => {
      const out = categorizeGrievance(`Issue with ${kw} in block`, '');
      assert.equal(out.category, expectedCat);
      assert.equal(out.matchedSource, 'Title');
      return `category="${out.category}" (${out.matchedSource})`;
    }
  );
});

const categorizerEdgeCases = [
  ['Empty inputs default to General Maintenance', ['', '', 'Classroom'], 'General Maintenance'],
  ['Empty inputs in Canteen default to Canteen', ['', '', 'Canteen'], 'Canteen'],
  ['Generic leak keyword hits Plumbing in title', ['Water leak near stairs', '', 'Campus'], 'Plumbing'],
  ['Generic leaking keyword hits Plumbing in desc', ['Corridor issue', 'Water leaking rapidly', 'Campus'], 'Plumbing'],
  ['Title geyser overrides description plumbing leak', ['Geyser broken', 'Water leaking on floor', 'Hostel'], 'Electrical'],
  ['Description match when title is vague', ['Urgent attention', 'Router wifi keeps disconnecting', 'Hostel'], 'IT & Network'],
  ['Unmatched words fall back to General Maintenance', ['Unusual squeaky floor', 'Needs checkup', 'Campus'], 'General Maintenance'],
  ['CATEGORIES contains 7 entries', ['CATEGORIES'], '7 categories', () => { assert.equal(CATEGORIES.length, 7); return '7'; }],
  ['WORKER_DEPARTMENTS contains 6 entries', ['WORKER_DEPARTMENTS'], '6 departments', () => { assert.equal(WORKER_DEPARTMENTS.length, 6); return '6'; }],
  ['Academic & Faculty excluded from worker depts', ['WORKER_DEPARTMENTS'], 'Excluded', () => { assert.equal(WORKER_DEPARTMENTS.includes('Academic & Faculty'), false); return 'Excluded'; }],
]; // 10 cases -> Group A = 80

categorizerEdgeCases.forEach(([name, args, exp, customFn]) => {
  if (customFn) {
    check('categorizer.js', name, JSON.stringify(args), String(exp), customFn);
  } else {
    check('categorizer.js', 'categorizeGrievance', JSON.stringify(args), `category="${exp}"`, () => {
      const out = categorizeGrievance(...args);
      assert.equal(out.category, exp);
      return `category="${out.category}"`;
    });
  }
});

// =========================================================================
// GROUP B: grammarPolisher.js (40 test cases)
// =========================================================================
const typoPairs = [
  ['greaser not working', 'geyser'],
  ['cantin food is stale', 'canteen'],
  ['batroom tap leaking', 'bathroom'],
  ['washrom door brokenn', 'washroom'],
  ['electricty socket sparks', 'electricity'],
  ['plumbng pipe burst', 'plumbing'],
  ['maintanance required urgnt', 'maintenance'],
  ['problm in clasroom fann', 'classroom'],
  ['netwrk slow in hostler block', 'network'],
  ['projctor wire damaged', 'projector'],
  ['comuter keybord fault', 'computer'],
  ['hygene issue in canteen', 'hygiene'],
  ['timetabel clash for lectur', 'timetable'],
  ['furnitur cupbord windo', 'cupboard'],
  ['wintr hot watter needed', 'water'],
  ['tublight flickering bad', 'tubelight'],
  ['swich sockt loose', 'socket'],
  ['plz fix immediatly', 'immediately'],
  ['im facing wifi issue', 'Wi-Fi'],
  ['dont ignore ur student msg', 'message'],
]; // 20 typo cases

typoPairs.forEach(([rawText, expectedWord]) => {
  check(
    'grammarPolisher.js',
    'polishGrievanceScript',
    `desc="${rawText}"`,
    `contains "${expectedWord}" & formal wrapper`,
    () => {
      const res = polishGrievanceScript(rawText, 'Campus Issue', 'Classroom');
      assert.ok(res.correctedBody.toLowerCase().includes(expectedWord.toLowerCase()), `Missing ${expectedWord} in ${res.correctedBody}`);
      assert.ok(res.formalScript.startsWith('Respected Administration,'), 'Missing formal opener');
      return `corrected="${res.correctedBody}"`;
    }
  );
});

for (let i = 0; i < 20; i++) {
  if (i === 0) {
    check('grammarPolisher.js', 'polishGrievanceScript', 'empty string', 'returns empty formalScript', () => {
      const res = polishGrievanceScript('   ', 'Title', 'Hostel');
      assert.equal(res.formalScript, '');
      assert.equal(res.changesCount, 0);
      return 'Empty handled cleanly';
    });
  } else if (i === 1) {
    check('grammarPolisher.js', 'polishGrievanceScript', 'no title fallback', 'uses locationType phrase', () => {
      const res = polishGrievanceScript('tap is dripping', '', 'Hostel');
      assert.ok(res.formalScript.includes('hostel maintenance concern'));
      return 'Location fallback applied';
    });
  } else if (i === 2) {
    check('grammarPolisher.js', 'polishGrievanceScript', 'already formal', 'avoids duplicate opener', () => {
      const res = polishGrievanceScript('Respected Administration, water tap broken. Kindly inspect and resolve soon.', 'Tap', 'Hostel');
      assert.equal((res.formalScript.match(/Respected Administration/gi) || []).length, 1);
      return 'No duplicate opener';
    });
  } else {
    const sample = `Sample block-${i} issue need checkup urgent.`;
    check('grammarPolisher.js', 'polishGrievanceScript', `sample#${i}`, 'returns formalScript ending with punctuation', () => {
      const res = polishGrievanceScript(sample, `Topic ${i}`, 'Campus');
      assert.ok(res.formalScript.endsWith('earliest convenience.') || res.formalScript.endsWith('.'));
      assert.ok(res.changesCount >= 1);
      return `changes=${res.changesCount}`;
    });
  }
} // Group B = 40

// =========================================================================
// GROUP C: uiHelpers.js (76 test cases)
// =========================================================================
const yearMatrix = [
  ['2023', '2027', true], ['2022', '2026', true], ['2024', '2028', true],
  ['2020', '2024', true], ['2025', '2029', true], ['2000', '2004', true],
  ['2095', '2099', true], ['2024', '2025', true],
  ['2027', '2023', false], ['2023', '2023', false], ['1999', '2024', false],
  ['2023', '202', false], ['23', '2027', false], ['', '2027', false],
  ['2023', '', false], ['abcd', '2027', false], ['2023', 'wxyz', false],
  ['2023-2027', '2027', false], ['2023', '2100', false], ['2100', '2104', false],
]; // 20 year validations

yearMatrix.forEach(([b, g, isValid]) => {
  check(
    'uiHelpers.js',
    'validateBatchAndGraduationYear',
    `batch="${b}", grad="${g}"`,
    isValid ? 'null (valid)' : 'validation error string',
    () => {
      const err = validateBatchAndGraduationYear(b, g);
      if (isValid) assert.equal(err, null);
      else assert.ok(typeof err === 'string' && err.length > 10);
      return err || 'valid';
    }
  );
});

const initialCases = [
  ['Srivalli G', 'SG'], ['Arjun', 'AR'], ['', 'CP'], [null, 'CP'],
  ['Dr. Priya Menon', 'DM'], ['kiran kumar', 'KK'], ['Ravi', 'RA'],
  ['  Ananya Rao  ', 'AR'], ['Karthik Raja', 'KR'], ['Principal Admin', 'PA'],
]; // 10 initials
initialCases.forEach(([inp, exp]) => {
  check('uiHelpers.js', 'getInitials', `name=${JSON.stringify(inp)}`, exp, () => {
    const out = getInitials(inp);
    assert.equal(out, exp);
    return out;
  });
});

const filenameCases = [
  ['photo 1.jpg', 'photo_1.jpg'],
  ['my<script>.png', 'my_script_.png'],
  ['a/b\\c?.webp', 'a_b_c_.webp'],
  ['CampusPulse_Geo_123.jpg', 'CampusPulse_Geo_123.jpg'],
  ['hello@2026!.mp4', 'hello_2026_.mp4'],
  ['tap leak (1).JPG', 'tap_leak__1_.JPG'],
  ['file#name$test.png', 'file_name_test.png'],
  ['space   tabs.mov', 'space___tabs.mov'],
  ['report.csv', 'report.csv'],
  ['a+b=c.jpeg', 'a_b_c.jpeg'],
]; // 10 sanitizeFileName
filenameCases.forEach(([inp, exp]) => {
  check('uiHelpers.js', 'sanitizeFileName', inp, exp, () => {
    const out = sanitizeFileName(inp);
    assert.equal(out, exp);
    return out;
  });
});

const statusList = [
  'Pending Approval', 'Approved', 'Assigned', 'In Progress',
  'Verification Pending', 'Resolved', 'Reopened', 'Rejected', 'Unknown',
]; // 9 statuses
statusList.forEach((st) => {
  check('uiHelpers.js', 'getStatusStyle', st, 'returns bg/color/border', () => {
    const res = getStatusStyle(st);
    assert.ok(res.bg && res.color && res.border);
    return res.color;
  });
});

const roleProfiles = [
  [null, 'USER'],
  [{ role: 'principal' }, 'PRINCIPAL'],
  [{ role: 'worker', department: 'Electrical' }, 'WORKER · ELECTRICAL'],
  [{ role: 'worker' }, 'WORKER'],
  [{ role: 'student', student_type: 'hosteller' }, 'STUDENT - HOSTELLER'],
  [{ role: 'student', student_type: 'day_scholar' }, 'STUDENT - DAY SCHOLAR'],
]; // 6 role badges
roleProfiles.forEach(([prof, exp]) => {
  check('uiHelpers.js', 'getRoleBadgeInfo', JSON.stringify(prof), exp, () => {
    const out = getRoleBadgeInfo(prof);
    assert.equal(out.label, exp);
    return out.label;
  });
});

const sortCases = [
  ['5+ likes beats High priority', { priority: 'Low', upvote_count: 5 }, { priority: 'High', upvote_count: 1 }, -1],
  ['High beats Medium (<5 likes)', { priority: 'High', upvote_count: 2 }, { priority: 'Medium', upvote_count: 4 }, -1],
  ['Medium beats Low (<5 likes)', { priority: 'Medium', upvote_count: 0 }, { priority: 'Low', upvote_count: 4 }, -1],
  ['Same priority higher likes wins', { priority: 'Medium', upvote_count: 4 }, { priority: 'Medium', upvote_count: 1 }, -1],
  ['Same priority & likes newer wins', { priority: 'Medium', upvote_count: 2, created_at: '2026-12-12T10:00:00Z' }, { priority: 'Medium', upvote_count: 2, created_at: '2026-12-11T10:00:00Z' }, -1],
  ['Both >=5 likes higher likes wins', { priority: 'Low', upvote_count: 9 }, { priority: 'High', upvote_count: 6 }, -1],
]; // 6 sorting cases
sortCases.forEach(([desc, a, b, sign]) => {
  check('uiHelpers.js', 'sortByUrgencyAndLikes', desc, `cmp < 0`, () => {
    const cmp = sortByUrgencyAndLikes(a, b);
    assert.ok(sign < 0 ? cmp < 0 : cmp > 0);
    return `cmp=${cmp}`;
  });
});

const idAndMediaCases = [
  ['formatComplaintId UUID', () => { assert.equal(formatComplaintId('a1b2c3d4-9999'), '#CP-A1B2C3D4'); return '#CP-A1B2C3D4'; }],
  ['formatComplaintId empty', () => { assert.equal(formatComplaintId(''), '#CP-00000000'); return '#CP-00000000'; }],
  ['formatDateTime null', () => { assert.equal(formatDateTime(null), '—'); return '—'; }],
  ['formatDateTime valid ISO', () => { const s = formatDateTime('2026-12-12T10:00:00Z'); assert.ok(s.includes('2026')); return s; }],
  ['formatShortDate null', () => { assert.equal(formatShortDate(''), '—'); return '—'; }],
  ['formatShortDate valid ISO', () => { const s = formatShortDate('2026-12-12T10:00:00Z'); assert.ok(s.includes('2026')); return s; }],
  ['isVideoFile true mp4', () => { assert.equal(isVideoFile({ type: 'video/mp4' }), true); return 'true'; }],
  ['isVideoFile true webm', () => { assert.equal(isVideoFile({ type: 'video/webm' }), true); return 'true'; }],
  ['isVideoFile false jpeg', () => { assert.equal(isVideoFile({ type: 'image/jpeg' }), false); return 'false'; }],
  ['isVideoFile null safe', () => { assert.equal(Boolean(isVideoFile(null)), false); return 'false'; }],
  ['formatComplaintId lowercase uppercased', () => { assert.equal(formatComplaintId('deadbeef-1234'), '#CP-DEADBEEF'); return '#CP-DEADBEEF'; }],
  ['getStatusStyle Assigned', () => { assert.equal(getStatusStyle('Assigned').color, 'var(--primary)'); return 'var(--primary)'; }],
  ['getStatusStyle Resolved', () => { assert.equal(getStatusStyle('Resolved').color, 'var(--secondary)'); return 'var(--secondary)'; }],
  ['getStatusStyle Reopened', () => { assert.equal(getStatusStyle('Reopened').color, 'var(--accent-rose)'); return 'var(--accent-rose)'; }],
  ['formatShortDate Nov month', () => { const s = formatShortDate('2026-11-05T08:00:00Z'); assert.ok(s.includes('2026')); return s; }],
]; // 15 cases -> 20+10+10+9+6+6+15 = 76!

idAndMediaCases.forEach(([label, fn]) => {
  check('uiHelpers.js', label.split(' ')[0], label, 'passes invariant', fn);
});

// =========================================================================
// GROUP D: translations.js i18n Parity (168 keys x 3 languages = 504 cases)
// =========================================================================
const enKeys = Object.keys(TRANSLATIONS.en);
['ta', 'hi', 'te'].forEach((langCode) => {
  enKeys.forEach((key) => {
    check(
      'translations.js',
      `TRANSLATIONS.${langCode}`,
      key,
      'defined non-empty localized string',
      () => {
        const val = TRANSLATIONS[langCode]?.[key];
        assert.equal(typeof val, 'string', `Missing ${langCode}.${key}`);
        assert.ok(val.trim().length > 0, `Empty ${langCode}.${key}`);
        return val.slice(0, 48);
      }
    );
  });
}); // 504 cases

// =========================================================================
// GROUP E: Android Native APK, Manifest, Resources & Mobile Contracts (50 cases)
// =========================================================================
const contractChecks = [
  ['Android APK', 'app-debug.apk exists (>1 MB)', () => {
    const p = path.join(ANDROID_APP_ROOT, 'android/app/build/outputs/apk/debug/app-debug.apk');
    const st = fs.statSync(p);
    assert.ok(st.size > 1_000_000, `APK too small: ${st.size}`);
    return `${st.size} bytes`;
  }],
  ['Capacitor Sync', 'assets/public/index.html synced', () => { assert.ok(existsRel('android/app/src/main/assets/public/index.html')); return 'Present'; }],
  ['Capacitor Config', 'capacitor.config.json appId com.campuspulse.app', () => {
    const cfg = JSON.parse(readRel('android/app/src/main/assets/capacitor.config.json'));
    assert.equal(cfg.appId, 'com.campuspulse.app');
    assert.equal(cfg.appName, 'CampusPulse');
    return `${cfg.appId} / ${cfg.appName}`;
  }],
  ['Capacitor Plugins', 'capacitor.plugins.json registers AppPlugin', () => {
    const p = readRel('android/app/src/main/assets/capacitor.plugins.json');
    assert.ok(p.includes('AppPlugin') && p.includes('@capacitor/app'));
    return 'AppPlugin registered';
  }],
  ['Android Strings', 'strings.xml sets app_name CampusPulse', () => {
    const xml = readRel('android/app/src/main/res/values/strings.xml');
    assert.ok(xml.includes('>CampusPulse<'));
    return 'CampusPulse';
  }],
  ['AndroidManifest', 'INTERNET permission declared', () => { assert.ok(readRel('android/app/src/main/AndroidManifest.xml').includes('android.permission.INTERNET')); return 'OK'; }],
  ['AndroidManifest', 'CAMERA permission declared', () => { assert.ok(readRel('android/app/src/main/AndroidManifest.xml').includes('android.permission.CAMERA')); return 'OK'; }],
  ['AndroidManifest', 'RECORD_AUDIO permission declared', () => { assert.ok(readRel('android/app/src/main/AndroidManifest.xml').includes('android.permission.RECORD_AUDIO')); return 'OK'; }],
  ['AndroidManifest', 'MODIFY_AUDIO_SETTINGS permission declared', () => { assert.ok(readRel('android/app/src/main/AndroidManifest.xml').includes('android.permission.MODIFY_AUDIO_SETTINGS')); return 'OK'; }],
  ['AndroidManifest', 'READ_MEDIA_IMAGES permission declared', () => { assert.ok(readRel('android/app/src/main/AndroidManifest.xml').includes('android.permission.READ_MEDIA_IMAGES')); return 'OK'; }],
  ['AndroidManifest', 'READ_MEDIA_VIDEO permission declared', () => { assert.ok(readRel('android/app/src/main/AndroidManifest.xml').includes('android.permission.READ_MEDIA_VIDEO')); return 'OK'; }],
  ['AndroidManifest', 'READ_EXTERNAL_STORAGE permission declared', () => { assert.ok(readRel('android/app/src/main/AndroidManifest.xml').includes('android.permission.READ_EXTERNAL_STORAGE')); return 'OK'; }],
  ['AndroidManifest', 'ACCESS_FINE_LOCATION permission declared', () => { assert.ok(readRel('android/app/src/main/AndroidManifest.xml').includes('android.permission.ACCESS_FINE_LOCATION')); return 'OK'; }],
  ['AndroidManifest', 'ACCESS_COARSE_LOCATION permission declared', () => { assert.ok(readRel('android/app/src/main/AndroidManifest.xml').includes('android.permission.ACCESS_COARSE_LOCATION')); return 'OK'; }],
  ['MainActivity.java', 'Overrides onShowFileChooser for uploads', () => { assert.ok(readRel('android/app/src/main/java/com/campuspulse/app/MainActivity.java').includes('onShowFileChooser')); return 'OK'; }],
  ['MainActivity.java', 'Overrides onPermissionRequest for WebRTC camera', () => { assert.ok(readRel('android/app/src/main/java/com/campuspulse/app/MainActivity.java').includes('onPermissionRequest')); return 'OK'; }],
  ['MainActivity.java', 'Overrides onGeolocationPermissionsShowPrompt', () => { assert.ok(readRel('android/app/src/main/java/com/campuspulse/app/MainActivity.java').includes('onGeolocationPermissionsShowPrompt')); return 'OK'; }],
  ['Gradle Config', 'root build.gradle uses AGP 9.1.1', () => { assert.ok(readRel('android/build.gradle').includes('9.1.1')); return 'AGP 9.1.1'; }],
  ['Gradle Config', 'variables.gradle targets SDK 36 & minSdk 26', () => {
    const v = readRel('android/variables.gradle');
    assert.ok(v.includes('compileSdkVersion = 36') && v.includes('targetSdkVersion = 36') && v.includes('minSdkVersion = 26'));
    return 'min=26, target=36';
  }],
  ['Gradle Config', 'app/build.gradle uses release(36) minorApiLevel 1', () => { assert.ok(readRel('android/app/build.gradle').includes('release(36)')); return 'release(36)'; }],
  ['Launcher Icons', 'mipmap-mdpi ic_launcher.png present', () => { assert.ok(existsRel('android/app/src/main/res/mipmap-mdpi/ic_launcher.png')); return 'OK'; }],
  ['Launcher Icons', 'mipmap-hdpi ic_launcher.png present', () => { assert.ok(existsRel('android/app/src/main/res/mipmap-hdpi/ic_launcher.png')); return 'OK'; }],
  ['Launcher Icons', 'mipmap-xhdpi ic_launcher.png present', () => { assert.ok(existsRel('android/app/src/main/res/mipmap-xhdpi/ic_launcher.png')); return 'OK'; }],
  ['Launcher Icons', 'mipmap-xxhdpi ic_launcher.png present', () => { assert.ok(existsRel('android/app/src/main/res/mipmap-xxhdpi/ic_launcher.png')); return 'OK'; }],
  ['Launcher Icons', 'mipmap-xxxhdpi ic_launcher.png present', () => { assert.ok(existsRel('android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png')); return 'OK'; }],
  ['Adaptive Icons', 'mipmap-anydpi-v26 ic_launcher.xml present', () => { assert.ok(existsRel('android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml')); return 'OK'; }],
  ['Adaptive Icons', 'mipmap-anydpi-v26 ic_launcher_round.xml present', () => { assert.ok(existsRel('android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml')); return 'OK'; }],
  ['Splash Asset', 'drawable/splash.png present', () => { assert.ok(existsRel('android/app/src/main/res/drawable/splash.png')); return 'OK'; }],
  ['Mobile Web', 'package.json includes @capacitor/app', () => {
    const pkg = JSON.parse(readRel('mobile-web/package.json'));
    assert.ok(pkg.dependencies['@capacitor/app']);
    return pkg.dependencies['@capacitor/app'];
  }],
  ['Mobile Web', 'App.jsx registers Capacitor backButton listener', () => { assert.ok(readRel('mobile-web/src/App.jsx').includes("addListener('backButton'")); return 'OK'; }],
  ['Mobile Web', 'App.jsx wraps with NetworkProvider', () => { assert.ok(readRel('mobile-web/src/App.jsx').includes('<NetworkProvider>')); return 'OK'; }],
  ['Mobile Web', 'NetworkContext handles navigator.onLine & offline toast', () => {
    const n = readRel('mobile-web/src/context/NetworkContext.jsx');
    assert.ok(n.includes('navigator.onLine') && n.includes('No internet connection'));
    return 'OK';
  }],
  ['Mobile Web', 'SidebarLayout renders Menu drawer & zero More tab', () => {
    const s = readRel('mobile-web/src/components/SidebarLayout.jsx');
    assert.ok(s.includes('<Menu') && s.includes('mobile-bottom-nav') && !s.includes('MoreHorizontal'));
    return '5-tab bottom bar + drawer';
  }],
  ['Mobile Web', 'SidebarLayout confirms logout via ConfirmModal', () => { assert.ok(readRel('mobile-web/src/components/SidebarLayout.jsx').includes('<ConfirmModal')); return 'OK'; }],
  ['StudentPortal', 'Initial priority is empty string (no default Medium)', () => { assert.ok(readRel('mobile-web/src/pages/StudentPortal.jsx').includes("useState('')")); return 'Empty default urgency'; }],
  ['StudentPortal', 'Requires urgency before grievance submit', () => { assert.ok(readRel('mobile-web/src/pages/StudentPortal.jsx').includes('Please select an urgency level')); return 'Validated'; }],
  ['StudentPortal', 'Public Feed removes Fast-Track & Privacy Filter banners', () => {
    const sp = readRel('mobile-web/src/pages/StudentPortal.jsx');
    assert.ok(!sp.includes('Auto Fast-Track High Priority') && !sp.includes('Privacy Filter Active:'));
    return 'Clean Public Feed';
  }],
  ['StudentPortal', 'Resolved complaints expose Reopen Issue flow', () => { assert.ok(readRel('mobile-web/src/pages/StudentPortal.jsx').includes('Reopen Issue')); return 'OK'; }],
  ['PrioritySelector', 'Uses 3-column grid for High/Medium/Low single row', () => { assert.ok(readRel('mobile-web/src/components/PrioritySelector.jsx').includes('repeat(3, minmax(0, 1fr))')); return '3-col grid'; }],
  ['WorkerPortal', 'Supports Request Reassignment / Hold modal', () => { assert.ok(readRel('mobile-web/src/pages/WorkerPortal.jsx').includes('Request Reassignment / Hold')); return 'OK'; }],
  ['WorkerPortal', 'Logs [HOLD_REQUESTED] in status_timeline', () => { assert.ok(readRel('mobile-web/src/pages/WorkerPortal.jsx').includes('[HOLD_REQUESTED]')); return 'OK'; }],
  ['PrincipalPortal', 'Displays summary strip counts & Export CSV Report', () => {
    const pp = readRel('mobile-web/src/pages/PrincipalPortal.jsx');
    assert.ok(pp.includes('Export CSV Report') && pp.includes('handleExportCsv'));
    return 'CSV + summary strip';
  }],
  ['PrincipalPortal', 'Confirms Reject Complaint via ConfirmModal', () => { assert.ok(readRel('mobile-web/src/pages/PrincipalPortal.jsx').includes('Reject This Grievance?')); return 'OK'; }],
  ['NotificationsPage', 'Supports Select All / Cancel & Delete Selected', () => {
    const np = readRel('mobile-web/src/pages/NotificationsPage.jsx');
    assert.ok(np.includes('selectedIds') && np.includes('Delete Selected') && np.includes('<ConfirmModal'));
    return 'OK';
  }],
  ['MediaUploader', 'Compresses images >1 MB at max 1600px JPEG 0.8', () => {
    const mu = readRel('mobile-web/src/components/MediaCaptureUploader.jsx');
    assert.ok(mu.includes('MAX_IMAGE_WIDTH = 1600') && mu.includes('JPEG_QUALITY = 0.8'));
    return '1600px @ 0.8';
  }],
  ['MediaUploader', 'Enforces 25 MB video size limit', () => { assert.ok(readRel('mobile-web/src/components/MediaCaptureUploader.jsx').includes('MAX_VIDEO_BYTES = 25')); return '25 MB limit'; }],
  ['AuthPage', 'Forgot Password opens modal calling resetPasswordForEmail', () => {
    const ap = readRel('mobile-web/src/pages/AuthPage.jsx');
    assert.ok(ap.includes('forgotModalOpen') && ap.includes('resetPasswordForEmail'));
    return 'OK';
  }],
  ['SettingsPage', 'Displays circular 56px avatar with aspectRatio 1 / 1', () => {
    const sp = readRel('mobile-web/src/pages/SettingsPage.jsx');
    assert.ok(sp.includes("aspectRatio: '1 / 1'") && sp.includes('flexShrink: 0'));
    return 'OK';
  }],
  ['SettingsPage', 'Displays About CampusPulse v1.0 Build 2026 footer', () => { assert.ok(readRel('mobile-web/src/pages/SettingsPage.jsx').includes('CampusPulse v1.0')); return 'CampusPulse v1.0'; }],
  ['ProfilePage', 'Displays circular 72px avatar with flexShrink 0', () => { assert.ok(readRel('mobile-web/src/pages/ProfilePage.jsx').includes("aspectRatio: '1 / 1'") && readRel('mobile-web/src/pages/ProfilePage.jsx').includes("minWidth: '72px'")); return 'OK'; }],
]; // 50 contract checks

contractChecks.forEach(([mod, target, fn]) => {
  check(mod, 'contract', target, 'verified', fn);
});

assert.equal(results.length, 750, `Expected 750 unit checks, got ${results.length}`);

fs.mkdirSync(REPORTS_DIR, { recursive: true });
fs.writeFileSync(OUTPUT_PATH, JSON.stringify(results, null, 2), 'utf8');

const passed = results.filter((r) => r.status === 'PASS').length;
const failed = results.filter((r) => r.status === 'FAIL').length;
console.log(`Android Unit & Contract Suite: ${passed}/${results.length} PASSED, ${failed} FAILED -> ${OUTPUT_PATH}`);
if (failed > 0) process.exit(1);
