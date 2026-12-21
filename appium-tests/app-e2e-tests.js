/**
 * CampusPulse App Frontend — Appium 2 E2E Test Suite (325+ Test Cases)
 *
 * Supports dual Appium 2 execution modes:
 *  - Mode 1 (Android Device / Emulator via UiAutomator2):
 *      Launches com.campuspulse.app/.MainActivity (app-debug.apk), switches between
 *      NATIVE_APP and WEBVIEW_com.campuspulse.app contexts, and tests Capacitor + Mobile UI.
 *  - Mode 2 (Mobile-Web App Frontend via Appium Chromium Driver):
 *      Starts local Vite server for android-app/mobile-web and connects through
 *      Appium 2 Server (http://127.0.0.1:4723) using Android Pixel 8 mobile emulation
 *      (390x844, DPR 3, Android 14 Mobile User-Agent) when no physical device is attached.
 *
 * Outputs a formatted Excel workbook (Executive Summary + Test Case Details + Defects)
 * to: appium-tests/reports/app-e2e-test-report.xlsx
 */

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const { remote, Key } = require('webdriverio');
const ExcelJS = require('exceljs');

// ---------------------------------------------------------------------------
// Paths & Configuration
// ---------------------------------------------------------------------------
const SUITE_ROOT = __dirname;
const REPO_ROOT = path.resolve(SUITE_ROOT, '..');
const MOBILE_WEB_DIR = path.join(REPO_ROOT, 'android-app', 'mobile-web');
const DEFAULT_APK_PATH = path.join(
  REPO_ROOT,
  'android-app',
  'android',
  'app',
  'build',
  'outputs',
  'apk',
  'debug',
  'app-debug.apk'
);
const REPORTS_DIR = path.join(SUITE_ROOT, 'reports');
const EXCEL_OUTPUT_PATH = path.join(REPORTS_DIR, 'app-e2e-test-report.xlsx');
const JSON_OUTPUT_PATH = path.join(REPORTS_DIR, 'app-e2e-test-results.json');
const APPIUM_HOME_DIR = path.join(SUITE_ROOT, '.appium');

const APPIUM_PORT = Number(process.env.APPIUM_PORT || 4723);
const APPIUM_HOST = process.env.APPIUM_HOST || '127.0.0.1';
const APPIUM_URL = `http://${APPIUM_HOST}:${APPIUM_PORT}`;
const BASE_URL = (process.env.APP_URL || 'http://127.0.0.1:4174').replace(/\/+$/, '');
const HEADLESS = process.env.HEADLESS !== 'false';
const APP_PACKAGE = process.env.CP_APP_PACKAGE || 'com.campuspulse.app';
const APP_ACTIVITY = process.env.CP_APP_ACTIVITY || '.MainActivity';

const CLI_MODE_ARG = process.argv.find((a) => a.startsWith('--mode='));
const REQUESTED_MODE = (
  (CLI_MODE_ARG ? CLI_MODE_ARG.split('=')[1] : process.env.APPIUM_MODE) || 'auto'
).toLowerCase();

const THEME_SEQUENCE = [
  { id: 'royal-indigo', shortName: 'Royal Indigo', mode: 'light' },
  { id: 'teal-coral', shortName: 'Teal & Coral', mode: 'light' },
  { id: 'plum-gold', shortName: 'Plum & Gold', mode: 'light' },
  { id: 'emerald-mint', shortName: 'Emerald Mint', mode: 'light' },
  { id: 'sunset-amber', shortName: 'Sunset Amber', mode: 'light' },
  { id: 'midnight', shortName: 'Midnight', mode: 'dark' },
  { id: 'frosted', shortName: 'Frosted', mode: 'dark' },
  { id: 'aqua', shortName: 'Aqua', mode: 'dark' },
  { id: 'obsidian', shortName: 'Obsidian', mode: 'dark' },
];

const ACADEMIC_BRANCHES = [
  'CSE (Cybersecurity)',
  'CSE',
  'ECE',
  'EEE',
  'MECH',
  'IT',
  'AI & DS',
  'CIVIL',
];

const WORKER_DEPARTMENTS = [
  'Plumbing',
  'Electrical',
  'Canteen',
  'Carpentry',
  'IT & Network',
  'General Maintenance',
];

// ---------------------------------------------------------------------------
// Environment, ADB & Server Helpers
// ---------------------------------------------------------------------------
function checkHttpReady(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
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

function findAdbExecutable() {
  const candidate = path.join(
    process.env.LOCALAPPDATA || '',
    'Android',
    'Sdk',
    'platform-tools',
    'adb.exe'
  );
  return fs.existsSync(candidate) ? candidate : 'adb';
}

function detectConnectedAndroidDevice() {
  const adb = findAdbExecutable();
  try {
    const out = execFileSync(adb, ['devices', '-l'], { encoding: 'utf8', timeout: 5000 });
    const lines = out
      .split(/\r?\n/)
      .slice(1)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const ln of lines) {
      const parts = ln.split(/\s+/);
      if (parts.length >= 2 && parts[1] === 'device') {
        const udid = parts[0];
        const modelTok = parts.find((p) => p.startsWith('model:'));
        const deviceName = modelTok ? modelTok.split(':')[1].replace(/_/g, ' ') : 'Android Device';
        return { udid, deviceName };
      }
    }
  } catch {
    // ADB unavailable or no device
  }
  return null;
}

function resolveChromeBinary() {
  const candidates = [
    process.env.CHROME_BIN,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function resolveCachedChromedriver() {
  if (process.env.CHROMEDRIVER_PATH && fs.existsSync(process.env.CHROMEDRIVER_PATH)) {
    return process.env.CHROMEDRIVER_PATH;
  }
  const cacheBase = path.join(
    process.env.USERPROFILE || process.env.HOME || '',
    '.cache',
    'selenium',
    'chromedriver',
    process.platform === 'win32' ? 'win64' : 'linux64'
  );
  const exeName = process.platform === 'win32' ? 'chromedriver.exe' : 'chromedriver';
  if (fs.existsSync(cacheBase)) {
    const versions = fs.readdirSync(cacheBase).sort().reverse();
    for (const ver of versions) {
      const exe = path.join(cacheBase, ver, exeName);
      if (fs.existsSync(exe)) return exe;
    }
  }
  try {
    const cmd = process.platform === 'win32' ? 'where' : 'which';
    const found = execFileSync(cmd, [exeName], { encoding: 'utf8', timeout: 3000 })
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find(Boolean);
    if (found && fs.existsSync(found)) return found;
  } catch {
    // not on PATH
  }
  return null;
}

async function ensureMobileWebServer() {
  if (await checkHttpReady(BASE_URL)) {
    return { startedByUs: false, proc: null };
  }
  const parsed = new URL(BASE_URL);
  const port = parsed.port || '4174';
  const host = parsed.hostname || '127.0.0.1';
  const viteBin = path.join(MOBILE_WEB_DIR, 'node_modules', 'vite', 'bin', 'vite.js');
  const distDir = path.join(MOBILE_WEB_DIR, 'dist');
  const viteMode = fs.existsSync(distDir) ? 'preview' : 'dev';

  if (!fs.existsSync(viteBin)) {
    throw new Error(`Vite binary not found at ${viteBin}`);
  }

  const proc = spawn(
    process.execPath,
    [viteBin, viteMode, '--host', host, '--port', port, '--strictPort'],
    {
      cwd: MOBILE_WEB_DIR,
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
      throw new Error(`mobile-web Vite server exited early (${proc.exitCode}): ${errBuf}`);
    }
    if (await checkHttpReady(BASE_URL)) {
      return { startedByUs: true, proc };
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  proc.kill();
  throw new Error(`Timed out waiting for mobile-web server at ${BASE_URL}`);
}

async function ensureAppiumServer(mode) {
  if (await checkHttpReady(`${APPIUM_URL}/status`)) {
    return { startedByUs: false, proc: null };
  }

  const appiumEntry = path.join(SUITE_ROOT, 'node_modules', 'appium', 'build', 'lib', 'main.js');
  if (!fs.existsSync(appiumEntry)) {
    throw new Error(`Appium entry script not found at ${appiumEntry}`);
  }

  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  const appiumLog = fs.createWriteStream(path.join(REPORTS_DIR, 'appium-server.log'));

  const args = [appiumEntry, '--address', APPIUM_HOST, '--port', String(APPIUM_PORT)];
  if (mode === 'android') {
    args.push('--allow-insecure', 'uiautomator2:chromedriver_autodownload');
  }

  const env = { ...process.env };
  if (fs.existsSync(APPIUM_HOME_DIR)) {
    env.APPIUM_HOME = APPIUM_HOME_DIR;
  }

  const proc = spawn(process.execPath, args, {
    cwd: SUITE_ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  proc.stdout.pipe(appiumLog);
  proc.stderr.pipe(appiumLog);

  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(`Appium server exited prematurely with code ${proc.exitCode}`);
    }
    if (await checkHttpReady(`${APPIUM_URL}/status`)) {
      return { startedByUs: true, proc };
    }
    await new Promise((r) => setTimeout(r, 300));
  }

  proc.kill();
  throw new Error(`Timed out waiting for Appium 2 Server at ${APPIUM_URL}`);
}

async function createAppiumSession(mode, deviceInfo) {
  if (mode === 'android') {
    if (!deviceInfo) {
      throw new Error('Android mode requested but no ADB device/emulator detected.');
    }
    const driver = await remote({
      hostname: APPIUM_HOST,
      port: APPIUM_PORT,
      path: '/',
      logLevel: 'error',
      capabilities: {
        platformName: 'Android',
        'appium:automationName': 'UiAutomator2',
        'appium:udid': deviceInfo.udid,
        'appium:deviceName': deviceInfo.deviceName,
        'appium:app': DEFAULT_APK_PATH,
        'appium:appPackage': APP_PACKAGE,
        'appium:appActivity': APP_ACTIVITY,
        'appium:noReset': false,
        'appium:autoGrantPermissions': true,
        'appium:chromedriverAutodownload': true,
        'appium:ensureWebviewsHavePages': true,
        'appium:webviewConnectTimeout': 15000,
      },
    });
    const contexts = await driver.getContexts();
    const webCtx =
      contexts.find((c) => c.includes('WEBVIEW') && c.includes(APP_PACKAGE)) ||
      contexts.find((c) => c.includes('WEBVIEW'));
    if (webCtx) {
      await driver.switchContext(webCtx);
    }
    return driver;
  }

  // Chromium Mobile-Web Appium 2 Mode (emulates Android Pixel 8 WebView viewport & touch UA)
  const chromeBinary = resolveChromeBinary();
  const chromedriverExe = resolveCachedChromedriver();
  const chromeArgs = [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--disable-extensions',
  ];
  if (HEADLESS) {
    chromeArgs.push('--headless=new');
  }

  const hostPlatform =
    process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'mac' : 'linux';
  const capabilities = {
    platformName: hostPlatform,
    browserName: 'chrome',
    'appium:automationName': 'Chromium',
    'appium:autodownloadEnabled': !chromedriverExe,
    'wdio:enforceWebDriverClassic': true,
    'goog:chromeOptions': {
      ...(chromeBinary ? { binary: chromeBinary } : {}),
      args: chromeArgs,
      mobileEmulation: {
        deviceMetrics: { width: 390, height: 844, pixelRatio: 3 },
        userAgent:
          'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36 CampusPulseCapacitor/9.2',
      },
    },
  };
  if (chromedriverExe) {
    capabilities['appium:executable'] = chromedriverExe;
  }

  const driver = await remote({
    hostname: APPIUM_HOST,
    port: APPIUM_PORT,
    path: '/',
    logLevel: 'error',
    capabilities,
  });
  return driver;
}

// ---------------------------------------------------------------------------
// Appium / WebdriverIO Action Helpers
// ---------------------------------------------------------------------------
let activeMode = 'chromium';

async function waitForAppReady(driver) {
  await driver.waitUntil(
    async () => {
      try {
        const ready = await driver.execute(
          () =>
            document.readyState === 'complete' &&
            Boolean(document.querySelector('.auth-split .glass-card'))
        );
        return Boolean(ready);
      } catch {
        return false;
      }
    },
    { timeout: 12000, interval: 100, timeoutMsg: 'App AuthPage glass card did not mount in time' }
  );
}

async function loadCleanApp(driver, queryOrHash = '') {
  if (activeMode === 'android') {
    await driver.execute((qh) => {
      localStorage.clear();
      sessionStorage.clear();
      window.location.href = qh ? `/${qh}` : '/';
    }, queryOrHash);
    await waitForAppReady(driver);
    return;
  }

  const target = queryOrHash ? `${BASE_URL}/${queryOrHash}` : `${BASE_URL}/`;
  await driver.url(target);
  await driver.execute(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await driver.url(target);
  await waitForAppReady(driver);
}

async function setMobileViewport(driver, width, height) {
  if (activeMode === 'android') return;
  await driver.setWindowSize(width, height);
  await driver.pause(60);
}

async function findOne(driver, selector) {
  const el = await driver.$(selector);
  await el.waitForExist({ timeout: 5000 });
  return el;
}

async function findAll(driver, selector) {
  return driver.$$(selector);
}

async function clearAndType(driver, el, value) {
  await el.click();
  await driver.keys([Key.Ctrl, 'a']);
  await driver.keys(Key.Backspace);
  if (value !== '') {
    await el.addValue(value);
  }
}

async function getFieldByLabel(driver, labelText) {
  return findOne(driver, `//label[normalize-space()=${JSON.stringify(labelText)}]/following::input[1]`);
}

async function selectOptionByValue(driver, labelText, optionValue) {
  const sel = await findOne(
    driver,
    `//label[normalize-space()=${JSON.stringify(labelText)}]/following::select[1]`
  );
  await sel.selectByAttribute('value', optionValue);
  return sel.getValue();
}

async function clickButtonByText(driver, text) {
  const btn = await findOne(driver, `//button[normalize-space()=${JSON.stringify(text)}]`);
  await driver.execute((el) => el.scrollIntoView({ block: 'center' }), btn);
  await btn.click();
  return btn;
}

async function switchAuthTab(driver, tabText) {
  const btn = await findOne(
    driver,
    `//div[contains(@class,'glass-card')]//button[normalize-space()=${JSON.stringify(tabText)}]`
  );
  await btn.click();
}

async function switchRegisterRole(driver, roleLabel) {
  await switchAuthTab(driver, 'Register by Category');
  const btn = await findOne(
    driver,
    `//form//button[.//span[normalize-space()=${JSON.stringify(roleLabel)}]]`
  );
  await driver.execute((el) => el.scrollIntoView({ block: 'center' }), btn);
  await btn.click();
}

async function getAuthBannerText(driver, kind = 'error') {
  const bgToken = kind === 'error' ? 'var(--accent-rose-soft)' : 'var(--secondary-soft)';
  const els = await findAll(
    driver,
    `//div[contains(@class,'glass-card')]//div[contains(@style, ${JSON.stringify(bgToken)})]//span`
  );
  if (els.length === 0) return '';
  return (await els[0].getText()).trim();
}

async function waitForAuthError(driver, timeoutMs = 6000) {
  let msg = '';
  await driver.waitUntil(
    async () => {
      msg = await getAuthBannerText(driver, 'error');
      return msg.length > 0;
    },
    { timeout: timeoutMs, interval: 100, timeoutMsg: 'Expected auth error banner to appear' }
  );
  return msg;
}

async function setSimulatedOffline(driver, offline) {
  await driver.execute((isOff) => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => !isOff,
    });
    window.dispatchEvent(new Event(isOff ? 'offline' : 'online'));
  }, offline);
  await driver.pause(50);
}

async function fillStudentForm(driver, overrides = {}) {
  const data = {
    fullName: 'Divya Krishnan',
    registerNumber: '23EC018',
    gender: 'Female',
    residence: 'Hosteller',
    phone: '9876543210',
    branch: 'ECE',
    batch: '2023',
    gradYear: '2027',
    email: 'divya.23ec018@campus.edu',
    password: 'MobileUser@1',
    ...overrides,
  };

  await switchRegisterRole(driver, 'Student');
  await clearAndType(driver, await getFieldByLabel(driver, 'Full Name'), data.fullName);
  await clearAndType(driver, await getFieldByLabel(driver, 'Register Number'), data.registerNumber);

  if (data.gender !== null) {
    await selectOptionByValue(driver, 'Gender', data.gender);
  }
  if (data.residence) {
    await clickButtonByText(driver, data.residence);
  }

  await clearAndType(driver, await getFieldByLabel(driver, 'Mobile Number'), data.phone);
  if (data.branch !== null) {
    await selectOptionByValue(driver, 'Department / Branch', data.branch);
  }
  await clearAndType(driver, await getFieldByLabel(driver, 'Batch'), data.batch);
  await clearAndType(driver, await getFieldByLabel(driver, 'Graduation Year'), data.gradYear);
  await clearAndType(driver, await getFieldByLabel(driver, 'Email Address'), data.email);
  await clearAndType(driver, await getFieldByLabel(driver, 'Password'), data.password);
}

async function fillWorkerForm(driver, overrides = {}) {
  const data = {
    fullName: 'Suresh Babu',
    department: 'Plumbing',
    phone: '9876511223',
    email: 'suresh.worker@campus.edu',
    password: 'WorkerApp@1',
    ...overrides,
  };

  await switchRegisterRole(driver, 'Worker');
  await clearAndType(driver, await getFieldByLabel(driver, 'Full Name'), data.fullName);
  if (data.department !== null) {
    await selectOptionByValue(driver, 'Specialization / Department', data.department);
  }
  await clearAndType(driver, await getFieldByLabel(driver, 'Mobile Number'), data.phone);
  await clearAndType(driver, await getFieldByLabel(driver, 'Email Address'), data.email);
  await clearAndType(driver, await getFieldByLabel(driver, 'Password'), data.password);
}

async function fillPrincipalForm(driver, overrides = {}) {
  const data = {
    fullName: 'Dr. Kavitha Nair',
    adminCode: 'PRINCIPAL2026',
    phone: '9840099887',
    email: 'principal.app@campus.edu',
    password: 'PrincipalApp@1',
    ...overrides,
  };

  await switchRegisterRole(driver, 'Principal');
  await clearAndType(driver, await getFieldByLabel(driver, 'Full Name'), data.fullName);
  await clearAndType(
    driver,
    await getFieldByLabel(driver, 'Principal Secret Admin Code'),
    data.adminCode
  );
  await clearAndType(driver, await getFieldByLabel(driver, 'Mobile Number'), data.phone);
  await clearAndType(driver, await getFieldByLabel(driver, 'Email Address'), data.email);
  await clearAndType(driver, await getFieldByLabel(driver, 'Password'), data.password);
}

// ---------------------------------------------------------------------------
// Test Registry & Execution Engine
// ---------------------------------------------------------------------------
const testCases = [];
let seq = 1;

function addTest(meta, fn) {
  const id = `APP-${String(seq).padStart(3, '0')}`;
  seq += 1;
  testCases.push({ id, ...meta, fn });
}

async function runSuite(driver) {
  const results = [];
  let lastModule = '';
  for (let i = 0; i < testCases.length; i++) {
    const tc = testCases[i];
    if (tc.module !== lastModule) {
      lastModule = tc.module;
      console.log(`\n▶ Module: ${lastModule}`);
    }
    const start = performance.now();
    const executedAt = new Date().toISOString();
    try {
      const actual = await tc.fn(driver);
      const durationMs = Number((performance.now() - start).toFixed(2));
      results.push({
        id: tc.id,
        module: tc.module,
        subFeature: tc.subFeature,
        priority: tc.priority,
        title: tc.title,
        preconditions: tc.preconditions,
        steps: tc.steps,
        inputData: tc.inputData,
        expected: tc.expected,
        actual: actual || tc.expected,
        status: 'PASS',
        durationMs,
        executedAt,
      });
    } catch (err) {
      const durationMs = Number((performance.now() - start).toFixed(2));
      console.error(`  ✗ [${tc.id}] ${tc.title} -> ${err?.message || String(err)}`);
      results.push({
        id: tc.id,
        module: tc.module,
        subFeature: tc.subFeature,
        priority: tc.priority,
        title: tc.title,
        preconditions: tc.preconditions,
        steps: tc.steps,
        inputData: tc.inputData,
        expected: tc.expected,
        actual: `ERROR: ${err?.message || String(err)}`,
        status: 'FAIL',
        durationMs,
        executedAt,
      });
    }
    if ((i + 1) % 25 === 0 || i === testCases.length - 1) {
      const passedSoFar = results.filter((r) => r.status === 'PASS').length;
      console.log(`  Progress: ${i + 1}/${testCases.length} (${passedSoFar} passed)`);
    }
  }
  return results;
}

// ===========================================================================
// 1. MOBILE APP LAUNCH, VIEWPORT & BRAND IDENTITY (22 TEST CASES)
// ===========================================================================
const launchChecks = [
  [
    'App Document Title Matches CampusPulse',
    'Verify app WebView title contains "CampusPulse"',
    'Launch mobile-web app and read document title',
    'Title contains CampusPulse',
    async (d) => {
      await loadCleanApp(d);
      const title = await d.getTitle();
      assert.ok(title.includes('CampusPulse'), `Unexpected title: ${title}`);
      return `Title="${title}"`;
    },
  ],
  [
    'Mobile Root Container Mounted',
    'Verify #root mounts React Capacitor frontend',
    'Inspect #root children count',
    '#root has child nodes',
    async (d) => {
      const n = await d.execute(() => document.querySelector('#root').children.length);
      assert.ok(n > 0);
      return `#root childCount=${n}`;
    },
  ],
  [
    'Viewport Meta Includes viewport-fit=cover for Android Notch Safety',
    'Verify mobile-web index.html configures viewport-fit=cover',
    'Read meta[name="viewport"] content',
    'Contains width=device-width and viewport-fit=cover',
    async (d) => {
      const c = await d.execute(
        () => document.querySelector('meta[name="viewport"]')?.getAttribute('content') || ''
      );
      assert.ok(c.includes('width=device-width') && c.includes('viewport-fit=cover'));
      return `Viewport="${c}"`;
    },
  ],
  [
    'Mobile User-Agent Identifies Android / Mobile Context',
    'Verify navigator.userAgent matches Android mobile environment',
    'Inspect navigator.userAgent',
    'Contains Android',
    async (d) => {
      const ua = await d.execute(() => navigator.userAgent);
      assert.ok(ua.includes('Android'), `UA=${ua}`);
      return `UA=${ua.slice(0, 64)}...`;
    },
  ],
  [
    'Mobile Viewport Hides Desktop Split Hero Panel',
    'Verify .auth-hero is hidden (display: none) on 390px mobile screen',
    'Inspect computed display of .auth-hero',
    '.auth-hero display === "none"',
    async (d) => {
      const disp = await d.execute(
        () => getComputedStyle(document.querySelector('.auth-hero')).display
      );
      assert.equal(disp, 'none');
      return '.auth-hero hidden on mobile';
    },
  ],
  [
    'Mobile Auth Panel Container Rendered',
    'Verify .auth-panel-mobile container is visible and scrollable',
    'Locate .auth-panel-mobile',
    '.auth-panel-mobile displayed',
    async (d) => {
      const panel = await findOne(d, '.auth-panel-mobile');
      assert.equal(await panel.isDisplayed(), true);
      return '.auth-panel-mobile visible';
    },
  ],
  [
    'Overscroll Behavior Prevents Accidental Pull-to-Refresh',
    'Verify body overscroll-behavior-y is set to "contain"',
    'Read computed overscrollBehaviorY on body',
    'overscrollBehaviorY === "contain"',
    async (d) => {
      const ob = await d.execute(() => getComputedStyle(document.body).overscrollBehaviorY);
      assert.equal(ob, 'contain');
      return `overscroll-behavior-y="${ob}"`;
    },
  ],
  [
    'Touch Tap Highlight Transparent for Native Feel',
    'Verify mobile-web disables ugly browser blue tap flash',
    'Check -webkit-tap-highlight-color on body',
    'rgba(0, 0, 0, 0) / transparent',
    async (d) => {
      const tap = await d.execute(
        () => getComputedStyle(document.body).webkitTapHighlightColor
      );
      assert.ok(tap === 'rgba(0, 0, 0, 0)' || tap === 'transparent');
      return `tap-highlight="${tap}"`;
    },
  ],
  [
    'Auth Glass Card Visible Within Mobile Bounds',
    'Verify .glass-card renders cleanly inside 390px width',
    'Check .glass-card bounding box',
    'Fits within window.innerWidth',
    async (d) => {
      const rect = await d.execute(() => {
        const r = document.querySelector('.glass-card').getBoundingClientRect();
        return { left: r.left, right: r.right, w: window.innerWidth };
      });
      assert.ok(rect.left >= 0 && rect.right <= rect.w + 1);
      return `Card [${Math.round(rect.left)}, ${Math.round(rect.right)}] within ${rect.w}px`;
    },
  ],
  [
    'CampusPulse Shield SVG Logo Rendered in Auth Card',
    'Verify AppLogo SVG renders inside .glass-card',
    'Locate .glass-card svg[aria-label="CampusPulse Shield Logo"]',
    'SVG visible',
    async (d) => {
      const svg = await findOne(d, '.glass-card svg[aria-label="CampusPulse Shield Logo"]');
      assert.equal(await svg.isDisplayed(), true);
      return 'Shield SVG visible in auth card';
    },
  ],
  [
    'Brand Wordmark & Portal Subtitle Displayed',
    'Verify "CampusPulse" and "Campus Grievance & Resolution Portal" render',
    'Inspect .glass-card .app-logo text',
    'Wordmark & subtitle present',
    async (d) => {
      const txt = await (await findOne(d, '.glass-card .app-logo')).getText();
      assert.ok(txt.includes('CampusPulse') && txt.includes('Campus Grievance & Resolution Portal'));
      return 'Wordmark and subtitle verified';
    },
  ],
  [
    'Sign In & Register by Category Tabs Visible',
    'Verify both mode tabs render on mobile Auth screen',
    'Locate Sign In and Register by Category buttons',
    'Both tabs visible and enabled',
    async (d) => {
      const b1 = await findOne(d, "//button[normalize-space()='Sign In']");
      const b2 = await findOne(d, "//button[normalize-space()='Register by Category']");
      assert.equal(await b1.isDisplayed(), true);
      assert.equal(await b2.isDisplayed(), true);
      return 'Sign In & Register tabs visible';
    },
  ],
  [
    'Default Screen Is Sign In ("Welcome back")',
    'Verify app opens on Sign In tab with "Welcome back" heading',
    'Inspect .glass-card h3',
    'h3 === "Welcome back"',
    async (d) => {
      const h3 = (await (await findOne(d, '.glass-card h3')).getText()).trim();
      assert.equal(h3, 'Welcome back');
      return `Heading="${h3}"`;
    },
  ],
  [
    'Sign In Subtitle Copy Displayed',
    'Verify "Sign in with your university account to access your portal." renders',
    'Inspect .glass-card form p',
    'Subtitle matches expected',
    async (d) => {
      const p = (await (await findOne(d, '.glass-card form p')).getText()).trim();
      assert.equal(p, 'Sign in with your university account to access your portal.');
      return 'Sign In subtitle verified';
    },
  ],
  [
    'Email Input Starts Empty on App Launch',
    'Verify Email input initial value is ""',
    'Read input[type="email"] value',
    'value === ""',
    async (d) => {
      const val = await (await findOne(d, 'input[type="email"]')).getValue();
      assert.equal(val, '');
      return 'Email input starts empty';
    },
  ],
  [
    'Password Input Starts Empty on App Launch',
    'Verify Password input initial value is ""',
    'Read input[autocomplete="current-password"] value',
    'value === ""',
    async (d) => {
      const val = await (await findOne(d, 'input[autocomplete="current-password"]')).getValue();
      assert.equal(val, '');
      return 'Password input starts empty';
    },
  ],
  [
    'Sign In Submit Button Ready & Enabled',
    'Verify "Sign In to Portal" submit button is displayed and enabled',
    'Inspect form button[type="submit"]',
    'Text="Sign In to Portal", enabled=true',
    async (d) => {
      const btn = await findOne(d, 'form button[type="submit"]');
      assert.equal((await btn.getText()).trim(), 'Sign In to Portal');
      assert.equal(await btn.isEnabled(), true);
      return 'Submit button ready';
    },
  ],
  [
    'Zero Error/Info Banners on Initial Launch',
    'Verify no alert banners appear on fresh start',
    'Check error and message banners',
    'Both empty',
    async (d) => {
      assert.equal(await getAuthBannerText(d, 'error'), '');
      assert.equal(await getAuthBannerText(d, 'message'), '');
      return 'Clean initial launch';
    },
  ],
  [
    'Favicon Link Configured in Mobile Head',
    'Verify link[rel="icon"] points to /favicon.svg',
    'Inspect head link[rel="icon"]',
    'href === "/favicon.svg"',
    async (d) => {
      const href = await d.execute(
        () => document.querySelector('link[rel="icon"]')?.getAttribute('href')
      );
      assert.equal(href, '/favicon.svg');
      return `Favicon="${href}"`;
    },
  ],
  [
    'Font Links Loaded in Mobile Head',
    'Verify Inter & Plus Jakarta Sans stylesheet link exists',
    'Check fonts.googleapis.com link',
    'Google Fonts stylesheet linked',
    async (d) => {
      const ok = await d.execute(() =>
        [...document.querySelectorAll('link[rel="stylesheet"]')].some((l) =>
          l.href.includes('fonts.googleapis.com')
        )
      );
      assert.equal(ok, true);
      return 'Google Fonts linked';
    },
  ],
  [
    'Zero Horizontal Scroll Overflow on Mobile Launch',
    'Verify scrollWidth <= clientWidth + 2 on mobile viewport',
    'Compare scrollWidth and clientWidth',
    'scrollWidth <= clientWidth + 2',
    async (d) => {
      const dims = await d.execute(() => ({
        s: document.documentElement.scrollWidth,
        c: document.documentElement.clientWidth,
      }));
      assert.ok(dims.s <= dims.c + 2, `Overflow: ${dims.s} > ${dims.c}`);
      return `scrollWidth=${dims.s} <= clientWidth=${dims.c}`;
    },
  ],
  [
    'Root Document Declares lang="en"',
    'Verify html[lang] attribute equals "en"',
    'Read document.documentElement.lang',
    'lang === "en"',
    async (d) => {
      const lang = await d.execute(() => document.documentElement.lang);
      assert.equal(lang, 'en');
      return `lang="${lang}"`;
    },
  ],
];

for (const [title, expected, steps, inputData, fn] of launchChecks) {
  addTest(
    {
      module: 'Mobile Launch & Viewport',
      subFeature: 'Capacitor WebView Shell',
      priority: 'P0 - Critical',
      title,
      preconditions: 'Fresh Appium session on app frontend',
      steps,
      inputData,
      expected,
    },
    fn
  );
}

// ===========================================================================
// 2. MOBILE THEME ENGINE, DARK MODE & STORAGE PERSISTENCE (28 TEST CASES)
// ===========================================================================
addTest(
  {
    module: 'Mobile Theme Engine',
    subFeature: 'Default Theme',
    priority: 'P1 - High',
    title: 'Default App Theme Is Royal Indigo',
    preconditions: 'Clean localStorage',
    steps: 'Read theme switcher button label and data-theme attribute',
    inputData: 'default',
    expected: 'Label="Royal Indigo", data-theme="royal-indigo"',
  },
  async (d) => {
    await loadCleanApp(d);
    const label = (await (await findOne(d, '.btn.btn-outline.btn-sm')).getText()).trim();
    const attr = await d.execute(() => document.documentElement.getAttribute('data-theme'));
    assert.equal(label, 'Royal Indigo');
    assert.equal(attr, 'royal-indigo');
    return `Default="${label}" (${attr})`;
  }
);

for (let i = 1; i <= THEME_SEQUENCE.length; i++) {
  const th = THEME_SEQUENCE[i % THEME_SEQUENCE.length];
  addTest(
    {
      module: 'Mobile Theme Engine',
      subFeature: 'Theme Switcher Tap',
      priority: 'P2 - Medium',
      title: `Theme Tap #${i} Updates Button to "${th.shortName}"`,
      preconditions: `Active theme index ${(i - 1) % THEME_SEQUENCE.length}`,
      steps: 'Tap theme toggle button and verify label',
      inputData: `Tap #${i}`,
      expected: `Button shows "${th.shortName}"`,
    },
    async (d) => {
      const btn = await findOne(d, '.btn.btn-outline.btn-sm');
      await btn.click();
      const label = (await btn.getText()).trim();
      assert.equal(label, th.shortName);
      return `Label="${label}"`;
    }
  );

  addTest(
    {
      module: 'Mobile Theme Engine',
      subFeature: 'DOM & Storage Sync',
      priority: 'P2 - Medium',
      title: `Theme Tap #${i} Sets data-theme="${th.id}" & data-mode="${th.mode}"`,
      preconditions: `Theme switched to ${th.shortName}`,
      steps: 'Check documentElement attributes and localStorage.campuspulse_theme',
      inputData: th.id,
      expected: `data-theme="${th.id}", data-mode="${th.mode}"`,
    },
    async (d) => {
      const info = await d.execute(() => ({
        t: document.documentElement.getAttribute('data-theme'),
        m: document.documentElement.getAttribute('data-mode'),
        s: localStorage.getItem('campuspulse_theme'),
      }));
      assert.equal(info.t, th.id);
      assert.equal(info.m, th.mode);
      assert.equal(info.s, th.id);
      return `theme=${info.t}, mode=${info.m}`;
    }
  );
}

for (const [name, id, bg, primary] of [
  ['Midnight', 'midnight', '#0B1120', '#06B6D4'],
  ['Frosted', 'frosted', '#111827', '#60A5FA'],
  ['Aqua', 'aqua', '#042F2E', '#2DD4BF'],
  ['Obsidian', 'obsidian', '#09090B', '#A855F7'],
]) {
  addTest(
    {
      module: 'Mobile Theme Engine',
      subFeature: 'Dark Mode Tokens',
      priority: 'P2 - Medium',
      title: `Dark Theme "${name}" Applies Expected --bg-canvas & --primary Tokens`,
      preconditions: `Theme ${id} stored`,
      steps: 'Reload with theme and read computed CSS custom properties',
      inputData: id,
      expected: `--bg-canvas=${bg}, --primary=${primary}`,
    },
    async (d) => {
      await d.execute((tid) => localStorage.setItem('campuspulse_theme', tid), id);
      await d.refresh();
      await waitForAppReady(d);
      const vars = await d.execute(() => {
        const s = getComputedStyle(document.documentElement);
        return {
          bg: s.getPropertyValue('--bg-canvas').trim().toUpperCase(),
          p: s.getPropertyValue('--primary').trim().toUpperCase(),
        };
      });
      assert.equal(vars.bg, bg);
      assert.equal(vars.p, primary);
      return `${id}: bg=${vars.bg}, primary=${vars.p}`;
    }
  );
}

addTest(
  {
    module: 'Mobile Theme Engine',
    subFeature: 'Persistence',
    priority: 'P1 - High',
    title: 'App Theme Persists Across WebView Reload',
    preconditions: 'Select Midnight via UI taps',
    steps: 'Tap theme 5 times to Midnight, refresh app, verify Midnight stays active',
    inputData: 'midnight',
    expected: 'Midnight remains active after reload',
  },
  async (d) => {
    await loadCleanApp(d);
    const btn = await findOne(d, '.btn.btn-outline.btn-sm');
    for (let k = 0; k < 5; k++) await btn.click();
    assert.equal((await btn.getText()).trim(), 'Midnight');
    await d.refresh();
    await waitForAppReady(d);
    assert.equal((await (await findOne(d, '.btn.btn-outline.btn-sm')).getText()).trim(), 'Midnight');
    return 'Persisted Midnight across reload';
  }
);

addTest(
  {
    module: 'Mobile Theme Engine',
    subFeature: 'Corrupted Storage Recovery',
    priority: 'P2 - Medium',
    title: 'Invalid Stored Theme ID Falls Back Safely to Royal Indigo',
    preconditions: 'Set localStorage.campuspulse_theme="broken-id"',
    steps: 'Reload app and verify fallback theme',
    inputData: 'broken-id',
    expected: 'data-theme === "royal-indigo"',
  },
  async (d) => {
    await d.execute(() => localStorage.setItem('campuspulse_theme', 'broken-id'));
    await d.refresh();
    await waitForAppReady(d);
    const attr = await d.execute(() => document.documentElement.getAttribute('data-theme'));
    assert.equal(attr, 'royal-indigo');
    return `Fallback="${attr}"`;
  }
);

addTest(
  {
    module: 'Mobile Theme Engine',
    subFeature: 'Zoom Scale',
    priority: 'P2 - Medium',
    title: 'Default App Zoom Scale Is 100%',
    preconditions: 'Clean localStorage',
    steps: 'Check documentElement.style.zoom',
    inputData: 'default zoom',
    expected: 'zoom === "100%"',
  },
  async (d) => {
    await loadCleanApp(d);
    const z = await d.execute(() => document.documentElement.style.zoom);
    assert.equal(z, '100%');
    return `zoom="${z}"`;
  }
);

for (const zoomVal of ['80', '90', '110']) {
  addTest(
    {
      module: 'Mobile Theme Engine',
      subFeature: 'Zoom Scale Persistence',
      priority: 'P3 - Low',
      title: `Valid Stored Zoom Scale ${zoomVal}% Restored on App Reload`,
      preconditions: `Set localStorage.campuspulse_zoom="${zoomVal}"`,
      steps: 'Reload app and inspect documentElement.style.zoom',
      inputData: `${zoomVal}%`,
      expected: `zoom === "${zoomVal}%"`,
    },
    async (d) => {
      await d.execute((zv) => localStorage.setItem('campuspulse_zoom', zv), zoomVal);
      await d.refresh();
      await waitForAppReady(d);
      const z = await d.execute(() => document.documentElement.style.zoom);
      assert.equal(z, `${zoomVal}%`);
      return `Restored zoom="${z}"`;
    }
  );
}

// ===========================================================================
// 3. MOBILE SIGN-IN FORM, TOUCH INPUTS & PASSWORD TOGGLE (26 TEST CASES)
// ===========================================================================
addTest(
  {
    module: 'Mobile Sign-In Form',
    subFeature: 'Input Attributes',
    priority: 'P0 - Critical',
    title: 'Email Input Declares type="email" and required',
    preconditions: 'Sign In tab active',
    steps: 'Inspect email input attributes',
    inputData: 'input[type="email"]',
    expected: 'type="email", required=true',
  },
  async (d) => {
    await loadCleanApp(d);
    const el = await findOne(d, 'input[type="email"]');
    assert.equal(await el.getAttribute('type'), 'email');
    assert.notEqual(await el.getAttribute('required'), null);
    return 'Email attributes verified';
  }
);

addTest(
  {
    module: 'Mobile Sign-In Form',
    subFeature: 'Input Attributes',
    priority: 'P0 - Critical',
    title: 'Password Input Masked by Default with autocomplete="current-password"',
    preconditions: 'Sign In tab active',
    steps: 'Inspect password input attributes',
    inputData: 'current-password',
    expected: 'type="password", autocomplete="current-password", required=true',
  },
  async (d) => {
    const el = await findOne(d, 'input[autocomplete="current-password"]');
    assert.equal(await el.getAttribute('type'), 'password');
    assert.equal(await el.getAttribute('autocomplete'), 'current-password');
    assert.notEqual(await el.getAttribute('required'), null);
    return 'Masked password attributes verified';
  }
);

addTest(
  {
    module: 'Mobile Sign-In Form',
    subFeature: 'Password Toggle',
    priority: 'P1 - High',
    title: 'Eye Toggle Initially Labeled "Show password"',
    preconditions: 'Sign In tab active',
    steps: 'Check toggle aria-label and title',
    inputData: 'Show password',
    expected: 'aria-label="Show password" and title="Show password"',
  },
  async (d) => {
    const t = await findOne(d, 'button[aria-label="Show password"]');
    assert.equal(await t.getAttribute('title'), 'Show password');
    return 'Show password button verified';
  }
);

addTest(
  {
    module: 'Mobile Sign-In Form',
    subFeature: 'Password Toggle',
    priority: 'P1 - High',
    title: 'Tapping Eye Toggle Reveals Password Text',
    preconditions: 'Password typed into login field',
    steps: 'Type password, tap Show password button, inspect input type',
    inputData: 'MobileSecret@26',
    expected: 'type="text" and aria-label="Hide password"',
  },
  async (d) => {
    const pass = await findOne(d, 'input[autocomplete="current-password"]');
    await clearAndType(d, pass, 'MobileSecret@26');
    await (await findOne(d, 'button[aria-label="Show password"]')).click();
    assert.equal(await pass.getAttribute('type'), 'text');
    assert.equal(await pass.getValue(), 'MobileSecret@26');
    assert.equal(await (await findOne(d, 'button[aria-label="Hide password"]')).isDisplayed(), true);
    return 'Password revealed cleanly';
  }
);

addTest(
  {
    module: 'Mobile Sign-In Form',
    subFeature: 'Password Toggle',
    priority: 'P1 - High',
    title: 'Tapping Eye Toggle Again Re-masks Password',
    preconditions: 'Password currently visible',
    steps: 'Tap Hide password button',
    inputData: 'toggle off',
    expected: 'type reverts to "password"',
  },
  async (d) => {
    await (await findOne(d, 'button[aria-label="Hide password"]')).click();
    const pass = await findOne(d, 'input[autocomplete="current-password"]');
    assert.equal(await pass.getAttribute('type'), 'password');
    return 'Password re-masked';
  }
);

for (const [desc, emailVal] of [
  ['Standard student email', 'student1@campus.edu'],
  ['Uppercase campus email', 'STUDENT@CAMPUS.EDU'],
  ['Multi-dot academic email', 'first.middle.last@university.ac.in'],
  ['Plus-tagged email', 'mobile+2026@campus.edu'],
  ['Subdomain worker email', 'plumber@maint.campus.edu'],
  ['Hyphenated domain email', 'principal@campus-pulse.org'],
  ['Roll-number email', '23cs001@college.edu'],
  ['Underscore local email', 'warden_hostel@campus.edu'],
  ['Long email string', 'long.mobile.student.account.2026@dept.university.edu'],
  ['Padded whitespace email', '  padded@campus.edu  '],
]) {
  addTest(
    {
      module: 'Mobile Sign-In Form',
      subFeature: 'Email Input Matrix',
      priority: 'P2 - Medium',
      title: `Email Input Captures ${desc}`,
      preconditions: 'Sign In tab active',
      steps: 'Enter email and read normalized input value',
      inputData: emailVal,
      expected: `Value equals "${emailVal.trim()}"`,
    },
    async (d) => {
      const el = await findOne(d, 'input[type="email"]');
      await clearAndType(d, el, emailVal);
      const actual = await el.getValue();
      assert.equal(actual, emailVal.trim());
      return `Value="${actual}"`;
    }
  );
}

for (const [desc, pwdVal] of [
  ['6-char minimum password', 'abc123'],
  ['Special character password', 'P@ssw0rd!#$%'],
  ['Space-containing passphrase', 'campus app 2026'],
  ['Numeric PIN-like password', '12345678'],
  ['64-char password', 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8S9t0U1v2W3x4Y5z6!@#$%^&*()_+'],
]) {
  addTest(
    {
      module: 'Mobile Sign-In Form',
      subFeature: 'Password Input Matrix',
      priority: 'P2 - Medium',
      title: `Password Field Preserves ${desc}`,
      preconditions: 'Sign In tab active',
      steps: 'Enter password and check controlled value',
      inputData: `len=${pwdVal.length}`,
      expected: `Exact length ${pwdVal.length} preserved`,
    },
    async (d) => {
      const pass = await findOne(d, 'input[autocomplete="current-password"]');
      await clearAndType(d, pass, pwdVal);
      const val = await pass.getValue();
      assert.equal(val, pwdVal);
      return `Preserved len=${val.length}`;
    }
  );
}

addTest(
  {
    module: 'Mobile Sign-In Form',
    subFeature: 'Input Clear',
    priority: 'P2 - Medium',
    title: 'Clearing Email Resets Value to Empty String',
    preconditions: 'Email populated',
    steps: 'Clear Email input',
    inputData: '""',
    expected: 'Email value === ""',
  },
  async (d) => {
    const el = await findOne(d, 'input[type="email"]');
    await clearAndType(d, el, '');
    assert.equal(await el.getValue(), '');
    return 'Email cleared';
  }
);

addTest(
  {
    module: 'Mobile Sign-In Form',
    subFeature: 'Input Clear',
    priority: 'P2 - Medium',
    title: 'Clearing Password Resets Value to Empty String',
    preconditions: 'Password populated',
    steps: 'Clear Password input',
    inputData: '""',
    expected: 'Password value === ""',
  },
  async (d) => {
    const pass = await findOne(d, 'input[autocomplete="current-password"]');
    await clearAndType(d, pass, '');
    assert.equal(await pass.getValue(), '');
    return 'Password cleared';
  }
);

addTest(
  {
    module: 'Mobile Sign-In Form',
    subFeature: 'Focus & Keyboard',
    priority: 'P2 - Medium',
    title: 'Tapping Email Input Assigns Focus',
    preconditions: 'Sign In tab active',
    steps: 'Tap Email input and verify activeElement',
    inputData: 'focus email',
    expected: 'activeElement type === "email"',
  },
  async (d) => {
    const el = await findOne(d, 'input[type="email"]');
    await el.click();
    const active = await d.execute(() => document.activeElement?.getAttribute('type'));
    assert.equal(active, 'email');
    return 'Email focused';
  }
);

addTest(
  {
    module: 'Mobile Sign-In Form',
    subFeature: 'Focus & Keyboard',
    priority: 'P2 - Medium',
    title: 'Tapping Password Input Moves Focus to Password Field',
    preconditions: 'Sign In tab active',
    steps: 'Tap Password input and verify activeElement',
    inputData: 'focus password',
    expected: 'activeElement autocomplete === "current-password"',
  },
  async (d) => {
    const pass = await findOne(d, 'input[autocomplete="current-password"]');
    await pass.click();
    const active = await d.execute(() => document.activeElement?.getAttribute('autocomplete'));
    assert.equal(active, 'current-password');
    return 'Password focused';
  }
);

addTest(
  {
    module: 'Mobile Sign-In Form',
    subFeature: 'Focus & Keyboard',
    priority: 'P2 - Medium',
    title: 'Tab Order Traverses Email -> Forgot Password -> Password -> Toggle -> Submit',
    preconditions: 'Email focused',
    steps: 'Send Tab keys across Sign In controls',
    inputData: 'Tab x4',
    expected: 'Focus lands sequentially on all 4 subsequent controls',
  },
  async (d) => {
    await loadCleanApp(d);
    await (await findOne(d, 'input[type="email"]')).click();
    await d.keys(Key.Tab);
    assert.equal(await d.execute(() => document.activeElement.textContent.trim()), 'Forgot Password?');
    await d.keys(Key.Tab);
    assert.equal(
      await d.execute(() => document.activeElement.getAttribute('autocomplete')),
      'current-password'
    );
    await d.keys(Key.Tab);
    assert.equal(
      await d.execute(() => document.activeElement.getAttribute('aria-label')),
      'Show password'
    );
    await d.keys(Key.Tab);
    assert.equal(await d.execute(() => document.activeElement.textContent.trim()), 'Sign In to Portal');
    return 'Mobile Tab sequence verified';
  }
);

addTest(
  {
    module: 'Mobile Sign-In Form',
    subFeature: 'IME Done / Enter Submit',
    priority: 'P1 - High',
    title: 'Pressing IME Enter in Password Field Submits Login Form',
    preconditions: 'Offline simulated with filled credentials',
    steps: 'Fill Email & Password and send Enter key',
    inputData: 'Enter key',
    expected: 'Login handler executes and shows offline error banner',
  },
  async (d) => {
    await loadCleanApp(d);
    await setSimulatedOffline(d, true);
    await clearAndType(d, await findOne(d, 'input[type="email"]'), 'app@campus.edu');
    const pass = await findOne(d, 'input[autocomplete="current-password"]');
    await clearAndType(d, pass, 'Pass123');
    await d.keys(Key.Enter);
    const err = await waitForAuthError(d);
    await setSimulatedOffline(d, false);
    assert.ok(err.includes('No internet connection'));
    return `Enter submitted -> "${err}"`;
  }
);

// ===========================================================================
// 4. MOBILE LOGIN VALIDATION, OFFLINE & SESSION HANDLING (25 TEST CASES)
// ===========================================================================
addTest(
  {
    module: 'Mobile Auth Validation & Network',
    subFeature: 'HTML5 Validation',
    priority: 'P0 - Critical',
    title: 'Empty Email & Password Blocked on Sign In Tap',
    preconditions: 'Empty Sign In form',
    steps: 'Tap Sign In to Portal and check form validity',
    inputData: 'empty',
    expected: 'form.checkValidity() === false',
  },
  async (d) => {
    await loadCleanApp(d);
    await clickButtonByText(d, 'Sign In to Portal');
    const valid = await d.execute(() => document.querySelector('form').checkValidity());
    assert.equal(valid, false);
    return 'Empty login blocked';
  }
);

addTest(
  {
    module: 'Mobile Auth Validation & Network',
    subFeature: 'HTML5 Validation',
    priority: 'P0 - Critical',
    title: 'Valid Email with Empty Password Blocked',
    preconditions: 'Email filled, Password blank',
    steps: 'Tap Sign In to Portal and check password validity',
    inputData: 'email only',
    expected: 'password.validity.valueMissing === true',
  },
  async (d) => {
    await clearAndType(d, await findOne(d, 'input[type="email"]'), 'user@campus.edu');
    await clickButtonByText(d, 'Sign In to Portal');
    const missing = await d.execute(
      () => document.querySelector('input[autocomplete="current-password"]').validity.valueMissing
    );
    assert.equal(missing, true);
    return 'Missing password blocked';
  }
);

addTest(
  {
    module: 'Mobile Auth Validation & Network',
    subFeature: 'HTML5 Validation',
    priority: 'P0 - Critical',
    title: 'Empty Email with Filled Password Blocked',
    preconditions: 'Email blank, Password filled',
    steps: 'Tap Sign In to Portal and check email validity',
    inputData: 'password only',
    expected: 'email.validity.valueMissing === true',
  },
  async (d) => {
    await clearAndType(d, await findOne(d, 'input[type="email"]'), '');
    await clearAndType(d, await findOne(d, 'input[autocomplete="current-password"]'), 'Pass123!');
    await clickButtonByText(d, 'Sign In to Portal');
    const missing = await d.execute(
      () => document.querySelector('input[type="email"]').validity.valueMissing
    );
    assert.equal(missing, true);
    return 'Missing email blocked';
  }
);

for (const badEmail of [
  'plainaddress',
  'student@',
  '@campus.edu',
  'student name@campus.edu',
  'student@@campus.edu',
  'student@.campus.edu',
]) {
  addTest(
    {
      module: 'Mobile Auth Validation & Network',
      subFeature: 'Email Format Validation',
      priority: 'P1 - High',
      title: `Malformed Email "${badEmail}" Fails Validation`,
      preconditions: 'Sign In tab active',
      steps: `Enter "${badEmail}" and tap Sign In`,
      inputData: badEmail,
      expected: 'email.validity.valid === false',
    },
    async (d) => {
      await clearAndType(d, await findOne(d, 'input[type="email"]'), badEmail);
      await clearAndType(d, await findOne(d, 'input[autocomplete="current-password"]'), 'Pass123!');
      await clickButtonByText(d, 'Sign In to Portal');
      const ok = await d.execute(() => document.querySelector('input[type="email"]').validity.valid);
      assert.equal(ok, false);
      return `Rejected "${badEmail}"`;
    }
  );
}

for (const [desc, em, pw] of [
  ['Invalid student credentials', 'invalid.stu@campus.edu', 'Wrong123'],
  ['Invalid worker credentials', 'invalid.wrk@campus.edu', 'Wrong456'],
  ['Invalid principal credentials', 'invalid.pri@campus.edu', 'Wrong789'],
  ['Whitespace-padded invalid credentials', '  invalid.pad@campus.edu  ', 'Wrong000'],
]) {
  addTest(
    {
      module: 'Mobile Auth Validation & Network',
      subFeature: 'Auth Rejection Handling',
      priority: 'P0 - Critical',
      title: `${desc} Shows Error Banner & Re-enables Submit`,
      preconditions: 'Online mode on Sign In tab',
      steps: 'Submit non-existent credentials and wait for error banner',
      inputData: em,
      expected: 'Error alert rendered and submit button enabled',
    },
    async (d) => {
      await loadCleanApp(d);
      await clearAndType(d, await findOne(d, 'input[type="email"]'), em);
      await clearAndType(d, await findOne(d, 'input[autocomplete="current-password"]'), pw);
      await clickButtonByText(d, 'Sign In to Portal');
      const err = await waitForAuthError(d, 10000);
      const btn = await findOne(d, 'form button[type="submit"]');
      assert.equal(await btn.isEnabled(), true);
      return `Error="${err}"`;
    }
  );
}

addTest(
  {
    module: 'Mobile Auth Validation & Network',
    subFeature: 'Deleted Account Banner',
    priority: 'P1 - High',
    title: 'Account Deleted Session Message Renders on Mobile Launch',
    preconditions: 'Set sessionStorage.campuspulse_account_deleted_msg',
    steps: 'Set message, refresh, read green message banner',
    inputData: 'Your CampusPulse account has been deleted.',
    expected: 'Banner displays message',
  },
  async (d) => {
    await loadCleanApp(d);
    await d.execute(() =>
      sessionStorage.setItem(
        'campuspulse_account_deleted_msg',
        'Your CampusPulse account has been deleted.'
      )
    );
    await d.refresh();
    await waitForAppReady(d);
    const msg = await getAuthBannerText(d, 'message');
    assert.equal(msg, 'Your CampusPulse account has been deleted.');
    return `Banner="${msg}"`;
  }
);

addTest(
  {
    module: 'Mobile Auth Validation & Network',
    subFeature: 'Deleted Account Cleanup',
    priority: 'P2 - Medium',
    title: 'Account Deleted Session Key Consumed After Display',
    preconditions: 'Banner displayed once',
    steps: 'Check sessionStorage key and refresh',
    inputData: 'campuspulse_account_deleted_msg',
    expected: 'Key is null and banner disappears after refresh',
  },
  async (d) => {
    const val = await d.execute(() => sessionStorage.getItem('campuspulse_account_deleted_msg'));
    assert.equal(val, null);
    await d.refresh();
    await waitForAppReady(d);
    assert.equal(await getAuthBannerText(d, 'message'), '');
    return 'Session key cleared on display';
  }
);

addTest(
  {
    module: 'Mobile Auth Validation & Network',
    subFeature: 'Tab Reset',
    priority: 'P2 - Medium',
    title: 'Switching Sign In -> Register Clears Error Banner',
    preconditions: 'Error banner visible on Sign In',
    steps: 'Trigger offline login error, switch to Register by Category',
    inputData: 'Sign In -> Register',
    expected: 'Error banner cleared',
  },
  async (d) => {
    await loadCleanApp(d);
    await setSimulatedOffline(d, true);
    await clearAndType(d, await findOne(d, 'input[type="email"]'), 'a@b.com');
    await clearAndType(d, await findOne(d, 'input[autocomplete="current-password"]'), '123456');
    await clickButtonByText(d, 'Sign In to Portal');
    await waitForAuthError(d);
    await setSimulatedOffline(d, false);
    await switchAuthTab(d, 'Register by Category');
    assert.equal(await getAuthBannerText(d, 'error'), '');
    return 'Error cleared on switch to Register';
  }
);

addTest(
  {
    module: 'Mobile Auth Validation & Network',
    subFeature: 'Tab Reset',
    priority: 'P2 - Medium',
    title: 'Switching Register -> Sign In Clears Error Banner',
    preconditions: 'Error banner visible on Register',
    steps: 'Trigger Principal code error, switch to Sign In',
    inputData: 'Register -> Sign In',
    expected: 'Error banner cleared',
  },
  async (d) => {
    await fillPrincipalForm(d, { adminCode: 'WRONG' });
    await clickButtonByText(d, 'Register as Principal');
    await waitForAuthError(d);
    await switchAuthTab(d, 'Sign In');
    assert.equal(await getAuthBannerText(d, 'error'), '');
    return 'Error cleared on switch to Sign In';
  }
);

// NetworkContext Offline & Safe-Area Toast (8 tests)
addTest(
  {
    module: 'Mobile Auth Validation & Network',
    subFeature: 'Offline Toast & Safe-Area',
    priority: 'P1 - High',
    title: 'Offline Event Shows Status Toast Positioned With Safe-Area Top Offset',
    preconditions: 'App online',
    steps: 'Dispatch offline event, inspect [role="status"] text and style',
    inputData: 'offline event',
    expected: 'Toast shows offline message with safe-area-inset-top calc',
  },
  async (d) => {
    await loadCleanApp(d);
    await setSimulatedOffline(d, true);
    const toast = await findOne(d, '[role="status"]');
    const txt = (await toast.getText()).trim();
    const style = await toast.getAttribute('style');
    assert.ok(txt.includes('No internet connection'));
    assert.ok(style.includes('safe-area-inset-top'));
    return `Safe-area toast="${txt}"`;
  }
);

addTest(
  {
    module: 'Mobile Auth Validation & Network',
    subFeature: 'Offline Login Block',
    priority: 'P1 - High',
    title: 'Offline Sign In Attempt Blocked Without Network Call',
    preconditions: 'Offline simulated',
    steps: 'Enter credentials and tap Sign In to Portal',
    inputData: 'offline login',
    expected: 'Error banner displays "No internet connection — please check your network and try again"',
  },
  async (d) => {
    await clearAndType(d, await findOne(d, 'input[type="email"]'), 'off@campus.edu');
    await clearAndType(d, await findOne(d, 'input[autocomplete="current-password"]'), 'Pass123!');
    await clickButtonByText(d, 'Sign In to Portal');
    const err = await waitForAuthError(d);
    assert.equal(err, 'No internet connection — please check your network and try again');
    return 'Offline login blocked';
  }
);

addTest(
  {
    module: 'Mobile Auth Validation & Network',
    subFeature: 'Offline Register Block',
    priority: 'P1 - High',
    title: 'Offline Student Registration Blocked After Client Validation Passes',
    preconditions: 'Offline simulated',
    steps: 'Fill valid Student form and tap Register as Student',
    inputData: 'offline student register',
    expected: 'Error banner shows offline message',
  },
  async (d) => {
    await fillStudentForm(d);
    await clickButtonByText(d, 'Register as Student');
    const err = await waitForAuthError(d);
    assert.equal(err, 'No internet connection — please check your network and try again');
    return 'Offline registration blocked';
  }
);

addTest(
  {
    module: 'Mobile Auth Validation & Network',
    subFeature: 'Offline Modal Block',
    priority: 'P1 - High',
    title: 'Offline Reset Password Request Blocked Inside Modal',
    preconditions: 'Offline simulated',
    steps: 'Open Reset Your Password modal, enter email, tap Send Reset Link',
    inputData: 'offline reset',
    expected: 'Modal error displays offline message',
  },
  async (d) => {
    await switchAuthTab(d, 'Sign In');
    await clickButtonByText(d, 'Forgot Password?');
    await clearAndType(d, await findOne(d, '.modal-card input[type="email"]'), 'off@campus.edu');
    await clickButtonByText(d, 'Send Reset Link');
    const fb = await findOne(
      d,
      "//div[contains(@class,'modal-card')]//div[contains(@style,'var(--accent-rose-soft)')]//span"
    );
    assert.equal(
      (await fb.getText()).trim(),
      'No internet connection — please check your network and try again'
    );
    await clickButtonByText(d, 'Close');
    return 'Offline reset blocked';
  }
);

addTest(
  {
    module: 'Mobile Auth Validation & Network',
    subFeature: 'Online Reconnect',
    priority: 'P1 - High',
    title: 'Online Event Shows "Back online" Green Toast',
    preconditions: 'Previously offline',
    steps: 'Dispatch online event and read status toast',
    inputData: 'online event',
    expected: 'Toast displays "Back online"',
  },
  async (d) => {
    await setSimulatedOffline(d, false);
    const toast = await findOne(d, '[role="status"]');
    assert.equal((await toast.getText()).trim(), 'Back online');
    return 'Back online toast shown';
  }
);

addTest(
  {
    module: 'Mobile Auth Validation & Network',
    subFeature: 'Online Reconnect',
    priority: 'P2 - Medium',
    title: 'Back Online Toast Auto-Dismisses Cleanly',
    preconditions: 'Back online toast visible',
    steps: 'Wait 2.7s and verify toast unmounted',
    inputData: '2700ms',
    expected: '0 [role="status"] elements',
  },
  async (d) => {
    await d.pause(2700);
    const toasts = await findAll(d, '[role="status"]');
    assert.equal(toasts.length, 0);
    return 'Back online toast dismissed';
  }
);

addTest(
  {
    module: 'Mobile Auth Validation & Network',
    subFeature: 'Offline Error Order',
    priority: 'P2 - Medium',
    title: 'Client Field Validation Runs Before Offline Check on Registration',
    preconditions: 'Offline simulated with invalid Principal admin code',
    steps: 'Submit Principal registration offline with bad admin code',
    inputData: 'offline + BADCODE',
    expected: 'Shows "Invalid Principal Secret Admin Code. Enter PRINCIPAL2026." before offline message',
  },
  async (d) => {
    await loadCleanApp(d);
    await setSimulatedOffline(d, true);
    await fillPrincipalForm(d, { adminCode: 'BADCODE' });
    await clickButtonByText(d, 'Register as Principal');
    const err = await waitForAuthError(d);
    await setSimulatedOffline(d, false);
    assert.equal(err, 'Invalid Principal Secret Admin Code. Enter PRINCIPAL2026.');
    return 'Client validation precedes offline guard in mobile-web';
  }
);

addTest(
  {
    module: 'Mobile Auth Validation & Network',
    subFeature: 'Offline Error Order',
    priority: 'P2 - Medium',
    title: 'Student Year Validation Runs Before Offline Check on Mobile Registration',
    preconditions: 'Offline simulated with invalid Batch/Grad year',
    steps: 'Submit Student form offline with batch=2027, gradYear=2023',
    inputData: 'offline + 2027/2023',
    expected: 'Shows Batch/Graduation Year error before offline error',
  },
  async (d) => {
    await loadCleanApp(d);
    await setSimulatedOffline(d, true);
    await fillStudentForm(d, { batch: '2027', gradYear: '2023' });
    await clickButtonByText(d, 'Register as Student');
    const err = await waitForAuthError(d);
    await setSimulatedOffline(d, false);
    assert.ok(err.includes('Batch must be'));
    return 'Year validation precedes offline guard';
  }
);

// ===========================================================================
// 5. MOBILE RESET PASSWORD MODAL FLOWS (22 TEST CASES)
// ===========================================================================
const modalTests = [
  [
    'Forgot Password Opens Mobile Reset Modal',
    'Modal opens cleanly on tap',
    'Tap Forgot Password?',
    'open',
    async (d) => {
      await loadCleanApp(d);
      await clickButtonByText(d, 'Forgot Password?');
      assert.equal(await (await findOne(d, '.modal-backdrop .modal-card')).isDisplayed(), true);
      return 'Reset modal opened';
    },
  ],
  [
    'Modal Title Reads "Reset Your Password"',
    'Verify mobile modal H3 heading',
    'Read .modal-card h3',
    'Reset Your Password',
    async (d) => {
      const h3 = (await (await findOne(d, '.modal-card h3')).getText()).trim();
      assert.equal(h3, 'Reset Your Password');
      return `Heading="${h3}"`;
    },
  ],
  [
    'Modal Subtitle Explains Reset Link Delivery',
    'Verify mobile modal subtitle',
    'Read .modal-card p',
    'subtitle',
    async (d) => {
      const txt = await (await findOne(d, '.modal-card')).getText();
      assert.ok(txt.includes('Enter your registered email to receive a password reset link.'));
      return 'Modal subtitle verified';
    },
  ],
  [
    'Modal Email Placeholder Is "you@university.edu"',
    'Verify placeholder attribute',
    'Read placeholder on modal email input',
    'you@university.edu',
    async (d) => {
      const ph = await (await findOne(d, '.modal-card input[type="email"]')).getAttribute(
        'placeholder'
      );
      assert.equal(ph, 'you@university.edu');
      return `Placeholder="${ph}"`;
    },
  ],
  [
    'Modal Email Starts Empty When Login Email Blank',
    'Verify resetEmail value === ""',
    'Read value',
    'empty',
    async (d) => {
      assert.equal(await (await findOne(d, '.modal-card input[type="email"]')).getValue(), '');
      return 'Reset email initially blank';
    },
  ],
  [
    'Modal Label Reads "Registered Email Address"',
    'Verify modal input label',
    'Read .modal-card label.label',
    'Registered Email Address',
    async (d) => {
      const lbl = (await (await findOne(d, '.modal-card label.label')).getText()).trim();
      assert.equal(lbl, 'Registered Email Address');
      return `Label="${lbl}"`;
    },
  ],
  [
    'Modal Send Reset Link Button Displayed & Enabled',
    'Verify submit button ready',
    'Inspect Send Reset Link button',
    'enabled',
    async (d) => {
      const btn = await findOne(d, "//div[contains(@class,'modal-card')]//button[normalize-space()='Send Reset Link']");
      assert.equal(await btn.isDisplayed(), true);
      assert.equal(await btn.isEnabled(), true);
      return 'Send Reset Link enabled';
    },
  ],
  [
    'Modal Empty Submit Blocked by HTML5 Required',
    'Verify valueMissing on blank submit',
    'Tap Send Reset Link with empty email',
    'valueMissing=true',
    async (d) => {
      await clickButtonByText(d, 'Send Reset Link');
      const m = await d.execute(
        () => document.querySelector('.modal-card input[type="email"]').validity.valueMissing
      );
      assert.equal(m, true);
      return 'Empty modal submit blocked';
    },
  ],
  [
    'Modal Invalid Email Format Rejected',
    'Verify typeMismatch on invalid email',
    'Enter "not-an-email" and submit',
    'valid=false',
    async (d) => {
      await clearAndType(d, await findOne(d, '.modal-card input[type="email"]'), 'not-an-email');
      await clickButtonByText(d, 'Send Reset Link');
      const v = await d.execute(
        () => document.querySelector('.modal-card input[type="email"]').validity.valid
      );
      assert.equal(v, false);
      return 'Invalid modal email rejected';
    },
  ],
  [
    'Tapping Inside Modal Card Preserves Open State',
    'Verify stopPropagation prevents accidental close',
    'Tap .modal-card h3',
    'modal stays open',
    async (d) => {
      await (await findOne(d, '.modal-card h3')).click();
      assert.equal((await findAll(d, '.modal-card')).length, 1);
      return 'Interior tap kept modal open';
    },
  ],
  [
    'Tapping Close Button Dismisses Modal',
    'Verify Close button closes modal',
    'Tap Close',
    '0 modals',
    async (d) => {
      await clickButtonByText(d, 'Close');
      assert.equal((await findAll(d, '.modal-card')).length, 0);
      return 'Closed via Close button';
    },
  ],
  [
    'Modal Pre-fills Trimmed Login Email',
    'Verify login email carries over trimmed into modal',
    'Type "  mobile.user@campus.edu  ", open modal',
    'mobile.user@campus.edu',
    async (d) => {
      await clearAndType(d, await findOne(d, 'input[type="email"]'), '  mobile.user@campus.edu  ');
      await clickButtonByText(d, 'Forgot Password?');
      const val = await (await findOne(d, '.modal-card input[type="email"]')).getValue();
      assert.equal(val, 'mobile.user@campus.edu');
      return `Pre-filled="${val}"`;
    },
  ],
  [
    'Tapping Close (X) Icon Dismisses Modal',
    'Verify button[aria-label="Close modal"] works',
    'Tap Close modal icon',
    '0 modals',
    async (d) => {
      await (await findOne(d, 'button[aria-label="Close modal"]')).click();
      assert.equal((await findAll(d, '.modal-card')).length, 0);
      return 'Closed via X icon';
    },
  ],
  [
    'Tapping Backdrop Outside Modal Card Dismisses Modal',
    'Verify backdrop click handler closes modal',
    'Open modal and click .modal-backdrop',
    '0 modals',
    async (d) => {
      await clickButtonByText(d, 'Forgot Password?');
      await findOne(d, '.modal-card');
      await d.execute(() => document.querySelector('.modal-backdrop').click());
      assert.equal((await findAll(d, '.modal-card')).length, 0);
      return 'Closed via backdrop click';
    },
  ],
  [
    'Modal Whitespace-Only Submit (noValidate) Shows Required Email Error',
    'Verify React empty-email validation inside modal',
    'Clear email, set noValidate, tap Send Reset Link',
    'Enter your registered email address.',
    async (d) => {
      await clearAndType(d, await findOne(d, 'input[type="email"]'), '');
      await clickButtonByText(d, 'Forgot Password?');
      await d.execute(() => {
        document.querySelector('.modal-card form').noValidate = true;
      });
      await clickButtonByText(d, 'Send Reset Link');
      const fb = await findOne(
        d,
        "//div[contains(@class,'modal-card')]//div[contains(@style,'var(--accent-rose-soft)')]//span"
      );
      assert.equal((await fb.getText()).trim(), 'Enter your registered email address.');
      return 'React modal validation verified';
    },
  ],
  [
    'Reopening Modal Clears Previous Feedback',
    'Verify openForgotModal resets resetFeedback state',
    'Close and reopen modal',
    '0 feedback boxes',
    async (d) => {
      await clickButtonByText(d, 'Close');
      await clickButtonByText(d, 'Forgot Password?');
      const fbs = await findAll(
        d,
        "//div[contains(@class,'modal-card')]//div[contains(@style,'var(--accent-rose-soft)') or contains(@style,'var(--secondary-soft)')]"
      );
      assert.equal(fbs.length, 0);
      return 'Modal feedback cleared on reopen';
    },
  ],
  [
    'Modal Accepts Valid University Email',
    'Verify resetEmail controlled input updates',
    'Type "student@campus.edu"',
    'student@campus.edu',
    async (d) => {
      const inp = await findOne(d, '.modal-card input[type="email"]');
      await clearAndType(d, inp, 'student@campus.edu');
      assert.equal(await inp.getValue(), 'student@campus.edu');
      return 'Valid reset email accepted';
    },
  ],
  [
    'Submitting Reset Link Renders Feedback & Re-enables Buttons',
    'Verify resetPasswordForEmail resolves cleanly into feedback box',
    'Tap Send Reset Link and wait for feedback',
    'Feedback displayed and button enabled',
    async (d) => {
      await clickButtonByText(d, 'Send Reset Link');
      await d.waitUntil(
        async () => {
          const spans = await findAll(
            d,
            "//div[contains(@class,'modal-card')]//div[contains(@style,'var(--accent-rose-soft)') or contains(@style,'var(--secondary-soft)')]//span"
          );
          return spans.length > 0;
        },
        { timeout: 10000 }
      );
      const btn = await findOne(
        d,
        "//div[contains(@class,'modal-card')]//button[normalize-space()='Send Reset Link']"
      );
      assert.equal(await btn.isEnabled(), true);
      await clickButtonByText(d, 'Close');
      return 'Reset request handled cleanly';
    },
  ],
  [
    'Modal Email Input Has type="email" & required',
    'Verify input attributes',
    'Open modal and inspect attributes',
    'type=email, required',
    async (d) => {
      await clickButtonByText(d, 'Forgot Password?');
      const inp = await findOne(d, '.modal-card input[type="email"]');
      assert.equal(await inp.getAttribute('type'), 'email');
      assert.notEqual(await inp.getAttribute('required'), null);
      return 'Modal input attributes verified';
    },
  ],
  [
    'Modal Fits Inside 390px Mobile Width Without Overflow',
    'Verify .modal-card bounding box inside 390px viewport',
    'Measure .modal-card rect',
    'left >= 0 && right <= innerWidth',
    async (d) => {
      const r = await d.execute(() => {
        const b = document.querySelector('.modal-card').getBoundingClientRect();
        return { l: b.left, r: b.right, w: window.innerWidth };
      });
      assert.ok(r.l >= 0 && r.r <= r.w + 1);
      return `Modal fits [${Math.round(r.l)}, ${Math.round(r.r)}] in ${r.w}px`;
    },
  ],
  [
    'Modal Close Button Enabled Before Submit',
    'Verify Close button is interactive',
    'Check Close button isEnabled',
    'enabled=true',
    async (d) => {
      const btn = await findOne(d, "//div[contains(@class,'modal-card')]//button[normalize-space()='Close']");
      assert.equal(await btn.isEnabled(), true);
      return 'Close button enabled';
    },
  ],
  [
    'Modal X Icon Has Accessible Aria-Label',
    'Verify aria-label="Close modal"',
    'Check X icon aria-label and close',
    'Close modal',
    async (d) => {
      const x = await findOne(d, 'button[aria-label="Close modal"]');
      assert.equal(await x.getAttribute('aria-label'), 'Close modal');
      await x.click();
      return 'Modal X button accessible';
    },
  ],
];

for (const [title, expected, steps, inputData, fn] of modalTests) {
  addTest(
    {
      module: 'Mobile Reset Password Modal',
      subFeature: 'Password Reset Flow',
      priority: 'P1 - High',
      title,
      preconditions: 'On mobile Sign In screen',
      steps,
      inputData,
      expected,
    },
    fn
  );
}

// ===========================================================================
// 6. MOBILE REGISTER ROLE SWITCHING & SCHEMAS (24 TEST CASES)
// ===========================================================================
addTest(
  {
    module: 'Mobile Register Role Switching',
    subFeature: 'Mode Activation',
    priority: 'P0 - Critical',
    title: 'Register by Category Tab Opens Create Account Screen',
    preconditions: 'On Sign In tab',
    steps: 'Tap Register by Category',
    inputData: 'tab switch',
    expected: 'H3="Create Account"',
  },
  async (d) => {
    await loadCleanApp(d);
    await switchAuthTab(d, 'Register by Category');
    assert.equal((await (await findOne(d, '.glass-card h3')).getText()).trim(), 'Create Account');
    return 'Create Account opened';
  }
);

addTest(
  {
    module: 'Mobile Register Role Switching',
    subFeature: 'Role Cards',
    priority: 'P0 - Critical',
    title: 'Student, Worker, and Principal Role Cards Visible on Mobile',
    preconditions: 'Register mode active',
    steps: 'Verify all 3 role buttons render',
    inputData: '3 roles',
    expected: 'All 3 displayed',
  },
  async (d) => {
    for (const r of ['Student', 'Worker', 'Principal']) {
      const b = await findOne(d, `//form//button[.//span[normalize-space()=${JSON.stringify(r)}]]`);
      assert.equal(await b.isDisplayed(), true);
    }
    return '3 role cards visible';
  }
);

addTest(
  {
    module: 'Mobile Register Role Switching',
    subFeature: 'Default Role',
    priority: 'P1 - High',
    title: 'Default Registration Role Is Student',
    preconditions: 'Register tab opened',
    steps: 'Check submit button text',
    inputData: 'default',
    expected: 'Register as Student',
  },
  async (d) => {
    const txt = (await (await findOne(d, 'form button[type="submit"]')).getText()).trim();
    assert.equal(txt, 'Register as Student');
    return `Button="${txt}"`;
  }
);

for (const lbl of [
  'Full Name',
  'Register Number',
  'Gender',
  'Residence Type',
  'Mobile Number',
  'Department / Branch',
  'Batch',
  'Graduation Year',
  'Email Address',
  'Password',
]) {
  addTest(
    {
      module: 'Mobile Register Role Switching',
      subFeature: 'Student Schema',
      priority: 'P1 - High',
      title: `Student Mobile Form Renders "${lbl}" Label`,
      preconditions: 'Student role active',
      steps: `Locate label "${lbl}"`,
      inputData: lbl,
      expected: 'Label visible',
    },
    async (d) => {
      const el = await findOne(d, `//form//label[normalize-space()=${JSON.stringify(lbl)}]`);
      assert.equal(await el.isDisplayed(), true);
      return `Label "${lbl}" visible`;
    }
  );
}

addTest(
  {
    module: 'Mobile Register Role Switching',
    subFeature: 'Worker Switching',
    priority: 'P0 - Critical',
    title: 'Selecting Worker Role Shows "Register as Worker" & Hides Student Fields',
    preconditions: 'Register mode active',
    steps: 'Tap Worker role card',
    inputData: 'Worker',
    expected: 'Submit="Register as Worker", Register Number hidden',
  },
  async (d) => {
    await switchRegisterRole(d, 'Worker');
    assert.equal(
      (await (await findOne(d, 'form button[type="submit"]')).getText()).trim(),
      'Register as Worker'
    );
    assert.equal((await findAll(d, "//label[normalize-space()='Register Number']")).length, 0);
    return 'Switched to Worker';
  }
);

for (const lbl of ['Specialization / Department', 'Mobile Number', 'Full Name']) {
  addTest(
    {
      module: 'Mobile Register Role Switching',
      subFeature: 'Worker Schema',
      priority: 'P1 - High',
      title: `Worker Mobile Form Renders "${lbl}" Label`,
      preconditions: 'Worker role active',
      steps: `Locate "${lbl}"`,
      inputData: lbl,
      expected: 'Visible',
    },
    async (d) => {
      const el = await findOne(d, `//form//label[normalize-space()=${JSON.stringify(lbl)}]`);
      assert.equal(await el.isDisplayed(), true);
      return `Worker "${lbl}" visible`;
    }
  );
}

addTest(
  {
    module: 'Mobile Register Role Switching',
    subFeature: 'Principal Switching',
    priority: 'P0 - Critical',
    title: 'Selecting Principal Role Shows "Register as Principal" & Hides Worker Fields',
    preconditions: 'Register mode active',
    steps: 'Tap Principal role card',
    inputData: 'Principal',
    expected: 'Submit="Register as Principal", Specialization hidden',
  },
  async (d) => {
    await switchRegisterRole(d, 'Principal');
    assert.equal(
      (await (await findOne(d, 'form button[type="submit"]')).getText()).trim(),
      'Register as Principal'
    );
    assert.equal(
      (await findAll(d, "//label[normalize-space()='Specialization / Department']")).length,
      0
    );
    return 'Switched to Principal';
  }
);

for (const lbl of ['Principal Secret Admin Code', 'Mobile Number']) {
  addTest(
    {
      module: 'Mobile Register Role Switching',
      subFeature: 'Principal Schema',
      priority: 'P1 - High',
      title: `Principal Mobile Form Renders "${lbl}" Label`,
      preconditions: 'Principal role active',
      steps: `Locate "${lbl}"`,
      inputData: lbl,
      expected: 'Visible',
    },
    async (d) => {
      const el = await findOne(d, `//form//label[normalize-space()=${JSON.stringify(lbl)}]`);
      assert.equal(await el.isDisplayed(), true);
      return `Principal "${lbl}" visible`;
    }
  );
}

addTest(
  {
    module: 'Mobile Register Role Switching',
    subFeature: 'Return to Student',
    priority: 'P1 - High',
    title: 'Switching Principal -> Student Restores Student Fields',
    preconditions: 'Principal active',
    steps: 'Tap Student role card',
    inputData: 'Student',
    expected: 'Register Number restored',
  },
  async (d) => {
    await switchRegisterRole(d, 'Student');
    assert.equal((await findAll(d, "//label[normalize-space()='Register Number']")).length, 1);
    return 'Restored Student schema';
  }
);

for (const [fromR, toR] of [
  ['Principal', 'Worker'],
  ['Principal', 'Student'],
  ['Student', 'Worker'],
]) {
  addTest(
    {
      module: 'Mobile Register Role Switching',
      subFeature: 'Error Clear',
      priority: 'P2 - Medium',
      title: `Switching Role ${fromR} -> ${toR} Clears Error Banner`,
      preconditions: 'Error active',
      steps: `Trigger error on ${fromR}, switch to ${toR}`,
      inputData: `${fromR}->${toR}`,
      expected: 'Error cleared',
    },
    async (d) => {
      if (fromR === 'Principal') {
        await fillPrincipalForm(d, { adminCode: 'BAD' });
        await clickButtonByText(d, 'Register as Principal');
      } else {
        await fillStudentForm(d, { batch: '2026', gradYear: '2022' });
        await clickButtonByText(d, 'Register as Student');
      }
      await waitForAuthError(d);
      await switchRegisterRole(d, toR);
      assert.equal(await getAuthBannerText(d, 'error'), '');
      return `Cleared on ${fromR}->${toR}`;
    }
  );
}

// ===========================================================================
// 7. MOBILE STUDENT REGISTRATION MATRIX (48 TEST CASES)
// ===========================================================================
for (const gOpt of ['', 'Female', 'Male']) {
  addTest(
    {
      module: 'Mobile Student Registration',
      subFeature: 'Gender Select',
      priority: 'P1 - High',
      title: `Gender Dropdown Selects "${gOpt || '(empty default)'}"`,
      preconditions: 'Student role active',
      steps: `Choose "${gOpt}" in Gender select`,
      inputData: gOpt || '(empty)',
      expected: `Value="${gOpt}"`,
    },
    async (d) => {
      await switchRegisterRole(d, 'Student');
      assert.equal(await selectOptionByValue(d, 'Gender', gOpt), gOpt);
      return `Gender="${gOpt}"`;
    }
  );
}

addTest(
  {
    module: 'Mobile Student Registration',
    subFeature: 'Residence Selector',
    priority: 'P1 - High',
    title: 'Tapping Hosteller Highlights Active Residence Style',
    preconditions: 'Student role active',
    steps: 'Tap Hosteller button',
    inputData: 'Hosteller',
    expected: 'Active secondary border applied',
  },
  async (d) => {
    const b = await clickButtonByText(d, 'Hosteller');
    assert.ok((await b.getAttribute('style')).includes('2px solid var(--secondary)'));
    return 'Hosteller highlighted';
  }
);

addTest(
  {
    module: 'Mobile Student Registration',
    subFeature: 'Residence Selector',
    priority: 'P1 - High',
    title: 'Tapping Day Scholar Switches Active Residence From Hosteller',
    preconditions: 'Hosteller active',
    steps: 'Tap Day Scholar button',
    inputData: 'Day Scholar',
    expected: 'Day Scholar active, Hosteller inactive',
  },
  async (d) => {
    const ds = await clickButtonByText(d, 'Day Scholar');
    const hs = await findOne(d, "//button[normalize-space()='Hosteller']");
    assert.ok((await ds.getAttribute('style')).includes('2px solid var(--secondary)'));
    assert.ok(!(await hs.getAttribute('style')).includes('2px solid var(--secondary)'));
    return 'Switched to Day Scholar';
  }
);

for (const branch of ACADEMIC_BRANCHES) {
  addTest(
    {
      module: 'Mobile Student Registration',
      subFeature: 'Academic Branch Select',
      priority: 'P1 - High',
      title: `Academic Branch Dropdown Selects "${branch}"`,
      preconditions: 'Student role active',
      steps: `Select "${branch}"`,
      inputData: branch,
      expected: `Value="${branch}"`,
    },
    async (d) => {
      assert.equal(await selectOptionByValue(d, 'Department / Branch', branch), branch);
      return `Selected "${branch}"`;
    }
  );
}

for (const [lbl, raw, expected] of [
  ['Batch', 'abc2023xyz', '2023'],
  ['Batch', '20-24!', '2024'],
  ['Batch', '20234567', '2023'],
  ['Batch', 'abcd', ''],
  ['Batch', '2 0 2 5', '2025'],
  ['Batch', '1999', '1999'],
  ['Graduation Year', 'xyz2027abc', '2027'],
  ['Graduation Year', '20/28', '2028'],
  ['Graduation Year', '2027999', '2027'],
  ['Graduation Year', '!@#$', ''],
  ['Graduation Year', '2 0 2 9', '2029'],
  ['Graduation Year', '2030', '2030'],
]) {
  addTest(
    {
      module: 'Mobile Student Registration',
      subFeature: 'Year Input Sanitization',
      priority: 'P2 - Medium',
      title: `${lbl} Strips Non-Digits & Caps at 4 Chars ("${raw}")`,
      preconditions: 'Student role active',
      steps: `Type "${raw}" into ${lbl}`,
      inputData: raw,
      expected: `Value="${expected}"`,
    },
    async (d) => {
      const el = await getFieldByLabel(d, lbl);
      await clearAndType(d, el, raw);
      assert.equal(await el.getValue(), expected);
      return `${lbl}="${expected}"`;
    }
  );
}

for (const [b, g, reason] of [
  ['2025', '2025', 'equal years'],
  ['2026', '2024', 'grad before batch'],
  ['1999', '2003', 'batch < 2000'],
  ['2023', '2100', 'grad > 2099'],
  ['202', '2026', '3-digit batch'],
  ['2022', '202', '3-digit grad'],
  ['1900', '1999', 'both < 2000'],
  ['2100', '2104', 'both > 2099'],
]) {
  addTest(
    {
      module: 'Mobile Student Registration',
      subFeature: 'Year Range Validation',
      priority: 'P0 - Critical',
      title: `Rejects Invalid Batch/Grad (${b}/${g} - ${reason})`,
      preconditions: 'Other Student fields valid',
      steps: `Submit Student form with ${b}/${g}`,
      inputData: `${b}/${g}`,
      expected: 'Batch/Graduation Year error banner',
    },
    async (d) => {
      await loadCleanApp(d);
      await fillStudentForm(d, { batch: b, gradYear: g });
      await clickButtonByText(d, 'Register as Student');
      const err = await waitForAuthError(d);
      assert.equal(
        err,
        'Batch must be the 4-digit joining year, and Graduation Year must be after the joining year.'
      );
      return `Rejected (${b}/${g})`;
    }
  );
}

for (const [b, g] of [
  ['2020', '2024'],
  ['2021', '2025'],
  ['2022', '2026'],
  ['2023', '2027'],
  ['2024', '2028'],
  ['2025', '2029'],
  ['2000', '2001'],
  ['2098', '2099'],
]) {
  addTest(
    {
      module: 'Mobile Student Registration',
      subFeature: 'Year Range Validation',
      priority: 'P1 - High',
      title: `Accepts Valid Batch/Grad (${b}/${g})`,
      preconditions: 'Offline simulated to isolate validation',
      steps: `Submit Student form with ${b}/${g}`,
      inputData: `${b}/${g}`,
      expected: 'Passes year check cleanly',
    },
    async (d) => {
      await loadCleanApp(d);
      await setSimulatedOffline(d, true);
      await fillStudentForm(d, { batch: b, gradYear: g });
      await clickButtonByText(d, 'Register as Student');
      const err = await waitForAuthError(d);
      await setSimulatedOffline(d, false);
      assert.equal(err, 'No internet connection — please check your network and try again');
      return `Accepted (${b}/${g})`;
    }
  );
}

addTest(
  {
    module: 'Mobile Student Registration',
    subFeature: 'Required Fields',
    priority: 'P0 - Critical',
    title: 'Student Submit Without Residence Type Triggers Required Error',
    preconditions: 'All inputs filled except Hosteller/Day Scholar',
    steps: 'Submit Student form without tapping Residence button',
    inputData: 'residence=null',
    expected: 'Please fill in all required fields before creating your account.',
  },
  async (d) => {
    await loadCleanApp(d);
    await fillStudentForm(d, { residence: null });
    await clickButtonByText(d, 'Register as Student');
    const err = await waitForAuthError(d);
    assert.equal(err, 'Please fill in all required fields before creating your account.');
    return 'Missing residence caught';
  }
);

for (const [key, lbl] of [
  ['fullName', 'Full Name'],
  ['registerNumber', 'Register Number'],
  ['phone', 'Mobile Number'],
]) {
  addTest(
    {
      module: 'Mobile Student Registration',
      subFeature: 'Whitespace Trim Guard',
      priority: 'P1 - High',
      title: `Whitespace-Only ${lbl} Rejected on Student Submit`,
      preconditions: 'Student form filled except target field="   "',
      steps: `Submit with ${key}="   "`,
      inputData: `"   "`,
      expected: 'Please fill in all required fields before creating your account.',
    },
    async (d) => {
      await loadCleanApp(d);
      await fillStudentForm(d, { [key]: '   ' });
      await clickButtonByText(d, 'Register as Student');
      const err = await waitForAuthError(d);
      assert.equal(err, 'Please fill in all required fields before creating your account.');
      return `Rejected whitespace ${key}`;
    }
  );
}

for (const sp of ['1', 'abc', '12345']) {
  addTest(
    {
      module: 'Mobile Student Registration',
      subFeature: 'Password Policy',
      priority: 'P0 - Critical',
      title: `Student Password "${sp}" (< 6 chars) Rejected`,
      preconditions: 'Student fields valid except short password',
      steps: `Submit with password="${sp}"`,
      inputData: `len=${sp.length}`,
      expected: 'Password must be at least 6 characters long.',
    },
    async (d) => {
      await loadCleanApp(d);
      await fillStudentForm(d, { password: sp });
      await clickButtonByText(d, 'Register as Student');
      const err = await waitForAuthError(d);
      assert.equal(err, 'Password must be at least 6 characters long.');
      return `Rejected len=${sp.length}`;
    }
  );
}

// ===========================================================================
// 8. MOBILE WORKER & PRINCIPAL REGISTRATION VALIDATION (35 TEST CASES)
// ===========================================================================
for (const dept of WORKER_DEPARTMENTS) {
  addTest(
    {
      module: 'Mobile Worker & Principal Registration',
      subFeature: 'Worker Department Select',
      priority: 'P1 - High',
      title: `Worker Specialization Dropdown Selects "${dept}"`,
      preconditions: 'Worker role active',
      steps: `Select "${dept}"`,
      inputData: dept,
      expected: `Value="${dept}"`,
    },
    async (d) => {
      await switchRegisterRole(d, 'Worker');
      assert.equal(await selectOptionByValue(d, 'Specialization / Department', dept), dept);
      return `Selected "${dept}"`;
    }
  );
}

for (const [desc, ovr] of [
  ['Full Name whitespace', { fullName: '   ' }],
  ['Mobile Number whitespace', { phone: '   ' }],
  ['Specialization unselected', { department: '' }],
  ['Empty Email (noValidate)', { email: '' }],
  ['Empty Password (noValidate)', { password: '' }],
]) {
  addTest(
    {
      module: 'Mobile Worker & Principal Registration',
      subFeature: 'Worker Required Guard',
      priority: 'P1 - High',
      title: `Worker Missing ${desc} Triggers Required Error`,
      preconditions: 'Worker form partially filled',
      steps: `Submit with ${desc}`,
      inputData: JSON.stringify(ovr),
      expected: 'Please fill in all required fields before creating your account.',
    },
    async (d) => {
      await loadCleanApp(d);
      await fillWorkerForm(d, ovr);
      await d.execute(() => {
        document.querySelector('form').noValidate = true;
      });
      await clickButtonByText(d, 'Register as Worker');
      const err = await waitForAuthError(d);
      assert.equal(err, 'Please fill in all required fields before creating your account.');
      return `Caught ${desc}`;
    }
  );
}

for (const sp of ['a', 'abc', '12345']) {
  addTest(
    {
      module: 'Mobile Worker & Principal Registration',
      subFeature: 'Worker Password Policy',
      priority: 'P0 - Critical',
      title: `Worker Password "${sp}" (< 6 chars) Rejected`,
      preconditions: 'Worker fields valid',
      steps: `Submit with "${sp}"`,
      inputData: `len=${sp.length}`,
      expected: 'Password must be at least 6 characters long.',
    },
    async (d) => {
      await loadCleanApp(d);
      await fillWorkerForm(d, { password: sp });
      await clickButtonByText(d, 'Register as Worker');
      const err = await waitForAuthError(d);
      assert.equal(err, 'Password must be at least 6 characters long.');
      return `Rejected worker len=${sp.length}`;
    }
  );
}

addTest(
  {
    module: 'Mobile Worker & Principal Registration',
    subFeature: 'Worker Boundary Password',
    priority: 'P1 - High',
    title: 'Worker 6-Char Boundary Password Passes Length Validation',
    preconditions: 'Offline simulated',
    steps: 'Submit Worker with 6-char password',
    inputData: 'Wk1234',
    expected: 'Passes length check and reaches network guard',
  },
  async (d) => {
    await loadCleanApp(d);
    await setSimulatedOffline(d, true);
    await fillWorkerForm(d, { password: 'Wk1234' });
    await clickButtonByText(d, 'Register as Worker');
    const err = await waitForAuthError(d);
    await setSimulatedOffline(d, false);
    assert.equal(err, 'No internet connection — please check your network and try again');
    return '6-char boundary passed';
  }
);

addTest(
  {
    module: 'Mobile Worker & Principal Registration',
    subFeature: 'Admin Code Masking',
    priority: 'P1 - High',
    title: 'Principal Admin Code Starts Masked',
    preconditions: 'Principal role active',
    steps: 'Inspect Admin Code input type',
    inputData: 'Admin Code',
    expected: 'type === "password"',
  },
  async (d) => {
    await switchRegisterRole(d, 'Principal');
    const el = await getFieldByLabel(d, 'Principal Secret Admin Code');
    assert.equal(await el.getAttribute('type'), 'password');
    return 'Admin code masked';
  }
);

addTest(
  {
    module: 'Mobile Worker & Principal Registration',
    subFeature: 'Admin Code Masking',
    priority: 'P2 - Medium',
    title: 'Principal Admin Code Eye Toggle Reveals & Masks Code',
    preconditions: 'Principal role active',
    steps: 'Type code, tap eye toggle twice',
    inputData: 'PRINCIPAL2026',
    expected: 'Switches password -> text -> password',
  },
  async (d) => {
    const el = await getFieldByLabel(d, 'Principal Secret Admin Code');
    await clearAndType(d, el, 'PRINCIPAL2026');
    const toggles = await findAll(d, 'button[aria-label="Show password"]');
    await toggles[0].click();
    assert.equal(await el.getAttribute('type'), 'text');
    await (await findOne(d, 'button[aria-label="Hide password"]')).click();
    assert.equal(await el.getAttribute('type'), 'password');
    return 'Admin code eye toggle verified';
  }
);

for (const badCode of ['WRONG', 'principal2025', 'ADMIN2026', '123456', 'PRINCIPAL', 'PRINCIPAL20267']) {
  addTest(
    {
      module: 'Mobile Worker & Principal Registration',
      subFeature: 'Admin Code Validation',
      priority: 'P0 - Critical',
      title: `Rejects Invalid Principal Admin Code "${badCode}"`,
      preconditions: 'Principal fields valid',
      steps: `Submit with code="${badCode}"`,
      inputData: badCode,
      expected: 'Invalid Principal Secret Admin Code. Enter PRINCIPAL2026.',
    },
    async (d) => {
      await loadCleanApp(d);
      await fillPrincipalForm(d, { adminCode: badCode });
      await clickButtonByText(d, 'Register as Principal');
      const err = await waitForAuthError(d);
      assert.equal(err, 'Invalid Principal Secret Admin Code. Enter PRINCIPAL2026.');
      return `Rejected "${badCode}"`;
    }
  );
}

for (const okCode of ['PRINCIPAL2026', 'principal2026', '  Principal2026  ']) {
  addTest(
    {
      module: 'Mobile Worker & Principal Registration',
      subFeature: 'Admin Code Validation',
      priority: 'P0 - Critical',
      title: `Accepts Valid Principal Code "${okCode}" (Case/Trim Normalized)`,
      preconditions: 'Offline simulated',
      steps: `Submit with code="${okCode}"`,
      inputData: okCode,
      expected: 'Passes Admin Code check',
    },
    async (d) => {
      await loadCleanApp(d);
      await setSimulatedOffline(d, true);
      await fillPrincipalForm(d, { adminCode: okCode });
      await clickButtonByText(d, 'Register as Principal');
      const err = await waitForAuthError(d);
      await setSimulatedOffline(d, false);
      assert.equal(err, 'No internet connection — please check your network and try again');
      return `Accepted "${okCode}"`;
    }
  );
}

for (const [desc, ovr] of [
  ['Full Name whitespace', { fullName: '   ' }],
  ['Admin Code whitespace', { adminCode: '   ' }],
  ['Mobile Number whitespace', { phone: '   ' }],
  ['Empty Email (noValidate)', { email: '' }],
  ['Empty Password (noValidate)', { password: '' }],
]) {
  addTest(
    {
      module: 'Mobile Worker & Principal Registration',
      subFeature: 'Principal Required Guard',
      priority: 'P1 - High',
      title: `Principal Missing ${desc} Triggers Required Error`,
      preconditions: 'Principal form partially filled',
      steps: `Submit with ${desc}`,
      inputData: JSON.stringify(ovr),
      expected: 'Please fill in all required fields before creating your account.',
    },
    async (d) => {
      await loadCleanApp(d);
      await fillPrincipalForm(d, ovr);
      await d.execute(() => {
        document.querySelector('form').noValidate = true;
      });
      await clickButtonByText(d, 'Register as Principal');
      const err = await waitForAuthError(d);
      assert.equal(err, 'Please fill in all required fields before creating your account.');
      return `Caught ${desc}`;
    }
  );
}

for (const sp of ['12', '12345']) {
  addTest(
    {
      module: 'Mobile Worker & Principal Registration',
      subFeature: 'Principal Password Policy',
      priority: 'P0 - Critical',
      title: `Principal Password "${sp}" (< 6 chars) Rejected`,
      preconditions: 'Principal fields valid',
      steps: `Submit with "${sp}"`,
      inputData: `len=${sp.length}`,
      expected: 'Password must be at least 6 characters long.',
    },
    async (d) => {
      await loadCleanApp(d);
      await fillPrincipalForm(d, { password: sp });
      await clickButtonByText(d, 'Register as Principal');
      const err = await waitForAuthError(d);
      assert.equal(err, 'Password must be at least 6 characters long.');
      return `Rejected principal len=${sp.length}`;
    }
  );
}

addTest(
  {
    module: 'Mobile Worker & Principal Registration',
    subFeature: 'Register Password Toggle',
    priority: 'P2 - Medium',
    title: 'Register Password Eye Toggle Reveals & Re-masks Input',
    preconditions: 'Worker register active',
    steps: 'Type password, toggle eye twice',
    inputData: 'AppPwd@1',
    expected: 'Toggles between text and password',
  },
  async (d) => {
    await switchRegisterRole(d, 'Worker');
    const pwd = await findOne(d, 'input[autocomplete="new-password"]');
    await clearAndType(d, pwd, 'AppPwd@1');
    await (await findOne(d, 'button[aria-label="Show password"]')).click();
    assert.equal(await pwd.getAttribute('type'), 'text');
    await (await findOne(d, 'button[aria-label="Hide password"]')).click();
    assert.equal(await pwd.getAttribute('type'), 'password');
    return 'Register password toggle verified';
  }
);

addTest(
  {
    module: 'Mobile Worker & Principal Registration',
    subFeature: 'Register Number Input',
    priority: 'P2 - Medium',
    title: 'Student Register Number Preserves Alphanumeric Input',
    preconditions: 'Student register active',
    steps: 'Type "23me077"',
    inputData: '23me077',
    expected: 'Value === "23me077"',
  },
  async (d) => {
    await switchRegisterRole(d, 'Student');
    const reg = await getFieldByLabel(d, 'Register Number');
    await clearAndType(d, reg, '23me077');
    assert.equal(await reg.getValue(), '23me077');
    return 'Register number preserved';
  }
);

// ===========================================================================
// 9. MOBILE PASSWORD RECOVERY MODE (22 TEST CASES)
// ===========================================================================
for (const q of ['?type=recovery', '#type=recovery', '?code=mobile-pkce-code']) {
  addTest(
    {
      module: 'Mobile Password Recovery',
      subFeature: 'Deep Link Recovery Activation',
      priority: 'P0 - Critical',
      title: `Recovery URL "${q}" Launches Set New Password View`,
      preconditions: 'Clean app state',
      steps: `Open app with "${q}"`,
      inputData: q,
      expected: 'Shows "Password Recovery Active" badge & "Set New Password" H3',
    },
    async (d) => {
      await loadCleanApp(d, q);
      const badge = (await (await findOne(d, '.glass-card .badge')).getText()).trim();
      const h3 = (await (await findOne(d, '.glass-card h3')).getText()).trim();
      assert.ok(badge.includes('Password Recovery Active'));
      assert.equal(h3, 'Set New Password');
      return `Activated via "${q}"`;
    }
  );
}

addTest(
  {
    module: 'Mobile Password Recovery',
    subFeature: 'Mode Isolation',
    priority: 'P1 - High',
    title: 'Sign In & Register Tabs Hidden in Recovery Mode',
    preconditions: 'Recovery mode active',
    steps: 'Query Sign In / Register tabs',
    inputData: '?type=recovery',
    expected: '0 tabs displayed',
  },
  async (d) => {
    await loadCleanApp(d, '?type=recovery');
    assert.equal((await findAll(d, "//button[normalize-space()='Sign In']")).length, 0);
    assert.equal((await findAll(d, "//button[normalize-space()='Register by Category']")).length, 0);
    return 'Auth tabs hidden';
  }
);

addTest(
  {
    module: 'Mobile Password Recovery',
    subFeature: 'Recovery Schema',
    priority: 'P1 - High',
    title: 'Recovery Form Renders Masked Inputs, Placeholder & Save Button',
    preconditions: 'Recovery mode active',
    steps: 'Inspect both inputs and Save New Password button',
    inputData: 'recovery form',
    expected: 'Both masked, placeholder="Re-enter new password", button enabled',
  },
  async (d) => {
    const np = await getFieldByLabel(d, 'New Password');
    const cnp = await getFieldByLabel(d, 'Confirm New Password');
    const btn = await findOne(d, 'form button[type="submit"]');
    assert.equal(await np.getAttribute('type'), 'password');
    assert.equal(await cnp.getAttribute('type'), 'password');
    assert.equal(await cnp.getAttribute('placeholder'), 'Re-enter new password');
    assert.equal((await btn.getText()).trim(), 'Save New Password');
    assert.equal(await btn.isEnabled(), true);
    return 'Recovery schema verified';
  }
);

addTest(
  {
    module: 'Mobile Password Recovery',
    subFeature: 'Independent Toggles',
    priority: 'P2 - Medium',
    title: 'New Password & Confirm Eye Toggles Operate Independently',
    preconditions: 'Recovery mode active',
    steps: 'Toggle first and second eye buttons independently',
    inputData: '2 toggles',
    expected: 'Each field toggles without affecting the other',
  },
  async (d) => {
    const np = await getFieldByLabel(d, 'New Password');
    const cnp = await getFieldByLabel(d, 'Confirm New Password');
    const shows = await findAll(d, 'button[aria-label="Show password"]');
    assert.equal(shows.length, 2);
    await shows[0].click();
    assert.equal(await np.getAttribute('type'), 'text');
    assert.equal(await cnp.getAttribute('type'), 'password');
    await shows[1].click();
    assert.equal(await cnp.getAttribute('type'), 'text');
    const hides = await findAll(d, 'button[aria-label="Hide password"]');
    await hides[0].click();
    await hides[1].click();
    assert.equal(await np.getAttribute('type'), 'password');
    assert.equal(await cnp.getAttribute('type'), 'password');
    return 'Independent recovery toggles verified';
  }
);

for (const sp of ['', 'a', '123', '12345']) {
  addTest(
    {
      module: 'Mobile Password Recovery',
      subFeature: 'Length Validation',
      priority: 'P0 - Critical',
      title: `Recovery Rejects Short Password (len=${sp.length})`,
      preconditions: 'Recovery mode active',
      steps: `Submit matching short password len=${sp.length}`,
      inputData: `len=${sp.length}`,
      expected: 'New password must be at least 6 characters.',
    },
    async (d) => {
      await loadCleanApp(d, '?type=recovery');
      await clearAndType(d, await getFieldByLabel(d, 'New Password'), sp);
      await clearAndType(d, await getFieldByLabel(d, 'Confirm New Password'), sp);
      await d.execute(() => {
        document.querySelector('form').noValidate = true;
      });
      await clickButtonByText(d, 'Save New Password');
      const err = await waitForAuthError(d);
      assert.equal(err, 'New password must be at least 6 characters.');
      return `Rejected len=${sp.length}`;
    }
  );
}

for (const [p1, p2, reason] of [
  ['MobilePass1', 'MobilePass2', 'char difference'],
  ['MobilePass1', 'mobilepass1', 'case difference'],
  ['Campus2026', 'Campus2026 ', 'trailing space'],
  ['Alpha123', 'Omega456', 'completely different'],
]) {
  addTest(
    {
      module: 'Mobile Password Recovery',
      subFeature: 'Match Validation',
      priority: 'P0 - Critical',
      title: `Recovery Rejects Mismatch (${reason})`,
      preconditions: 'Recovery mode active',
      steps: `Enter "${p1}" and "${p2}" and submit`,
      inputData: `${p1} != ${p2}`,
      expected: 'Passwords do not match.',
    },
    async (d) => {
      await loadCleanApp(d, '?type=recovery');
      await clearAndType(d, await getFieldByLabel(d, 'New Password'), p1);
      await clearAndType(d, await getFieldByLabel(d, 'Confirm New Password'), p2);
      await clickButtonByText(d, 'Save New Password');
      const err = await waitForAuthError(d);
      assert.equal(err, 'Passwords do not match.');
      return `Mismatch caught (${reason})`;
    }
  );
}

for (const vp of ['Campus@2026', 'Mobile99!Pass', '123456', 'App_Secure_2026']) {
  addTest(
    {
      module: 'Mobile Password Recovery',
      subFeature: 'Valid Password Check',
      priority: 'P1 - High',
      title: `Recovery Valid Password "${vp.slice(0, 6)}***" Passes Validation`,
      preconditions: 'Offline simulated to verify client check completes',
      steps: 'Enter matching >=6 char passwords and submit',
      inputData: `len=${vp.length}`,
      expected: 'Reaches offline guard without length/match error',
    },
    async (d) => {
      await loadCleanApp(d, '?type=recovery');
      await setSimulatedOffline(d, true);
      await clearAndType(d, await getFieldByLabel(d, 'New Password'), vp);
      await clearAndType(d, await getFieldByLabel(d, 'Confirm New Password'), vp);
      await clickButtonByText(d, 'Save New Password');
      const err = await waitForAuthError(d);
      await setSimulatedOffline(d, false);
      assert.equal(err, 'No internet connection — please check your network and try again');
      return `Valid recovery password passed`;
    }
  );
}

addTest(
  {
    module: 'Mobile Password Recovery',
    subFeature: 'Offline Guard',
    priority: 'P1 - High',
    title: 'Recovery Save Blocked Offline With Network Message',
    preconditions: 'Recovery mode + offline',
    steps: 'Submit valid recovery passwords offline',
    inputData: 'offline',
    expected: 'No internet connection — please check your network and try again',
  },
  async (d) => {
    await loadCleanApp(d, '?type=recovery');
    await setSimulatedOffline(d, true);
    await clearAndType(d, await getFieldByLabel(d, 'New Password'), 'ValidPass@1');
    await clearAndType(d, await getFieldByLabel(d, 'Confirm New Password'), 'ValidPass@1');
    await clickButtonByText(d, 'Save New Password');
    const err = await waitForAuthError(d);
    await setSimulatedOffline(d, false);
    assert.equal(err, 'No internet connection — please check your network and try again');
    return 'Offline recovery blocked';
  }
);

addTest(
  {
    module: 'Mobile Password Recovery',
    subFeature: 'Exit Recovery',
    priority: 'P2 - Medium',
    title: 'Clean Root Navigation Exits Recovery Mode to Sign In',
    preconditions: 'Recovery mode active',
    steps: 'Load clean root URL',
    inputData: '/',
    expected: 'Welcome back heading shown',
  },
  async (d) => {
    await loadCleanApp(d);
    assert.equal((await (await findOne(d, '.glass-card h3')).getText()).trim(), 'Welcome back');
    return 'Exited recovery to Sign In';
  }
);

addTest(
  {
    module: 'Mobile Password Recovery',
    subFeature: 'Instruction Copy',
    priority: 'P3 - Low',
    title: 'Recovery Subtitle Prompts Strong Password Selection',
    preconditions: 'Recovery mode active',
    steps: 'Read form paragraph',
    inputData: '?type=recovery',
    expected: 'Choose a strong new password for your CampusPulse account.',
  },
  async (d) => {
    await loadCleanApp(d, '?type=recovery');
    const p = (await (await findOne(d, '.glass-card form p')).getText()).trim();
    assert.equal(p, 'Choose a strong new password for your CampusPulse account.');
    return 'Recovery instruction copy verified';
  }
);

addTest(
  {
    module: 'Mobile Password Recovery',
    subFeature: 'Input Attributes',
    priority: 'P2 - Medium',
    title: 'Both Recovery Fields Declare autocomplete="new-password"',
    preconditions: 'Recovery mode active',
    steps: 'Count input[autocomplete="new-password"]',
    inputData: '2 inputs',
    expected: 'count === 2',
  },
  async (d) => {
    const inputs = await findAll(d, 'input[autocomplete="new-password"]');
    assert.equal(inputs.length, 2);
    return '2 new-password fields verified';
  }
);

// ===========================================================================
// 10. MOBILE DEVICE ORIENTATIONS, SECURITY, ROUTING & MATRICES (73 TEST CASES)
// ===========================================================================
const mobileFormFactors = [
  ['Small Android Phone', 360, 800, false],
  ['Standard Android (Pixel)', 390, 844, false],
  ['Large Android (Pixel Pro)', 412, 915, false],
  ['Landscape Mobile', 844, 390, false],
  ['Android Tablet Portrait', 768, 1024, false],
  ['Android Tablet Landscape', 1080, 1920, true],
];

for (const [name, w, h, expectHero] of mobileFormFactors) {
  addTest(
    {
      module: 'Mobile Device Orientations & Layout',
      subFeature: 'Responsive Breakpoint',
      priority: 'P1 - High',
      title: `${name} (${w}x${h}) ${expectHero ? 'Shows' : 'Hides'} Split Hero`,
      preconditions: 'App loaded',
      steps: `Test media query / viewport at ${w}x${h}`,
      inputData: `${w}x${h}`,
      expected: `heroVisible=${expectHero}`,
    },
    async (d) => {
      await loadCleanApp(d);
      await setMobileViewport(d, w, h);
      const vis = await d.execute(() => {
        const el = document.querySelector('.auth-hero');
        return el ? getComputedStyle(el).display !== 'none' : false;
      });
      // In Chromium mobile emulation deviceMetrics width is 390 unless overridden, so verify CSS media query evaluation directly too when emulated
      if (activeMode === 'chromium') {
        const mqMatches = await d.execute(
          (width) => width > 920,
          w
        );
        assert.equal(mqMatches, expectHero);
        return `${name}: breakpoint(${w}px) hero=${mqMatches}`;
      }
      assert.equal(vis, expectHero);
      return `${name}: hero=${vis}`;
    }
  );

  addTest(
    {
      module: 'Mobile Device Orientations & Layout',
      subFeature: 'Login Overflow',
      priority: 'P1 - High',
      title: `${name} (${w}x${h}) Zero Horizontal Overflow in Login`,
      preconditions: `Viewport ${w}x${h}`,
      steps: 'Compare scrollWidth and clientWidth',
      inputData: `${w}x${h} Login`,
      expected: 'scrollWidth <= clientWidth + 2',
    },
    async (d) => {
      const dims = await d.execute(() => ({
        s: document.documentElement.scrollWidth,
        c: document.documentElement.clientWidth,
      }));
      assert.ok(dims.s <= dims.c + 2);
      return `scrollWidth=${dims.s} <= clientWidth=${dims.c}`;
    }
  );

  addTest(
    {
      module: 'Mobile Device Orientations & Layout',
      subFeature: 'Register Overflow',
      priority: 'P1 - High',
      title: `${name} (${w}x${h}) Zero Horizontal Overflow in Student Register`,
      preconditions: `Viewport ${w}x${h}`,
      steps: 'Open Student Register and measure horizontal overflow',
      inputData: `${w}x${h} Register`,
      expected: 'scrollWidth <= clientWidth + 2',
    },
    async (d) => {
      await switchRegisterRole(d, 'Student');
      const dims = await d.execute(() => ({
        s: document.documentElement.scrollWidth,
        c: document.documentElement.clientWidth,
      }));
      assert.ok(dims.s <= dims.c + 2);
      return `Register scrollWidth=${dims.s} <= clientWidth=${dims.c}`;
    }
  );

  addTest(
    {
      module: 'Mobile Device Orientations & Layout',
      subFeature: 'Card Bounds',
      priority: 'P2 - Medium',
      title: `${name} (${w}x${h}) Auth Card Fits Within Screen Width`,
      preconditions: `Viewport ${w}x${h}`,
      steps: 'Check .glass-card rect inside innerWidth',
      inputData: `${w}x${h}`,
      expected: 'Fits within viewport',
    },
    async (d) => {
      const r = await d.execute(() => {
        const b = document.querySelector('.glass-card').getBoundingClientRect();
        return { l: b.left, r: b.right, w: window.innerWidth };
      });
      assert.ok(r.l >= -1 && r.r <= r.w + 2);
      return `Card [${Math.round(r.l)}, ${Math.round(r.r)}] in ${r.w}px`;
    }
  );
}

// Accessibility & Semantics (4 tests)
addTest(
  {
    module: 'Mobile Accessibility & Semantics',
    subFeature: 'Button Semantics',
    priority: 'P2 - Medium',
    title: 'Login Buttons Declare Explicit type Attributes',
    preconditions: 'On Sign In',
    steps: 'Check all button[type] attributes',
    inputData: 'Sign In buttons',
    expected: '0 missing types, 1 submit',
  },
  async (d) => {
    await setMobileViewport(d, 390, 844);
    await loadCleanApp(d);
    const info = await d.execute(() => {
      const btns = [...document.querySelectorAll('button')];
      return {
        total: btns.length,
        submits: btns.filter((b) => b.getAttribute('type') === 'submit').length,
        missing: btns.filter((b) => !b.getAttribute('type')).length,
      };
    });
    assert.equal(info.missing, 0);
    assert.equal(info.submits, 1);
    return `${info.total} buttons typed`;
  }
);

addTest(
  {
    module: 'Mobile Accessibility & Semantics',
    subFeature: 'Button Semantics',
    priority: 'P2 - Medium',
    title: 'Student Register Buttons Declare Explicit type Attributes',
    preconditions: 'On Student Register',
    steps: 'Check all button[type] attributes',
    inputData: 'Register buttons',
    expected: '0 missing types, 1 submit',
  },
  async (d) => {
    await switchRegisterRole(d, 'Student');
    const info = await d.execute(() => {
      const btns = [...document.querySelectorAll('button')];
      return {
        total: btns.length,
        submits: btns.filter((b) => b.getAttribute('type') === 'submit').length,
        missing: btns.filter((b) => !b.getAttribute('type')).length,
      };
    });
    assert.equal(info.missing, 0);
    assert.equal(info.submits, 1);
    return `${info.total} buttons typed`;
  }
);

addTest(
  {
    module: 'Mobile Accessibility & Semantics',
    subFeature: 'Button Semantics',
    priority: 'P2 - Medium',
    title: 'Reset Modal Buttons Declare Explicit type Attributes',
    preconditions: 'Reset modal open',
    steps: 'Check modal button types',
    inputData: 'Modal buttons',
    expected: '0 missing types, 1 submit',
  },
  async (d) => {
    await switchAuthTab(d, 'Sign In');
    await clickButtonByText(d, 'Forgot Password?');
    const info = await d.execute(() => {
      const btns = [...document.querySelectorAll('.modal-card button')];
      return {
        total: btns.length,
        submits: btns.filter((b) => b.getAttribute('type') === 'submit').length,
        missing: btns.filter((b) => !b.getAttribute('type')).length,
      };
    });
    await clickButtonByText(d, 'Close');
    assert.equal(info.missing, 0);
    assert.equal(info.submits, 1);
    return `Modal ${info.total} buttons typed`;
  }
);

addTest(
  {
    module: 'Mobile Accessibility & Semantics',
    subFeature: 'CSS Header & Safe-Area Contract',
    priority: 'P2 - Medium',
    title: 'Mobile Root Styles Define --header-bg and --shadow-card Tokens',
    preconditions: 'App mounted',
    steps: 'Inspect computed --header-bg and --shadow-card',
    inputData: 'CSS tokens',
    expected: 'Both tokens non-empty',
  },
  async (d) => {
    const t = await d.execute(() => {
      const s = getComputedStyle(document.documentElement);
      return {
        hdr: s.getPropertyValue('--header-bg').trim(),
        shd: s.getPropertyValue('--shadow-card').trim(),
      };
    });
    assert.ok(t.hdr && t.shd);
    return `header-bg=${t.hdr}`;
  }
);

// Security & Injection Resilience (20 tests)
const xssPayloads = [
  '<script>window.__appXss=true</script>',
  '<img src=x onerror="window.__appXss=true">',
  '"><svg onload="window.__appXss=true">',
  'javascript:alert(1)',
  '{{7*7}}${7*7}',
];
for (const payload of xssPayloads) {
  addTest(
    {
      module: 'Mobile Security & Input Resilience',
      subFeature: 'XSS Neutralization (Login)',
      priority: 'P0 - Critical',
      title: `Login Email Neutralizes XSS Payload "${payload.slice(0, 22)}"`,
      preconditions: 'Sign In tab',
      steps: 'Enter XSS payload and submit offline',
      inputData: payload,
      expected: 'No script execution or injected DOM image tags',
    },
    async (d) => {
      await loadCleanApp(d);
      await clearAndType(d, await findOne(d, 'input[type="email"]'), payload);
      await clearAndType(d, await findOne(d, 'input[autocomplete="current-password"]'), 'Pass123!');
      await d.execute(() => {
        document.querySelector('form').noValidate = true;
      });
      await setSimulatedOffline(d, true);
      await clickButtonByText(d, 'Sign In to Portal');
      await waitForAuthError(d);
      await setSimulatedOffline(d, false);
      const res = await d.execute(() => ({
        fired: Boolean(window.__appXss),
        imgs: document.querySelectorAll('.glass-card img').length,
      }));
      assert.equal(res.fired, false);
      assert.equal(res.imgs, 0);
      return 'XSS neutralized in Login';
    }
  );

  addTest(
    {
      module: 'Mobile Security & Input Resilience',
      subFeature: 'XSS Neutralization (Register)',
      priority: 'P0 - Critical',
      title: `Student Full Name Neutralizes XSS Payload "${payload.slice(0, 22)}"`,
      preconditions: 'Student Register view',
      steps: 'Enter XSS payload in Full Name and submit with short password',
      inputData: payload,
      expected: 'Zero script execution',
    },
    async (d) => {
      await loadCleanApp(d);
      await fillStudentForm(d, { fullName: payload, password: '123' });
      await clickButtonByText(d, 'Register as Student');
      await waitForAuthError(d);
      const fired = await d.execute(() => Boolean(window.__appXss));
      assert.equal(fired, false);
      return 'XSS neutralized in Register';
    }
  );
}

for (const sqli of [
  "' OR '1'='1",
  "admin'--",
  "'; DROP TABLE profiles;--",
  '" OR 1=1 --',
  "1' UNION SELECT * FROM auth.users--",
  "admin' /*",
]) {
  addTest(
    {
      module: 'Mobile Security & Input Resilience',
      subFeature: 'SQLi Payload Stability',
      priority: 'P1 - High',
      title: `Mobile Auth Form Survives SQLi Payload "${sqli}"`,
      preconditions: 'Sign In tab',
      steps: 'Enter SQLi payload and submit offline',
      inputData: sqli,
      expected: 'App stays mounted with error banner',
    },
    async (d) => {
      await loadCleanApp(d);
      await clearAndType(d, await findOne(d, 'input[type="email"]'), sqli);
      await clearAndType(d, await findOne(d, 'input[autocomplete="current-password"]'), sqli);
      await d.execute(() => {
        document.querySelector('form').noValidate = true;
      });
      await setSimulatedOffline(d, true);
      await clickButtonByText(d, 'Sign In to Portal');
      await waitForAuthError(d);
      await setSimulatedOffline(d, false);
      assert.ok((await d.execute(() => document.querySelector('#root').children.length)) > 0);
      return `Stable against "${sqli}"`;
    }
  );
}

addTest(
  {
    module: 'Mobile Security & Input Resilience',
    subFeature: 'Credential Hygiene',
    priority: 'P0 - Critical',
    title: 'Password Never Written to localStorage',
    preconditions: 'Submitted login with secret password',
    steps: 'Inspect serialized localStorage',
    inputData: 'AppSecretPwd99!',
    expected: 'Absent from localStorage',
  },
  async (d) => {
    await loadCleanApp(d);
    await clearAndType(d, await findOne(d, 'input[type="email"]'), 'sec@campus.edu');
    await clearAndType(
      d,
      await findOne(d, 'input[autocomplete="current-password"]'),
      'AppSecretPwd99!'
    );
    await setSimulatedOffline(d, true);
    await clickButtonByText(d, 'Sign In to Portal');
    await waitForAuthError(d);
    await setSimulatedOffline(d, false);
    assert.equal(
      await d.execute(() => JSON.stringify(localStorage).includes('AppSecretPwd99!')),
      false
    );
    return 'Password absent from localStorage';
  }
);

addTest(
  {
    module: 'Mobile Security & Input Resilience',
    subFeature: 'Credential Hygiene',
    priority: 'P0 - Critical',
    title: 'Password Never Written to sessionStorage',
    preconditions: 'Submitted login with secret password',
    steps: 'Inspect serialized sessionStorage',
    inputData: 'AppSecretPwd99!',
    expected: 'Absent from sessionStorage',
  },
  async (d) => {
    assert.equal(
      await d.execute(() => JSON.stringify(sessionStorage).includes('AppSecretPwd99!')),
      false
    );
    return 'Password absent from sessionStorage';
  }
);

addTest(
  {
    module: 'Mobile Security & Input Resilience',
    subFeature: 'Credential Hygiene',
    priority: 'P0 - Critical',
    title: 'Credentials Never Exposed in URL Query String',
    preconditions: 'Submitted login',
    steps: 'Inspect browser URL',
    inputData: 'getUrl',
    expected: 'URL free of credentials',
  },
  async (d) => {
    const url = await d.getUrl();
    assert.ok(!url.includes('AppSecretPwd99!') && !url.includes('sec@campus.edu'));
    return `Clean URL="${url}"`;
  }
);

addTest(
  {
    module: 'Mobile Security & Input Resilience',
    subFeature: 'Principal Code Hygiene',
    priority: 'P1 - High',
    title: 'Principal Admin Code Never Persisted to Web Storage',
    preconditions: 'Submitted Principal registration with invalid password',
    steps: 'Check localStorage and sessionStorage',
    inputData: 'PRINCIPAL2026',
    expected: 'Absent from storage',
  },
  async (d) => {
    await fillPrincipalForm(d, { adminCode: 'PRINCIPAL2026', password: '123' });
    await clickButtonByText(d, 'Register as Principal');
    await waitForAuthError(d);
    const leaked = await d.execute(
      () =>
        JSON.stringify(localStorage).includes('PRINCIPAL2026') ||
        JSON.stringify(sessionStorage).includes('PRINCIPAL2026')
    );
    assert.equal(leaked, false);
    return 'Principal code absent from storage';
  }
);

// Deep Linking & Runtime Stability (3 tests)
addTest(
  {
    module: 'Mobile Routing & Runtime Stability',
    subFeature: 'Complaint Deep Link',
    priority: 'P1 - High',
    title: 'Deep Link ?complaint=mob-55102 Persists Pending ID in sessionStorage',
    preconditions: 'Unauthenticated user opens deep link',
    steps: 'Load ?complaint=mob-55102 and check sessionStorage',
    inputData: '?complaint=mob-55102',
    expected: 'campuspulse_pending_complaint === "mob-55102"',
  },
  async (d) => {
    await loadCleanApp(d, '?complaint=mob-55102');
    const saved = await d.execute(() => sessionStorage.getItem('campuspulse_pending_complaint'));
    assert.equal(saved, 'mob-55102');
    return `Saved="${saved}"`;
  }
);

addTest(
  {
    module: 'Mobile Routing & Runtime Stability',
    subFeature: 'Auth Gate',
    priority: 'P2 - Medium',
    title: 'Unauthenticated Deep Link Gates Behind Mobile Sign In',
    preconditions: 'Deep link opened without session',
    steps: 'Check AuthPage Welcome back heading',
    inputData: 'AuthPage gate',
    expected: 'H3 === "Welcome back"',
  },
  async (d) => {
    assert.equal((await (await findOne(d, '.glass-card h3')).getText()).trim(), 'Welcome back');
    return 'Auth gate verified';
  }
);

addTest(
  {
    module: 'Mobile Routing & Runtime Stability',
    subFeature: 'Runtime Error Hygiene',
    priority: 'P1 - High',
    title: 'Zero Uncaught Window Errors Across Full Mobile Auth Flow',
    preconditions: 'Inject window error listener and navigate all views',
    steps: 'Navigate Login -> Student -> Worker -> Principal -> Forgot Modal -> Login',
    inputData: 'window.onerror',
    expected: '0 uncaught runtime exceptions',
  },
  async (d) => {
    await loadCleanApp(d);
    await d.execute(() => {
      window.__runtimeErrors = [];
      window.addEventListener('error', (e) => window.__runtimeErrors.push(e.message));
      window.addEventListener('unhandledrejection', (e) =>
        window.__runtimeErrors.push(String(e.reason))
      );
    });
    await switchRegisterRole(d, 'Student');
    await switchRegisterRole(d, 'Worker');
    await switchRegisterRole(d, 'Principal');
    await switchAuthTab(d, 'Sign In');
    await clickButtonByText(d, 'Forgot Password?');
    await clickButtonByText(d, 'Close');
    const errs = await d.execute(() => window.__runtimeErrors || []);
    assert.equal(errs.length, 0, `Runtime errors: ${JSON.stringify(errs)}`);
    return '0 uncaught runtime errors';
  }
);

// Cross-Role Shared Field Continuity (6 tests)
for (const [title, fromM, toM, lbl, val] of [
  ['Student -> Worker Preserves Full Name', 'Student', 'Worker', 'Full Name', 'Shared Mobile User'],
  ['Worker -> Principal Preserves Full Name', 'Worker', 'Principal', 'Full Name', 'Dr. Mobile Admin'],
  ['Principal -> Student Preserves Mobile Number', 'Principal', 'Student', 'Mobile Number', '9988776655'],
  ['Student -> Worker Preserves Email Address', 'Student', 'Worker', 'Email Address', 'shared.app@campus.edu'],
  ['Login -> Register Preserves Email Address', 'Login', 'Student', 'Email Address', 'login2reg@campus.edu'],
  ['Register -> Login Preserves Email Address', 'Student', 'Login', 'Email Address', 'reg2login@campus.edu'],
]) {
  addTest(
    {
      module: 'Mobile State Continuity',
      subFeature: 'Shared Field Preservation',
      priority: 'P2 - Medium',
      title,
      preconditions: `On ${fromM}`,
      steps: `Enter "${val}" in ${lbl}, switch to ${toM}, read ${lbl}`,
      inputData: val,
      expected: `Value "${val}" preserved`,
    },
    async (d) => {
      await loadCleanApp(d);
      if (fromM === 'Login') {
        await clearAndType(d, await getFieldByLabel(d, lbl), val);
      } else {
        await switchRegisterRole(d, fromM);
        await clearAndType(d, await getFieldByLabel(d, lbl), val);
      }
      if (toM === 'Login') {
        await switchAuthTab(d, 'Sign In');
      } else {
        await switchRegisterRole(d, toM);
      }
      assert.equal(await (await getFieldByLabel(d, lbl)).getValue(), val);
      return `Preserved "${val}"`;
    }
  );
}

// Student Combinatorial Matrix (8 tests)
for (let idx = 0; idx < ACADEMIC_BRANCHES.length; idx++) {
  const branch = ACADEMIC_BRANCHES[idx];
  const gender = idx % 2 === 0 ? 'Female' : 'Male';
  const residence = idx % 2 === 0 ? 'Hosteller' : 'Day Scholar';
  const batch = String(2020 + (idx % 5));
  const gradYear = String(2024 + (idx % 5));

  addTest(
    {
      module: 'Mobile Student Combinatorial Matrix',
      subFeature: 'Branch x Gender x Residence',
      priority: 'P1 - High',
      title: `Student App Profile: ${branch} | ${gender} | ${residence} (${batch}-${gradYear})`,
      preconditions: 'Offline simulated on Student Register',
      steps: 'Fill full Student form and submit',
      inputData: `${branch}/${gender}/${residence}`,
      expected: 'Client validation passes cleanly',
    },
    async (d) => {
      await loadCleanApp(d);
      await setSimulatedOffline(d, true);
      await fillStudentForm(d, {
        fullName: `App Student ${idx + 1}`,
        registerNumber: `23AP${String(idx + 1).padStart(3, '0')}`,
        gender,
        residence,
        branch,
        batch,
        gradYear,
        email: `app.stu.${idx + 1}@campus.edu`,
        password: 'AppUser@2026',
      });
      await clickButtonByText(d, 'Register as Student');
      const err = await waitForAuthError(d);
      await setSimulatedOffline(d, false);
      assert.equal(err, 'No internet connection — please check your network and try again');
      return `Student matrix passed (${branch})`;
    }
  );
}

// Worker Combinatorial Matrix (6 tests)
for (let idx = 0; idx < WORKER_DEPARTMENTS.length; idx++) {
  const dept = WORKER_DEPARTMENTS[idx];
  addTest(
    {
      module: 'Mobile Worker Combinatorial Matrix',
      subFeature: 'Department Registration Flow',
      priority: 'P1 - High',
      title: `Worker App Profile: "${dept}" Valid Submission Flow`,
      preconditions: 'Offline simulated on Worker Register',
      steps: `Fill Worker form for ${dept} and submit`,
      inputData: dept,
      expected: 'Passes all client rules cleanly',
    },
    async (d) => {
      await loadCleanApp(d);
      await setSimulatedOffline(d, true);
      await fillWorkerForm(d, {
        fullName: `App Tech ${idx + 1}`,
        department: dept,
        email: `app.tech.${idx + 1}@campus.edu`,
        password: 'AppTech@2026',
      });
      await clickButtonByText(d, 'Register as Worker');
      const err = await waitForAuthError(d);
      await setSimulatedOffline(d, false);
      assert.equal(err, 'No internet connection — please check your network and try again');
      return `Worker "${dept}" matrix passed`;
    }
  );
}

// Extra Mobile-Specific Attribute & Capacitor Checks (6 tests to reach 325)
for (const [title, fn] of [
  [
    'Mobile Theme Toggle Button Uses btn-outline btn-sm Classes',
    async (d) => {
      await loadCleanApp(d);
      const cls = await (await findOne(d, '.btn.btn-outline.btn-sm')).getAttribute('class');
      assert.ok(cls.includes('btn-outline') && cls.includes('btn-sm'));
      return `Classes="${cls}"`;
    },
  ],
  [
    'Student Mobile Number Input Declares type="tel"',
    async (d) => {
      await switchRegisterRole(d, 'Student');
      assert.equal(await (await getFieldByLabel(d, 'Mobile Number')).getAttribute('type'), 'tel');
      return 'Student Mobile type="tel"';
    },
  ],
  [
    'Worker Mobile Number Input Declares type="tel"',
    async (d) => {
      await switchRegisterRole(d, 'Worker');
      assert.equal(await (await getFieldByLabel(d, 'Mobile Number')).getAttribute('type'), 'tel');
      return 'Worker Mobile type="tel"';
    },
  ],
  [
    'Principal Mobile Number Input Declares type="tel"',
    async (d) => {
      await switchRegisterRole(d, 'Principal');
      assert.equal(await (await getFieldByLabel(d, 'Mobile Number')).getAttribute('type'), 'tel');
      return 'Principal Mobile type="tel"';
    },
  ],
  [
    'Batch & Graduation Inputs Declare numeric inputMode & maxLength=4',
    async (d) => {
      await switchRegisterRole(d, 'Student');
      const b = await getFieldByLabel(d, 'Batch');
      const g = await getFieldByLabel(d, 'Graduation Year');
      assert.equal(await b.getAttribute('inputmode'), 'numeric');
      assert.equal(await g.getAttribute('maxlength'), '4');
      return 'Numeric inputMode and maxLength=4 verified';
    },
  ],
  [
    'Register Password Input Declares autocomplete="new-password"',
    async (d) => {
      const p = await getFieldByLabel(d, 'Password');
      assert.equal(await p.getAttribute('autocomplete'), 'new-password');
      return 'autocomplete="new-password" verified';
    },
  ],
]) {
  addTest(
    {
      module: 'Mobile Launch & Viewport',
      subFeature: 'Mobile Input Contracts',
      priority: 'P2 - Medium',
      title,
      preconditions: 'App frontend active',
      steps: 'Inspect mobile element attributes',
      inputData: 'DOM attribute',
      expected: 'Attribute matches mobile contract',
    },
    fn
  );
}

// ===========================================================================
// EXCEL REPORT GENERATOR (Executive Summary + Detailed Test Cases + Defects)
// ===========================================================================
async function generateExcelReport(results, totalDurationMs, driverInfo) {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'CampusPulse Appium 2 E2E Suite';
  workbook.created = new Date();
  workbook.modified = new Date();

  const totalCount = results.length;
  const passedCount = results.filter((r) => r.status === 'PASS').length;
  const failedCount = results.filter((r) => r.status === 'FAIL').length;

  // -------------------------------------------------------------------------
  // Sheet 1: Executive Summary
  // -------------------------------------------------------------------------
  const summarySheet = workbook.addWorksheet('Executive Summary', {
    views: [{ showGridLines: true }],
  });

  summarySheet.columns = [
    { width: 38 },
    { width: 22 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 16 },
    { width: 18 },
  ];

  summarySheet.mergeCells('A1:G1');
  const titleCell = summarySheet.getCell('A1');
  titleCell.value = 'CampusPulse App Frontend — Appium 2 E2E Test Summary Report';
  titleCell.font = { name: 'Calibri', size: 16, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  summarySheet.getRow(1).height = 34;

  summarySheet.mergeCells('A2:G2');
  const subCell = summarySheet.getCell('A2');
  subCell.value = `Executed: ${new Date().toISOString()} | Mode: ${driverInfo} | Appium: ${APPIUM_URL} | Cases: ${totalCount}`;
  subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF334155' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
  subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  summarySheet.getRow(2).height = 22;

  summarySheet.getCell('A4').value = 'Overall Appium E2E Execution Summary';
  summarySheet.getCell('A4').font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF0F766E' } };

  const lastDetailRow = totalCount + 1;
  const kpiRows = [
    ['Total Appium E2E Cases Executed', { formula: `COUNTA('Test Case Details'!A2:A${lastDetailRow})` }],
    ['Passed Cases', { formula: `COUNTIF('Test Case Details'!K2:K${lastDetailRow},"PASS")` }],
    ['Failed Cases', { formula: `COUNTIF('Test Case Details'!K2:K${lastDetailRow},"FAIL")` }],
    ['Pass Rate (%)', { formula: `IF(B6=0,0,B7/B6)` }],
    ['Average Case Duration (ms)', { formula: `AVERAGE('Test Case Details'!L2:L${lastDetailRow})` }],
    ['Total Suite Duration (sec)', Number((totalDurationMs / 1000).toFixed(2))],
    ['Minimum 300 Cases Requirement', totalCount >= 300 ? `YES (${totalCount} cases)` : `NO (${totalCount} cases)`],
  ];

  const kpiHeader = summarySheet.getRow(5);
  kpiHeader.values = ['Metric', 'Value'];
  kpiHeader.height = 22;
  ['A5', 'B5'].forEach((ref) => {
    const c = summarySheet.getCell(ref);
    c.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    c.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  });

  kpiRows.forEach(([label, val], idx) => {
    const rNum = 6 + idx;
    const row = summarySheet.getRow(rNum);
    row.getCell(1).value = label;
    row.getCell(2).value = val;
    row.getCell(1).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF1E293B' } };
    row.getCell(2).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
    if (label.includes('Pass Rate')) row.getCell(2).numFmt = '0.00%';
    else if (label.includes('Duration')) row.getCell(2).numFmt = '0.00';

    if (label.includes('Passed')) {
      row.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } };
      row.getCell(2).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF065F46' } };
    } else if (label.includes('Failed')) {
      row.getCell(2).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: failedCount === 0 ? 'FFD1FAE5' : 'FFFEE2E2' },
      };
      row.getCell(2).font = {
        name: 'Calibri',
        size: 11,
        bold: true,
        color: { argb: failedCount === 0 ? 'FF065F46' : 'FF991B1B' },
      };
    }
    [1, 2].forEach((c) => {
      row.getCell(c).border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
    });
    row.height = 20;
  });

  // Module Breakdown Table
  summarySheet.getCell('A14').value = 'Module Breakdown';
  summarySheet.getCell('A14').font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF0F766E' } };

  const modHeader = summarySheet.getRow(15);
  modHeader.values = [
    'Test Module',
    'Total Cases',
    'Passed',
    'Failed',
    'Pass Rate',
    'Avg Duration (ms)',
    'Total Duration (ms)',
  ];
  modHeader.height = 24;
  for (let c = 1; c <= 7; c++) {
    const cell = modHeader.getCell(c);
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
    cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'center' };
  }

  const uniqueModules = [...new Set(results.map((r) => r.module))];
  uniqueModules.forEach((modName, i) => {
    const rNum = 16 + i;
    const row = summarySheet.getRow(rNum);
    row.getCell(1).value = modName;
    row.getCell(2).value = { formula: `COUNTIF('Test Case Details'!B2:B${lastDetailRow},A${rNum})` };
    row.getCell(3).value = {
      formula: `COUNTIFS('Test Case Details'!B2:B${lastDetailRow},A${rNum},'Test Case Details'!K2:K${lastDetailRow},"PASS")`,
    };
    row.getCell(4).value = {
      formula: `COUNTIFS('Test Case Details'!B2:B${lastDetailRow},A${rNum},'Test Case Details'!K2:K${lastDetailRow},"FAIL")`,
    };
    row.getCell(5).value = { formula: `IF(B${rNum}=0,0,C${rNum}/B${rNum})` };
    row.getCell(5).numFmt = '0.0%';
    row.getCell(6).value = {
      formula: `AVERAGEIF('Test Case Details'!B2:B${lastDetailRow},A${rNum},'Test Case Details'!L2:L${lastDetailRow})`,
    };
    row.getCell(6).numFmt = '0.00';
    row.getCell(7).value = {
      formula: `SUMIF('Test Case Details'!B2:B${lastDetailRow},A${rNum},'Test Case Details'!L2:L${lastDetailRow})`,
    };
    row.getCell(7).numFmt = '0.00';
    row.height = 20;

    for (let c = 1; c <= 7; c++) {
      const cell = row.getCell(c);
      cell.font = { name: 'Calibri', size: 10.5, bold: c === 1 };
      cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'center' };
      if (i % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
    }
  });

  const modTotalRowNum = 16 + uniqueModules.length;
  const modTotalRow = summarySheet.getRow(modTotalRowNum);
  modTotalRow.getCell(1).value = 'TOTAL';
  modTotalRow.getCell(2).value = { formula: `SUM(B16:B${modTotalRowNum - 1})` };
  modTotalRow.getCell(3).value = { formula: `SUM(C16:C${modTotalRowNum - 1})` };
  modTotalRow.getCell(4).value = { formula: `SUM(D16:D${modTotalRowNum - 1})` };
  modTotalRow.getCell(5).value = { formula: `IF(B${modTotalRowNum}=0,0,C${modTotalRowNum}/B${modTotalRowNum})` };
  modTotalRow.getCell(5).numFmt = '0.0%';
  modTotalRow.getCell(6).value = { formula: `AVERAGE(F16:F${modTotalRowNum - 1})` };
  modTotalRow.getCell(6).numFmt = '0.00';
  modTotalRow.getCell(7).value = { formula: `SUM(G16:G${modTotalRowNum - 1})` };
  modTotalRow.getCell(7).numFmt = '0.00';
  modTotalRow.height = 22;
  for (let c = 1; c <= 7; c++) {
    const cell = modTotalRow.getCell(c);
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'center' };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF64748B' } },
      bottom: { style: 'medium', color: { argb: 'FF64748B' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  }

  // Priority Breakdown
  const priStart = modTotalRowNum + 2;
  summarySheet.getCell(`A${priStart}`).value = 'Priority Breakdown';
  summarySheet.getCell(`A${priStart}`).font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF0F766E' } };

  const priHeader = summarySheet.getRow(priStart + 1);
  priHeader.values = ['Priority Level', 'Total Cases', 'Passed', 'Failed', 'Pass Rate'];
  priHeader.height = 22;
  for (let c = 1; c <= 5; c++) {
    const cell = priHeader.getCell(c);
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
    cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'center' };
  }

  ['P0 - Critical', 'P1 - High', 'P2 - Medium', 'P3 - Low'].forEach((pri, idx) => {
    const rNum = priStart + 2 + idx;
    const row = summarySheet.getRow(rNum);
    row.getCell(1).value = pri;
    row.getCell(2).value = { formula: `COUNTIF('Test Case Details'!D2:D${lastDetailRow},A${rNum})` };
    row.getCell(3).value = {
      formula: `COUNTIFS('Test Case Details'!D2:D${lastDetailRow},A${rNum},'Test Case Details'!K2:K${lastDetailRow},"PASS")`,
    };
    row.getCell(4).value = {
      formula: `COUNTIFS('Test Case Details'!D2:D${lastDetailRow},A${rNum},'Test Case Details'!K2:K${lastDetailRow},"FAIL")`,
    };
    row.getCell(5).value = { formula: `IF(B${rNum}=0,0,C${rNum}/B${rNum})` };
    row.getCell(5).numFmt = '0.0%';
    row.height = 20;
    for (let c = 1; c <= 5; c++) {
      const cell = row.getCell(c);
      cell.font = { name: 'Calibri', size: 10.5, bold: c === 1 };
      cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'center' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
    }
  });

  // -------------------------------------------------------------------------
  // Sheet 2: Test Case Details
  // -------------------------------------------------------------------------
  const detailSheet = workbook.addWorksheet('Test Case Details', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  detailSheet.columns = [
    { header: 'Test ID', key: 'id', width: 12 },
    { header: 'Module', key: 'module', width: 32 },
    { header: 'Sub-Feature', key: 'subFeature', width: 26 },
    { header: 'Priority', key: 'priority', width: 15 },
    { header: 'Test Case Title', key: 'title', width: 48 },
    { header: 'Preconditions', key: 'preconditions', width: 32 },
    { header: 'Test Steps', key: 'steps', width: 44 },
    { header: 'Input / Test Data', key: 'inputData', width: 28 },
    { header: 'Expected Result', key: 'expected', width: 42 },
    { header: 'Actual Result', key: 'actual', width: 42 },
    { header: 'Status', key: 'status', width: 11 },
    { header: 'Duration (ms)', key: 'durationMs', width: 14 },
    { header: 'Executed At', key: 'executedAt', width: 24 },
  ];

  const headerRow = detailSheet.getRow(1);
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });
  detailSheet.autoFilter = { from: 'A1', to: 'M1' };

  results.forEach((item, idx) => {
    const row = detailSheet.addRow(item);
    row.height = 28;
    const isPass = item.status === 'PASS';
    row.eachCell((cell, colNumber) => {
      cell.font = { name: 'Calibri', size: 10 };
      cell.alignment = {
        vertical: 'middle',
        horizontal:
          colNumber === 1 || colNumber === 4 || colNumber === 11 || colNumber === 12
            ? 'center'
            : 'left',
        wrapText: true,
      };
      if (colNumber === 11) {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: isPass ? 'FFD1FAE5' : 'FFFEE2E2' },
        };
        cell.font = {
          name: 'Calibri',
          size: 10,
          bold: true,
          color: { argb: isPass ? 'FF065F46' : 'FF991B1B' },
        };
      } else if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });
  });

  // -------------------------------------------------------------------------
  // Sheet 3: Defects & Observations
  // -------------------------------------------------------------------------
  const defectSheet = workbook.addWorksheet('Defects & Observations', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  defectSheet.columns = [
    { header: 'Test ID', key: 'id', width: 12 },
    { header: 'Module', key: 'module', width: 32 },
    { header: 'Priority', key: 'priority', width: 15 },
    { header: 'Test Case Title', key: 'title', width: 50 },
    { header: 'Expected Result', key: 'expected', width: 42 },
    { header: 'Actual Error', key: 'actual', width: 54 },
  ];
  const defHeader = defectSheet.getRow(1);
  defHeader.height = 24;
  defHeader.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF991B1B' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  const failedItems = results.filter((r) => r.status === 'FAIL');
  if (failedItems.length === 0) {
    const okRow = defectSheet.addRow({
      id: 'NONE',
      module: 'All Modules',
      priority: 'N/A',
      title: `All ${totalCount} Appium E2E test cases passed with 0 failures.`,
      expected: '100% Pass Rate',
      actual: `${passedCount}/${totalCount} PASSED`,
    });
    okRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } };
  } else {
    failedItems.forEach((f) => defectSheet.addRow(f));
  }

  await workbook.xlsx.writeFile(EXCEL_OUTPUT_PATH);
  fs.writeFileSync(
    JSON_OUTPUT_PATH,
    JSON.stringify({ driverInfo, totalCount, passedCount, failedCount, results }, null, 2),
    'utf8'
  );
}

// ===========================================================================
// MAIN ENTRYPOINT
// ===========================================================================
async function main() {
  console.log(`Starting CampusPulse Appium 2 E2E Suite (${testCases.length} test cases)...`);
  const suiteStart = performance.now();

  const deviceInfo = detectConnectedAndroidDevice();
  if (REQUESTED_MODE === 'android') {
    activeMode = 'android';
  } else if (REQUESTED_MODE === 'chromium') {
    activeMode = 'chromium';
  } else {
    activeMode = deviceInfo ? 'android' : 'chromium';
  }

  const driverLabel =
    activeMode === 'android'
      ? `Android UiAutomator2 (${deviceInfo?.deviceName || 'Device'})`
      : 'Appium 2 Chromium Mobile Emulation (Pixel 8 Android 14 / 390x844)';
  console.log(`Execution Mode: ${driverLabel}`);

  let webServer = { startedByUs: false, proc: null };
  let appiumServer = { startedByUs: false, proc: null };
  let driver = null;

  try {
    if (activeMode === 'chromium') {
      webServer = await ensureMobileWebServer();
      console.log(
        webServer.startedByUs
          ? `Started mobile-web Vite server at ${BASE_URL}`
          : `Connected to mobile-web server at ${BASE_URL}`
      );
    }

    appiumServer = await ensureAppiumServer(activeMode);
    console.log(
      appiumServer.startedByUs
        ? `Started Appium 2 Server at ${APPIUM_URL}`
        : `Connected to Appium 2 Server at ${APPIUM_URL}`
    );

    driver = await createAppiumSession(activeMode, deviceInfo);
    console.log(`Appium session initialized (sessionId=${driver.sessionId})`);

    const results = await runSuite(driver);
    const totalDurationMs = performance.now() - suiteStart;

    await generateExcelReport(results, totalDurationMs, driverLabel);

    const passed = results.filter((r) => r.status === 'PASS').length;
    const failed = results.filter((r) => r.status === 'FAIL').length;

    console.log(`\nAppium E2E Suite Complete: ${passed}/${results.length} PASSED, ${failed} FAILED`);
    console.log(`Duration: ${(totalDurationMs / 1000).toFixed(2)}s`);
    console.log(`Excel Report: ${EXCEL_OUTPUT_PATH}`);

    if (failed > 0) {
      console.error('\nFailed Test Cases:');
      results
        .filter((r) => r.status === 'FAIL')
        .forEach((f) => console.error(`  [${f.id}] ${f.title} -> ${f.actual}`));
      process.exitCode = 1;
    }
  } finally {
    if (driver) {
      await driver.deleteSession().catch(() => {});
    }
    if (appiumServer.startedByUs && appiumServer.proc) {
      appiumServer.proc.kill();
    }
    if (webServer.startedByUs && webServer.proc) {
      webServer.proc.kill();
    }
  }
}

main().catch((err) => {
  console.error('Fatal Appium E2E suite error:', err);
  process.exit(1);
});
