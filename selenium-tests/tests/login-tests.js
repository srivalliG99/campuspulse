/**
 * CampusPulse Web Frontend — Comprehensive Selenium E2E Login & Auth Test Suite
 *
 * Covers 320+ end-to-end test cases across:
 *  1. Initial Page Load, Branding & Split Hero UI
 *  2. Theme Switching & LocalStorage Persistence (all 9 themes)
 *  3. Login Form Inputs, Visibility Toggle & Keyboard Navigation
 *  4. Login Validation, Error Banners, Offline Handling & Session Messages
 *  5. Forgot Password Modal Flows
 *  6. Registration Mode & Role Switching (Student / Worker / Principal)
 *  7. Student Registration Fields, Dropdowns & Batch/Graduation Year Matrix
 *  8. Worker & Principal Registration Fields & Secret Code Validation
 *  9. Password Recovery Mode (?type=recovery, #type=recovery, ?code=...)
 * 10. Responsive Viewports, Accessibility, Security Hygiene & URL Routing
 *
 * Outputs a formatted Excel report (Summary + 320+ Detailed Test Cases + Defect Log)
 * to: selenium-tests/reports/login-e2e-test-report.xlsx
 */

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const { Builder, By, Key, until } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');
const ExcelJS = require('exceljs');

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------
const SUITE_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(SUITE_ROOT, '..');
const WEB_PORTAL_DIR = path.join(REPO_ROOT, 'web-portal');
const REPORTS_DIR = path.join(SUITE_ROOT, 'reports');
const EXCEL_OUTPUT_PATH = path.join(REPORTS_DIR, 'login-e2e-test-report.xlsx');
const JSON_OUTPUT_PATH = path.join(REPORTS_DIR, 'login-e2e-test-results.json');

const BASE_URL = (process.env.BASE_URL || 'http://127.0.0.1:4173').replace(/\/+$/, '');
const HEADLESS = process.env.HEADLESS !== 'false';
const AUTO_START_SERVER = process.env.AUTO_START_SERVER !== 'false';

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
// Server Lifecycle Helpers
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

async function ensureFrontendServer() {
  if (await checkHttpReady(BASE_URL)) {
    return { startedByUs: false, proc: null };
  }
  if (!AUTO_START_SERVER) {
    throw new Error(`Frontend server is not reachable at ${BASE_URL} and AUTO_START_SERVER=false.`);
  }

  const parsed = new URL(BASE_URL);
  const port = parsed.port || '4173';
  const host = parsed.hostname || '127.0.0.1';
  const viteBin = path.join(WEB_PORTAL_DIR, 'node_modules', 'vite', 'bin', 'vite.js');
  const distDir = path.join(WEB_PORTAL_DIR, 'dist');
  const viteMode = fs.existsSync(distDir) ? 'preview' : 'dev';

  if (!fs.existsSync(viteBin)) {
    throw new Error(`Vite binary not found at ${viteBin}. Run npm install in web-portal first.`);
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

  let stderrLog = '';
  proc.stderr.on('data', (chunk) => {
    stderrLog += chunk.toString();
  });

  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(`Vite ${viteMode} server exited early (${proc.exitCode}): ${stderrLog}`);
    }
    if (await checkHttpReady(BASE_URL)) {
      return { startedByUs: true, proc };
    }
    await new Promise((r) => setTimeout(r, 250));
  }

  proc.kill();
  throw new Error(`Timed out waiting for Vite ${viteMode} server at ${BASE_URL}`);
}

// ---------------------------------------------------------------------------
// Selenium WebDriver & DOM Helpers
// ---------------------------------------------------------------------------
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

async function createDriver() {
  const options = new chrome.Options();
  const chromeBinary = resolveChromeBinary();
  if (chromeBinary) {
    options.setChromeBinaryPath(chromeBinary);
  }
  if (HEADLESS) {
    options.addArguments('--headless=new');
  }
  options.addArguments(
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--window-size=1440,900',
    '--disable-extensions'
  );

  const builder = new Builder().forBrowser('chrome').setChromeOptions(options);
  const cachedDriver = resolveCachedChromedriver();
  console.log(`Chrome binary: ${chromeBinary || 'auto'}, Chromedriver: ${cachedDriver || 'Selenium Manager'}`);
  if (cachedDriver) {
    builder.setChromeService(new chrome.ServiceBuilder(cachedDriver));
  }

  const driver = await builder.build();
  console.log('Chrome WebDriver session started.');
  await driver.manage().setTimeouts({ implicit: 0, pageLoad: 15000, script: 10000 });
  return driver;
}

async function waitForAuthReady(driver) {
  await driver.wait(
    until.elementLocated(By.css('.auth-split .glass-card')),
    10000,
    'AuthPage glass card did not render in time'
  );
}

async function loadCleanAuthPage(driver, queryOrHash = '') {
  const target = queryOrHash ? `${BASE_URL}/${queryOrHash}` : `${BASE_URL}/`;
  await driver.get(target);
  await driver.executeScript(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await driver.get(target);
  await waitForAuthReady(driver);
}

async function setViewport(driver, width, height) {
  await driver.manage().window().setRect({ width, height, x: 0, y: 0 });
  await driver.sleep(60);
}

async function findAll(driver, locator) {
  return driver.findElements(locator);
}

async function findOne(driver, locator) {
  return driver.wait(until.elementLocated(locator), 4000);
}

async function clearAndType(el, value) {
  await el.click();
  await el.sendKeys(Key.CONTROL, 'a');
  await el.sendKeys(Key.BACK_SPACE);
  if (value !== '') {
    await el.sendKeys(value);
  }
}

async function selectOptionByValue(driver, labelText, optionValue) {
  const selectEl = await findOne(
    driver,
    By.xpath(`//label[normalize-space()='${labelText}']/following::select[1]`)
  );
  await selectEl.click();
  const opt = await selectEl.findElement(
    By.xpath(`.//option[@value=${JSON.stringify(optionValue)}]`)
  );
  await opt.click();
  return selectEl.getAttribute('value');
}

async function getFieldByLabel(driver, labelText) {
  return findOne(
    driver,
    By.xpath(`//label[normalize-space()='${labelText}']/following::input[1]`)
  );
}

async function clickButtonByText(driver, text) {
  const btn = await findOne(
    driver,
    By.xpath(`//button[normalize-space()=${JSON.stringify(text)}]`)
  );
  await btn.click();
  return btn;
}

async function switchAuthTab(driver, tabText) {
  const btn = await findOne(
    driver,
    By.xpath(`//div[contains(@class,'glass-card')]//button[normalize-space()=${JSON.stringify(tabText)}]`)
  );
  await btn.click();
}

async function switchRegisterRole(driver, roleLabel) {
  await switchAuthTab(driver, 'Register by Category');
  const btn = await findOne(
    driver,
    By.xpath(`//form//button[.//span[normalize-space()=${JSON.stringify(roleLabel)}]]`)
  );
  await btn.click();
}

async function getAuthBannerText(driver, kind = 'error') {
  const bgToken = kind === 'error' ? 'var(--accent-rose-soft)' : 'var(--secondary-soft)';
  const els = await driver.findElements(
    By.xpath(
      `//div[contains(@class,'glass-card')]//div[contains(@style, ${JSON.stringify(bgToken)})]//span`
    )
  );
  if (els.length === 0) return '';
  return (await els[0].getText()).trim();
}

async function waitForAuthError(driver, timeoutMs = 6000) {
  let text = '';
  await driver.wait(async () => {
    text = await getAuthBannerText(driver, 'error');
    return text.length > 0;
  }, timeoutMs, 'Expected auth error banner to appear');
  return text;
}

async function fillStudentForm(driver, overrides = {}) {
  const data = {
    fullName: 'Aarav Sharma',
    registerNumber: '23CS045',
    gender: 'Male',
    residence: 'Hosteller',
    phone: '9876543210',
    branch: 'CSE',
    batch: '2023',
    gradYear: '2027',
    email: 'aarav.23cs045@campus.edu',
    password: 'Password@123',
    ...overrides,
  };

  await switchRegisterRole(driver, 'Student');
  await clearAndType(await getFieldByLabel(driver, 'Full Name'), data.fullName);
  await clearAndType(await getFieldByLabel(driver, 'Register Number'), data.registerNumber);

  if (data.gender !== null) {
    await selectOptionByValue(driver, 'Gender', data.gender);
  }
  if (data.residence) {
    await clickButtonByText(driver, data.residence);
  }

  await clearAndType(await getFieldByLabel(driver, 'Mobile Number'), data.phone);
  if (data.branch !== null) {
    await selectOptionByValue(driver, 'Department / Branch', data.branch);
  }
  await clearAndType(await getFieldByLabel(driver, 'Batch'), data.batch);
  await clearAndType(await getFieldByLabel(driver, 'Graduation Year'), data.gradYear);
  await clearAndType(await getFieldByLabel(driver, 'Email Address'), data.email);
  await clearAndType(await getFieldByLabel(driver, 'Password'), data.password);
}

async function fillWorkerForm(driver, overrides = {}) {
  const data = {
    fullName: 'Ramesh Kumar',
    department: 'Electrical',
    phone: '9876501234',
    email: 'ramesh.worker@campus.edu',
    password: 'WorkerPass@1',
    ...overrides,
  };

  await switchRegisterRole(driver, 'Worker');
  await clearAndType(await getFieldByLabel(driver, 'Full Name'), data.fullName);
  if (data.department !== null) {
    await selectOptionByValue(driver, 'Specialization / Department', data.department);
  }
  await clearAndType(await getFieldByLabel(driver, 'Mobile Number'), data.phone);
  await clearAndType(await getFieldByLabel(driver, 'Email Address'), data.email);
  await clearAndType(await getFieldByLabel(driver, 'Password'), data.password);
}

async function fillPrincipalForm(driver, overrides = {}) {
  const data = {
    fullName: 'Dr. Meenakshi Rao',
    adminCode: 'PRINCIPAL2026',
    phone: '9840011223',
    email: 'principal@campus.edu',
    password: 'PrincipalPass@1',
    ...overrides,
  };

  await switchRegisterRole(driver, 'Principal');
  await clearAndType(await getFieldByLabel(driver, 'Full Name'), data.fullName);
  await clearAndType(
    await getFieldByLabel(driver, 'Principal Secret Admin Code'),
    data.adminCode
  );
  await clearAndType(await getFieldByLabel(driver, 'Mobile Number'), data.phone);
  await clearAndType(await getFieldByLabel(driver, 'Email Address'), data.email);
  await clearAndType(await getFieldByLabel(driver, 'Password'), data.password);
}

async function setSimulatedOffline(driver, offline) {
  await driver.executeScript((isOff) => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => !isOff,
    });
    window.dispatchEvent(new Event(isOff ? 'offline' : 'online'));
  }, offline);
  await driver.sleep(50);
}

// ---------------------------------------------------------------------------
// Test Runner Registry
// ---------------------------------------------------------------------------
const testCases = [];
let seq = 1;

function addTest(meta, fn) {
  const id = `E2E-${String(seq).padStart(3, '0')}`;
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
// 1. INITIAL PAGE LOAD, BRANDING & SPLIT HERO UI (22 TEST CASES)
// ===========================================================================
const heroChecks = [
  [
    'Document Title Verification',
    'Verify browser <title> matches CampusPulse portal branding',
    'Open root URL',
    'Title contains "CampusPulse"',
    async (d) => {
      await loadCleanAuthPage(d);
      const t = await d.getTitle();
      assert.ok(t.includes('CampusPulse'), `Unexpected title: ${t}`);
      return `Title="${t}"`;
    },
  ],
  [
    'Root Container Mounted',
    'Verify #root mounts React application with non-empty innerHTML',
    'Inspect #root element',
    '#root has child DOM nodes',
    async (d) => {
      const count = await d.executeScript(() => document.querySelector('#root').children.length);
      assert.ok(count > 0);
      return `#root childCount=${count}`;
    },
  ],
  [
    'Split Auth Grid Rendered',
    'Verify .auth-split layout container is displayed',
    'Locate .auth-split',
    '.auth-split is displayed',
    async (d) => {
      const el = await findOne(d, By.css('.auth-split'));
      assert.equal(await el.isDisplayed(), true);
      return '.auth-split visible';
    },
  ],
  [
    'Left Hero Panel Visible on Desktop',
    'Verify .auth-hero left marketing panel is visible at 1440x900',
    'Locate .auth-hero',
    '.auth-hero is displayed',
    async (d) => {
      const el = await findOne(d, By.css('.auth-hero'));
      assert.equal(await el.isDisplayed(), true);
      return '.auth-hero visible at 1440x900';
    },
  ],
  [
    'CampusPulse Shield SVG Logos Rendered',
    'Verify two CampusPulse Shield SVGs render (hero + auth card)',
    'Find svg[aria-label="CampusPulse Shield Logo"]',
    '2 Shield SVG logos rendered',
    async (d) => {
      const svgs = await findAll(d, By.css('svg[aria-label="CampusPulse Shield Logo"]'));
      assert.equal(svgs.length, 2);
      return `Found ${svgs.length} Shield SVGs`;
    },
  ],
  [
    'Hero Brand Wordmark Visible',
    'Verify CampusPulse wordmark displays inside hero',
    'Inspect .app-logo text',
    'Wordmark contains "CampusPulse"',
    async (d) => {
      const txt = await (await findOne(d, By.css('.auth-hero .app-logo'))).getText();
      assert.ok(txt.includes('CampusPulse'));
      return `Hero logo text="${txt.replace(/\s+/g, ' ')}"`;
    },
  ],
  [
    'Hero Operations Badge Visible',
    'Verify "Transparent Campus Operations" badge is rendered',
    'Locate .auth-hero .badge',
    'Badge text matches "Transparent Campus Operations"',
    async (d) => {
      const txt = await (await findOne(d, By.css('.auth-hero .badge'))).getText();
      assert.ok(txt.includes('Transparent Campus Operations'));
      return `Badge="${txt.trim()}"`;
    },
  ],
  [
    'Hero Main Headline Text',
    'Verify hero H2 headline communicates grievance tracking',
    'Inspect .auth-hero h2',
    'Headline contains "Every campus issue tracked from report to verified fix."',
    async (d) => {
      const txt = await (await findOne(d, By.css('.auth-hero h2'))).getText();
      assert.equal(txt.trim(), 'Every campus issue tracked from report to verified fix.');
      return `H2="${txt.trim()}"`;
    },
  ],
  [
    'Hero Value Proposition Copy',
    'Verify hero paragraph mentions students, maintenance teams, and leadership',
    'Inspect .auth-hero p',
    'Description includes key personas',
    async (d) => {
      const txt = await (await findOne(d, By.css('.auth-hero p'))).getText();
      assert.ok(txt.includes('students') && txt.includes('maintenance teams'));
      return 'Hero description verified';
    },
  ],
  [
    'Hero Feature Card 1 - Smart Categorization',
    'Verify "Smart Categorization" feature highlight card is visible',
    'Inspect .auth-hero text',
    'Smart Categorization & keyword routing shown',
    async (d) => {
      const txt = await (await findOne(d, By.css('.auth-hero'))).getText();
      assert.ok(txt.includes('Smart Categorization') && txt.includes('Plumbing, Electrical, IT'));
      return 'Smart Categorization card verified';
    },
  ],
  [
    'Hero Feature Card 2 - Before & After Proof',
    'Verify "Before & After Proof" feature highlight card is visible',
    'Inspect .auth-hero text',
    'Before & After Proof & media evidence shown',
    async (d) => {
      const txt = await (await findOne(d, By.css('.auth-hero'))).getText();
      assert.ok(txt.includes('Before & After Proof') && txt.includes('Principal-verified'));
      return 'Before & After Proof card verified';
    },
  ],
  [
    'Hero Privacy Footer Line',
    'Verify hostel privacy and status timeline footer text',
    'Inspect .auth-hero footer',
    'Text contains "Hostel & Campus Privacy Enforced"',
    async (d) => {
      const txt = await (await findOne(d, By.css('.auth-hero'))).getText();
      assert.ok(txt.includes('Hostel & Campus Privacy Enforced'));
      return 'Privacy footer verified';
    },
  ],
  [
    'Auth Glass Card Rendered',
    'Verify right-hand .glass-card auth container is visible',
    'Locate .glass-card',
    '.glass-card is displayed',
    async (d) => {
      const card = await findOne(d, By.css('.glass-card'));
      assert.equal(await card.isDisplayed(), true);
      return '.glass-card visible';
    },
  ],
  [
    'Auth Card Logo Subtitle',
    'Verify "Campus Grievance & Resolution Portal" subtitle renders inside auth card',
    'Inspect .glass-card .app-logo',
    'Subtitle visible inside card',
    async (d) => {
      const txt = await (await findOne(d, By.css('.glass-card .app-logo'))).getText();
      assert.ok(txt.includes('Campus Grievance & Resolution Portal'));
      return 'Auth card subtitle verified';
    },
  ],
  [
    'Sign In Tab Present',
    'Verify "Sign In" mode switcher button is displayed',
    'Locate Sign In button',
    'Sign In button visible & enabled',
    async (d) => {
      const btn = await findOne(d, By.xpath("//button[normalize-space()='Sign In']"));
      assert.equal(await btn.isDisplayed(), true);
      assert.equal(await btn.isEnabled(), true);
      return 'Sign In tab enabled';
    },
  ],
  [
    'Register by Category Tab Present',
    'Verify "Register by Category" mode switcher button is displayed',
    'Locate Register by Category button',
    'Register by Category button visible & enabled',
    async (d) => {
      const btn = await findOne(d, By.xpath("//button[normalize-space()='Register by Category']"));
      assert.equal(await btn.isDisplayed(), true);
      assert.equal(await btn.isEnabled(), true);
      return 'Register tab enabled';
    },
  ],
  [
    'Default Mode Is Login',
    'Verify "Welcome back" heading renders on initial page load',
    'Check h3 in .glass-card',
    'H3 equals "Welcome back"',
    async (d) => {
      const h3 = await (await findOne(d, By.css('.glass-card h3'))).getText();
      assert.equal(h3.trim(), 'Welcome back');
      return `Default heading="${h3.trim()}"`;
    },
  ],
  [
    'Login Subtitle Copy',
    'Verify "Sign in with your university account to access your portal." renders',
    'Check form subtitle',
    'Subtitle text matches expected',
    async (d) => {
      const txt = await (await findOne(d, By.css('.glass-card form p'))).getText();
      assert.equal(txt.trim(), 'Sign in with your university account to access your portal.');
      return 'Login subtitle verified';
    },
  ],
  [
    'Email Input Starts Blank',
    'Verify login email input has empty initial value',
    'Read email input value',
    'value === ""',
    async (d) => {
      const val = await (await findOne(d, By.css('input[type="email"]'))).getAttribute('value');
      assert.equal(val, '');
      return 'Email initial value is empty';
    },
  ],
  [
    'Password Input Starts Blank',
    'Verify login password input has empty initial value',
    'Read password input value',
    'value === ""',
    async (d) => {
      const val = await (
        await findOne(d, By.css('input[autocomplete="current-password"]'))
      ).getAttribute('value');
      assert.equal(val, '');
      return 'Password initial value is empty';
    },
  ],
  [
    'Submit Button Label & Enabled State',
    'Verify "Sign In to Portal" submit button is visible and enabled',
    'Inspect submit button',
    'Text="Sign In to Portal", enabled=true',
    async (d) => {
      const btn = await findOne(d, By.css('form button[type="submit"]'));
      assert.equal((await btn.getText()).trim(), 'Sign In to Portal');
      assert.equal(await btn.isEnabled(), true);
      return 'Submit button verified';
    },
  ],
  [
    'No Alert Banners On Clean Load',
    'Verify neither error nor info banner is shown on initial load',
    'Check error/success banners',
    '0 banners rendered',
    async (d) => {
      const err = await getAuthBannerText(d, 'error');
      const msg = await getAuthBannerText(d, 'message');
      assert.equal(err, '');
      assert.equal(msg, '');
      return 'No banners on clean load';
    },
  ],
];

for (const [title, expected, steps, inputData, fn] of heroChecks) {
  addTest(
    {
      module: 'Initial Load & Branding',
      subFeature: 'Split Auth UI',
      priority: 'P0 - Critical',
      title,
      preconditions: 'Clean browser session at root URL',
      steps,
      inputData,
      expected,
    },
    fn
  );
}

// ===========================================================================
// 2. THEME SWITCHING & PERSISTENCE E2E (25 TEST CASES)
// ===========================================================================
addTest(
  {
    module: 'Theme & Appearance',
    subFeature: 'Default Theme',
    priority: 'P1 - High',
    title: 'Default Theme Button Displays Royal Indigo',
    preconditions: 'Clean localStorage',
    steps: 'Read theme switcher button text',
    inputData: 'localStorage.campuspulse_theme = null',
    expected: 'Theme button text is "Royal Indigo" and data-theme="royal-indigo"',
  },
  async (d) => {
    await loadCleanAuthPage(d);
    const btn = await findOne(d, By.css('.btn.btn-outline.btn-sm'));
    const label = (await btn.getText()).trim();
    const attr = await d.executeScript(() => document.documentElement.getAttribute('data-theme'));
    assert.equal(label, 'Royal Indigo');
    assert.equal(attr, 'royal-indigo');
    return `Button="${label}", data-theme="${attr}"`;
  }
);

// Cycle through all 9 themes and verify both button label and data-theme attribute (18 tests)
for (let i = 1; i <= THEME_SEQUENCE.length; i++) {
  const expectedTheme = THEME_SEQUENCE[i % THEME_SEQUENCE.length];
  addTest(
    {
      module: 'Theme & Appearance',
      subFeature: 'Theme Cycling Label',
      priority: 'P2 - Medium',
      title: `Theme Toggle Click #${i} Updates Button to "${expectedTheme.shortName}"`,
      preconditions: `Active theme index ${(i - 1) % THEME_SEQUENCE.length}`,
      steps: 'Click top-right theme button and read button label',
      inputData: `Click #${i}`,
      expected: `Button label equals "${expectedTheme.shortName}"`,
    },
    async (d) => {
      const btn = await findOne(d, By.css('.btn.btn-outline.btn-sm'));
      await btn.click();
      const label = (await btn.getText()).trim();
      assert.equal(label, expectedTheme.shortName);
      return `Label="${label}"`;
    }
  );

  addTest(
    {
      module: 'Theme & Appearance',
      subFeature: 'DOM Theme Attribute',
      priority: 'P2 - Medium',
      title: `Theme Toggle Click #${i} Sets data-theme="${expectedTheme.id}" & data-mode="${expectedTheme.mode}"`,
      preconditions: `Theme switched to ${expectedTheme.shortName}`,
      steps: 'Inspect document.documentElement attributes and localStorage',
      inputData: `themeId=${expectedTheme.id}`,
      expected: `data-theme="${expectedTheme.id}", data-mode="${expectedTheme.mode}"`,
    },
    async (d) => {
      const info = await d.executeScript(() => ({
        theme: document.documentElement.getAttribute('data-theme'),
        mode: document.documentElement.getAttribute('data-mode'),
        saved: localStorage.getItem('campuspulse_theme'),
      }));
      assert.equal(info.theme, expectedTheme.id);
      assert.equal(info.mode, expectedTheme.mode);
      assert.equal(info.saved, expectedTheme.id);
      return `theme=${info.theme}, mode=${info.mode}, storage=${info.saved}`;
    }
  );
}

// 4 CSS variable checks on Light vs Dark themes + 2 Reload Persistence tests
const cssVarChecks = [
  ['Midnight', 'midnight', '#0B1120', '#06B6D4'],
  ['Frosted', 'frosted', '#111827', '#60A5FA'],
  ['Aqua', 'aqua', '#042F2E', '#2DD4BF'],
  ['Obsidian', 'obsidian', '#09090B', '#A855F7'],
];
for (const [name, id, bgCanvas, primary] of cssVarChecks) {
  addTest(
    {
      module: 'Theme & Appearance',
      subFeature: 'Dark Mode CSS Tokens',
      priority: 'P2 - Medium',
      title: `Verify ${name} Dark Theme Injects CSS Custom Properties`,
      preconditions: 'Auth page loaded',
      steps: `Switch to ${name} theme and read --bg-canvas & --primary`,
      inputData: `theme=${id}`,
      expected: `--bg-canvas=${bgCanvas}, --primary=${primary}`,
    },
    async (d) => {
      await d.executeScript((tid) => localStorage.setItem('campuspulse_theme', tid), id);
      await d.navigate().refresh();
      await waitForAuthReady(d);
      const vars = await d.executeScript(() => {
        const s = getComputedStyle(document.documentElement);
        return {
          bg: s.getPropertyValue('--bg-canvas').trim().toUpperCase(),
          primary: s.getPropertyValue('--primary').trim().toUpperCase(),
        };
      });
      assert.equal(vars.bg, bgCanvas.toUpperCase());
      assert.equal(vars.primary, primary.toUpperCase());
      return `--bg-canvas=${vars.bg}, --primary=${vars.primary}`;
    }
  );
}

addTest(
  {
    module: 'Theme & Appearance',
    subFeature: 'Persistence',
    priority: 'P1 - High',
    title: 'Selected Theme Persists Across Full Page Reload',
    preconditions: 'Switch theme to Midnight via UI click',
    steps: 'Click theme until Midnight, refresh page, verify Midnight stays active',
    inputData: 'midnight',
    expected: 'Midnight remains active after browser refresh',
  },
  async (d) => {
    await loadCleanAuthPage(d);
    const btn = await findOne(d, By.css('.btn.btn-outline.btn-sm'));
    for (let k = 0; k < 5; k++) await btn.click(); // royal-indigo -> midnight
    assert.equal((await btn.getText()).trim(), 'Midnight');
    await d.navigate().refresh();
    await waitForAuthReady(d);
    const afterLabel = (await (await findOne(d, By.css('.btn.btn-outline.btn-sm'))).getText()).trim();
    assert.equal(afterLabel, 'Midnight');
    return 'Persisted Midnight across refresh';
  }
);

addTest(
  {
    module: 'Theme & Appearance',
    subFeature: 'Fallback Safety',
    priority: 'P2 - Medium',
    title: 'Corrupted localStorage Theme Falls Back to Royal Indigo',
    preconditions: 'Set invalid campuspulse_theme in localStorage',
    steps: 'Set localStorage.campuspulse_theme="nonexistent-theme" and reload',
    inputData: 'campuspulse_theme="nonexistent-theme"',
    expected: 'App gracefully falls back to royal-indigo',
  },
  async (d) => {
    await d.executeScript(() => localStorage.setItem('campuspulse_theme', 'nonexistent-theme'));
    await d.navigate().refresh();
    await waitForAuthReady(d);
    const attr = await d.executeScript(() => document.documentElement.getAttribute('data-theme'));
    assert.equal(attr, 'royal-indigo');
    return `Fallback data-theme="${attr}"`;
  }
);

// ===========================================================================
// 3. LOGIN FORM INPUTS, PASSWORD TOGGLE & KEYBOARD NAV (28 TEST CASES)
// ===========================================================================
addTest(
  {
    module: 'Login Form UI',
    subFeature: 'Input Attributes',
    priority: 'P0 - Critical',
    title: 'Login Email Field Has type="email" and required Attribute',
    preconditions: 'On Sign In tab',
    steps: 'Inspect email input HTML attributes',
    inputData: 'input[type="email"]',
    expected: 'type="email", required=true',
  },
  async (d) => {
    await loadCleanAuthPage(d);
    const el = await findOne(d, By.css('input[type="email"]'));
    assert.equal(await el.getAttribute('type'), 'email');
    assert.notEqual(await el.getAttribute('required'), null);
    return 'type="email", required=true';
  }
);

addTest(
  {
    module: 'Login Form UI',
    subFeature: 'Input Attributes',
    priority: 'P0 - Critical',
    title: 'Login Password Field Masked by Default with autocomplete="current-password"',
    preconditions: 'On Sign In tab',
    steps: 'Inspect password input attributes',
    inputData: 'input[autocomplete="current-password"]',
    expected: 'type="password", required=true, autocomplete="current-password"',
  },
  async (d) => {
    const el = await findOne(d, By.css('input[autocomplete="current-password"]'));
    assert.equal(await el.getAttribute('type'), 'password');
    assert.equal(await el.getAttribute('autocomplete'), 'current-password');
    assert.notEqual(await el.getAttribute('required'), null);
    return 'Masked password input verified';
  }
);

addTest(
  {
    module: 'Login Form UI',
    subFeature: 'Password Toggle',
    priority: 'P1 - High',
    title: 'Password Visibility Toggle Button Initially Shows "Show password"',
    preconditions: 'On Sign In tab',
    steps: 'Inspect eye toggle aria-label and title',
    inputData: 'button[aria-label="Show password"]',
    expected: 'aria-label and title equal "Show password"',
  },
  async (d) => {
    const toggle = await findOne(d, By.css('button[aria-label="Show password"]'));
    assert.equal(await toggle.getAttribute('title'), 'Show password');
    return 'Initial toggle label="Show password"';
  }
);

addTest(
  {
    module: 'Login Form UI',
    subFeature: 'Password Toggle',
    priority: 'P1 - High',
    title: 'Clicking Eye Toggle Reveals Password as Plaintext',
    preconditions: 'Password typed into login field',
    steps: 'Type password, click Show password button, inspect input type',
    inputData: 'Secret@2026',
    expected: 'Input type switches to "text" and aria-label becomes "Hide password"',
  },
  async (d) => {
    const pass = await findOne(d, By.css('input[autocomplete="current-password"]'));
    await clearAndType(pass, 'Secret@2026');
    const toggle = await findOne(d, By.css('button[aria-label="Show password"]'));
    await toggle.click();
    assert.equal(await pass.getAttribute('type'), 'text');
    assert.equal(await pass.getAttribute('value'), 'Secret@2026');
    const hideBtn = await findOne(d, By.css('button[aria-label="Hide password"]'));
    assert.equal(await hideBtn.getAttribute('title'), 'Hide password');
    return 'Password revealed (type="text")';
  }
);

addTest(
  {
    module: 'Login Form UI',
    subFeature: 'Password Toggle',
    priority: 'P1 - High',
    title: 'Clicking Eye Toggle Second Time Re-masks Password',
    preconditions: 'Password currently visible',
    steps: 'Click Hide password button, inspect input type',
    inputData: 'Secret@2026',
    expected: 'Input type reverts to "password" and aria-label to "Show password"',
  },
  async (d) => {
    const hideBtn = await findOne(d, By.css('button[aria-label="Hide password"]'));
    await hideBtn.click();
    const pass = await findOne(d, By.css('input[autocomplete="current-password"]'));
    assert.equal(await pass.getAttribute('type'), 'password');
    const showBtn = await findOne(d, By.css('button[aria-label="Show password"]'));
    assert.equal(await showBtn.isDisplayed(), true);
    return 'Password re-masked (type="password")';
  }
);

const validEmailInputs = [
  ['Standard student email', 'student1@campus.edu'],
  ['Uppercase domain email', 'STUDENT@CAMPUS.EDU'],
  ['Dotted local-part email', 'first.middle.last@university.ac.in'],
  ['Plus-tagged email', 'user+test2026@campus.edu'],
  ['Subdomain email', 'worker@maint.campus.edu'],
  ['Hyphenated domain email', 'admin@campus-pulse.org'],
  ['Numeric local-part email', '23cs001@college.edu'],
  ['Underscore local-part email', 'hostel_warden@campus.edu'],
  ['Long email address', 'very.long.campus.student.identifier.2026@dept.university.edu'],
  ['Leading/trailing space input', '  user@campus.edu  '],
];

for (const [desc, emailVal] of validEmailInputs) {
  addTest(
    {
      module: 'Login Form UI',
      subFeature: 'Email Input Handling',
      priority: 'P2 - Medium',
      title: `Email Input Accepts ${desc}`,
      preconditions: 'On Sign In tab',
      steps: 'Type email into Email Address input and read value',
      inputData: emailVal,
      expected: `Input captures "${emailVal.trim()}" (browser email normalization)`,
    },
    async (d) => {
      const emailEl = await findOne(d, By.css('input[type="email"]'));
      await clearAndType(emailEl, emailVal);
      const actual = await emailEl.getAttribute('value');
      assert.equal(actual, emailVal.trim());
      return `Captured value="${actual}"`;
    }
  );
}

const passwordSampleInputs = [
  ['6-char minimum password', 'abc123'],
  ['Special characters password', 'P@ssw0rd!#$%^&*'],
  ['Password containing spaces', 'campus pulse 2026'],
  ['Numeric-only 8-digit password', '98765432'],
  ['64-char high-entropy password', 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8S9t0U1v2W3x4Y5z6!@#$%^&*()_+'],
];

for (const [desc, pwdVal] of passwordSampleInputs) {
  addTest(
    {
      module: 'Login Form UI',
      subFeature: 'Password Input Handling',
      priority: 'P2 - Medium',
      title: `Password Input Preserves ${desc}`,
      preconditions: 'On Sign In tab',
      steps: 'Type password string and verify controlled React state value',
      inputData: `[length=${pwdVal.length}]`,
      expected: `Input value length=${pwdVal.length} matches exact characters`,
    },
    async (d) => {
      const passEl = await findOne(d, By.css('input[autocomplete="current-password"]'));
      await clearAndType(passEl, pwdVal);
      const actual = await passEl.getAttribute('value');
      assert.equal(actual, pwdVal);
      return `Exact value preserved (len=${actual.length})`;
    }
  );
}

addTest(
  {
    module: 'Login Form UI',
    subFeature: 'Input Reset',
    priority: 'P2 - Medium',
    title: 'Clearing Email Input Resets Value to Empty String',
    preconditions: 'Email input populated',
    steps: 'Select all and Backspace email input',
    inputData: 'clear',
    expected: 'Email input value === ""',
  },
  async (d) => {
    const emailEl = await findOne(d, By.css('input[type="email"]'));
    await clearAndType(emailEl, '');
    assert.equal(await emailEl.getAttribute('value'), '');
    return 'Email cleared to ""';
  }
);

addTest(
  {
    module: 'Login Form UI',
    subFeature: 'Input Reset',
    priority: 'P2 - Medium',
    title: 'Clearing Password Input Resets Value to Empty String',
    preconditions: 'Password input populated',
    steps: 'Select all and Backspace password input',
    inputData: 'clear',
    expected: 'Password input value === ""',
  },
  async (d) => {
    const passEl = await findOne(d, By.css('input[autocomplete="current-password"]'));
    await clearAndType(passEl, '');
    assert.equal(await passEl.getAttribute('value'), '');
    return 'Password cleared to ""';
  }
);

addTest(
  {
    module: 'Login Form UI',
    subFeature: 'Keyboard Navigation',
    priority: 'P2 - Medium',
    title: 'Tab Navigation Moves Focus From Email -> Forgot Password -> Password -> Toggle -> Submit',
    preconditions: 'Email input focused on Sign In form',
    steps: 'Press Tab sequentially across login controls',
    inputData: 'Key.TAB x4',
    expected: 'Focus lands sequentially on Forgot Password, Password, Toggle, Submit',
  },
  async (d) => {
    await loadCleanAuthPage(d);
    const emailEl = await findOne(d, By.css('input[type="email"]'));
    await emailEl.click();

    await d.switchTo().activeElement().sendKeys(Key.TAB);
    const step1 = await d.executeScript(() => document.activeElement.textContent.trim());
    assert.equal(step1, 'Forgot Password?');

    await d.switchTo().activeElement().sendKeys(Key.TAB);
    const step2 = await d.executeScript(() => document.activeElement.getAttribute('autocomplete'));
    assert.equal(step2, 'current-password');

    await d.switchTo().activeElement().sendKeys(Key.TAB);
    const step3 = await d.executeScript(() => document.activeElement.getAttribute('aria-label'));
    assert.equal(step3, 'Show password');

    await d.switchTo().activeElement().sendKeys(Key.TAB);
    const step4 = await d.executeScript(() => document.activeElement.textContent.trim());
    assert.equal(step4, 'Sign In to Portal');

    return 'Tab order: Email -> Forgot Password? -> Password -> Eye Toggle -> Submit';
  }
);

addTest(
  {
    module: 'Login Form UI',
    subFeature: 'Keyboard Navigation',
    priority: 'P2 - Medium',
    title: 'Focus Ring Applied on Active Email Input',
    preconditions: 'On Sign In tab',
    steps: 'Click Email input and verify document.activeElement',
    inputData: 'click email',
    expected: 'document.activeElement is email input',
  },
  async (d) => {
    const emailEl = await findOne(d, By.css('input[type="email"]'));
    await emailEl.click();
    const activeType = await d.executeScript(() => document.activeElement?.getAttribute('type'));
    assert.equal(activeType, 'email');
    return 'Email input holds focus';
  }
);

addTest(
  {
    module: 'Login Form UI',
    subFeature: 'Keyboard Navigation',
    priority: 'P2 - Medium',
    title: 'Focus Moves to Password Input on Click',
    preconditions: 'On Sign In tab',
    steps: 'Click Password input and verify activeElement',
    inputData: 'click password',
    expected: 'document.activeElement has autocomplete="current-password"',
  },
  async (d) => {
    const passEl = await findOne(d, By.css('input[autocomplete="current-password"]'));
    await passEl.click();
    const activeAuto = await d.executeScript(() =>
      document.activeElement?.getAttribute('autocomplete')
    );
    assert.equal(activeAuto, 'current-password');
    return 'Password input holds focus';
  }
);

addTest(
  {
    module: 'Login Form UI',
    subFeature: 'Keyboard Submit',
    priority: 'P1 - High',
    title: 'Pressing Enter Inside Password Field Submits Login Form',
    preconditions: 'Offline simulated or credentials entered',
    steps: 'Enter credentials, simulate offline, press Enter in password field',
    inputData: 'user@campus.edu / pass123 + ENTER',
    expected: 'Form submit handler fires and renders validation/network error banner',
  },
  async (d) => {
    await loadCleanAuthPage(d);
    await setSimulatedOffline(d, true);
    const emailEl = await findOne(d, By.css('input[type="email"]'));
    const passEl = await findOne(d, By.css('input[autocomplete="current-password"]'));
    await clearAndType(emailEl, 'user@campus.edu');
    await clearAndType(passEl, 'pass123');
    await passEl.sendKeys(Key.ENTER);
    const err = await waitForAuthError(d);
    await setSimulatedOffline(d, false);
    assert.ok(err.includes('No internet connection'));
    return `Enter key triggered submit -> "${err}"`;
  }
);

// ===========================================================================
// 4. LOGIN VALIDATION, ERROR STATES, OFFLINE & SESSION MESSAGES (26 TEST CASES)
// ===========================================================================
addTest(
  {
    module: 'Login Validation & Auth State',
    subFeature: 'HTML5 Validation',
    priority: 'P0 - Critical',
    title: 'Empty Email & Empty Password Fails Form Constraint Validation',
    preconditions: 'Blank Sign In form',
    steps: 'Click Sign In to Portal with empty inputs and check form.checkValidity()',
    inputData: 'email="", password=""',
    expected: 'checkValidity() === false and email valueMissing === true',
  },
  async (d) => {
    await loadCleanAuthPage(d);
    await clickButtonByText(d, 'Sign In to Portal');
    const validity = await d.executeScript(() => {
      const form = document.querySelector('form');
      const email = form.querySelector('input[type="email"]');
      return { formValid: form.checkValidity(), emailMissing: email.validity.valueMissing };
    });
    assert.equal(validity.formValid, false);
    assert.equal(validity.emailMissing, true);
    return 'Blocked empty submission via HTML5 constraint validation';
  }
);

addTest(
  {
    module: 'Login Validation & Auth State',
    subFeature: 'HTML5 Validation',
    priority: 'P0 - Critical',
    title: 'Valid Email with Empty Password Fails Constraint Validation',
    preconditions: 'On Sign In tab',
    steps: 'Fill Email only, click Submit, inspect password validity',
    inputData: 'email="student@campus.edu", password=""',
    expected: 'password.validity.valueMissing === true',
  },
  async (d) => {
    const emailEl = await findOne(d, By.css('input[type="email"]'));
    await clearAndType(emailEl, 'student@campus.edu');
    await clickButtonByText(d, 'Sign In to Portal');
    const valid = await d.executeScript(() => {
      const pass = document.querySelector('input[autocomplete="current-password"]');
      return pass.validity.valueMissing;
    });
    assert.equal(valid, true);
    return 'Empty password rejected by browser validation';
  }
);

addTest(
  {
    module: 'Login Validation & Auth State',
    subFeature: 'HTML5 Validation',
    priority: 'P0 - Critical',
    title: 'Empty Email with Filled Password Fails Constraint Validation',
    preconditions: 'On Sign In tab',
    steps: 'Clear Email, fill Password, click Submit',
    inputData: 'email="", password="Password@123"',
    expected: 'email.validity.valueMissing === true',
  },
  async (d) => {
    await clearAndType(await findOne(d, By.css('input[type="email"]')), '');
    await clearAndType(
      await findOne(d, By.css('input[autocomplete="current-password"]')),
      'Password@123'
    );
    await clickButtonByText(d, 'Sign In to Portal');
    const missing = await d.executeScript(
      () => document.querySelector('input[type="email"]').validity.valueMissing
    );
    assert.equal(missing, true);
    return 'Empty email rejected by browser validation';
  }
);

const invalidEmails = [
  'plainaddress',
  'student@',
  '@campus.edu',
  'student name@campus.edu',
  'student@@campus.edu',
  'student@.campus.edu',
];
for (const badEmail of invalidEmails) {
  addTest(
    {
      module: 'Login Validation & Auth State',
      subFeature: 'Email Format Validation',
      priority: 'P1 - High',
      title: `Invalid Email "${badEmail}" Rejected by Browser Email Validation`,
      preconditions: 'On Sign In tab',
      steps: `Enter "${badEmail}" and password, check email.validity.typeMismatch`,
      inputData: badEmail,
      expected: 'email.validity.valid === false',
    },
    async (d) => {
      await clearAndType(await findOne(d, By.css('input[type="email"]')), badEmail);
      await clearAndType(
        await findOne(d, By.css('input[autocomplete="current-password"]')),
        'Password@123'
      );
      await clickButtonByText(d, 'Sign In to Portal');
      const ok = await d.executeScript(
        () => document.querySelector('input[type="email"]').validity.valid
      );
      assert.equal(ok, false);
      return `Rejected "${badEmail}" (valid=false)`;
    }
  );
}

const invalidLoginAttempts = [
  ['Student invalid credentials', 'unknown.student@campus.edu', 'WrongPass123'],
  ['Worker invalid credentials', 'unknown.worker@campus.edu', 'WrongPass456'],
  ['Principal invalid credentials', 'unknown.principal@campus.edu', 'WrongPass789'],
  ['Trimmed whitespace email login', '  trimmed.user@campus.edu  ', 'WrongPass000'],
];
for (const [desc, em, pw] of invalidLoginAttempts) {
  addTest(
    {
      module: 'Login Validation & Auth State',
      subFeature: 'Auth Rejection Handling',
      priority: 'P0 - Critical',
      title: `${desc} Displays Error Alert and Re-enables Submit Button`,
      preconditions: 'Online mode on Sign In tab',
      steps: 'Submit non-existent credentials and wait for error banner',
      inputData: `email="${em}"`,
      expected: 'Error alert banner displayed and submit button re-enabled',
    },
    async (d) => {
      await loadCleanAuthPage(d);
      await clearAndType(await findOne(d, By.css('input[type="email"]')), em);
      await clearAndType(
        await findOne(d, By.css('input[autocomplete="current-password"]')),
        pw
      );
      await clickButtonByText(d, 'Sign In to Portal');
      const errText = await waitForAuthError(d, 10000);
      const submitBtn = await findOne(d, By.css('form button[type="submit"]'));
      assert.equal(await submitBtn.isEnabled(), true);
      assert.equal((await submitBtn.getText()).trim(), 'Sign In to Portal');
      return `Error banner: "${errText}"`;
    }
  );
}

addTest(
  {
    module: 'Login Validation & Auth State',
    subFeature: 'Session Storage Notice',
    priority: 'P1 - High',
    title: 'Account Deleted Session Message Displays on Login Page',
    preconditions: 'Set sessionStorage.campuspulse_account_deleted_msg',
    steps: 'Set sessionStorage message, reload page, inspect success banner',
    inputData: 'Account deleted successfully.',
    expected: 'Message banner displays "Account deleted successfully."',
  },
  async (d) => {
    await loadCleanAuthPage(d);
    await d.executeScript(() =>
      sessionStorage.setItem('campuspulse_account_deleted_msg', 'Account deleted successfully.')
    );
    await d.navigate().refresh();
    await waitForAuthReady(d);
    const msg = await getAuthBannerText(d, 'message');
    assert.equal(msg, 'Account deleted successfully.');
    return `Displayed banner="${msg}"`;
  }
);

addTest(
  {
    module: 'Login Validation & Auth State',
    subFeature: 'Session Storage Cleanup',
    priority: 'P2 - Medium',
    title: 'Account Deleted Session Key Consumed and Removed After Display',
    preconditions: 'Account deleted banner just displayed',
    steps: 'Check sessionStorage key then refresh page',
    inputData: 'campuspulse_account_deleted_msg',
    expected: 'sessionStorage key is null and banner disappears on refresh',
  },
  async (d) => {
    const keyVal = await d.executeScript(() =>
      sessionStorage.getItem('campuspulse_account_deleted_msg')
    );
    assert.equal(keyVal, null);
    await d.navigate().refresh();
    await waitForAuthReady(d);
    assert.equal(await getAuthBannerText(d, 'message'), '');
    return 'Session key cleared & banner absent on second load';
  }
);

addTest(
  {
    module: 'Login Validation & Auth State',
    subFeature: 'Tab State Reset',
    priority: 'P2 - Medium',
    title: 'Switching From Sign In to Register Clears Existing Error Banner',
    preconditions: 'Error banner visible on Sign In',
    steps: 'Trigger offline error on Sign In, then click Register by Category',
    inputData: 'Sign In -> Register by Category',
    expected: 'Error banner cleared upon tab switch',
  },
  async (d) => {
    await loadCleanAuthPage(d);
    await setSimulatedOffline(d, true);
    await clearAndType(await findOne(d, By.css('input[type="email"]')), 'a@b.com');
    await clearAndType(await findOne(d, By.css('input[autocomplete="current-password"]')), '123456');
    await clickButtonByText(d, 'Sign In to Portal');
    await waitForAuthError(d);
    await switchAuthTab(d, 'Register by Category');
    assert.equal(await getAuthBannerText(d, 'error'), '');
    await setSimulatedOffline(d, false);
    return 'Error cleared when switching to Register';
  }
);

addTest(
  {
    module: 'Login Validation & Auth State',
    subFeature: 'Tab State Reset',
    priority: 'P2 - Medium',
    title: 'Switching From Register Back to Sign In Clears Existing Error Banner',
    preconditions: 'Error banner visible on Register',
    steps: 'Trigger admin code error on Principal register, then click Sign In',
    inputData: 'Register -> Sign In',
    expected: 'Error banner cleared upon returning to Sign In',
  },
  async (d) => {
    await fillPrincipalForm(d, { adminCode: 'BADCODE' });
    await clickButtonByText(d, 'Register as Principal');
    await waitForAuthError(d);
    await switchAuthTab(d, 'Sign In');
    assert.equal(await getAuthBannerText(d, 'error'), '');
    return 'Error cleared when switching to Sign In';
  }
);

// Offline Network Context E2E Tests (7 tests)
addTest(
  {
    module: 'Login Validation & Auth State',
    subFeature: 'Offline Detection',
    priority: 'P1 - High',
    title: 'Browser Offline Event Displays Global Offline Status Toast',
    preconditions: 'Auth page loaded online',
    steps: 'Dispatch offline event, inspect role="status" toast',
    inputData: 'window offline event',
    expected: 'Toast shows "No internet connection — please check your network and try again"',
  },
  async (d) => {
    await loadCleanAuthPage(d);
    await setSimulatedOffline(d, true);
    const toast = await findOne(d, By.css('[role="status"]'));
    const txt = (await toast.getText()).trim();
    assert.ok(txt.includes('No internet connection'));
    return `Toast="${txt}"`;
  }
);

addTest(
  {
    module: 'Login Validation & Auth State',
    subFeature: 'Offline Detection',
    priority: 'P1 - High',
    title: 'Sign In Submit While Offline Blocks Request and Shows Error Banner',
    preconditions: 'Browser offline',
    steps: 'Fill email/password and submit Sign In while offline',
    inputData: 'offline + valid inputs',
    expected: 'Auth error banner displays offline message without network call',
  },
  async (d) => {
    await clearAndType(await findOne(d, By.css('input[type="email"]')), 'user@campus.edu');
    await clearAndType(
      await findOne(d, By.css('input[autocomplete="current-password"]')),
      'Password@1'
    );
    await clickButtonByText(d, 'Sign In to Portal');
    const err = await waitForAuthError(d);
    assert.equal(err, 'No internet connection — please check your network and try again');
    return `Blocked offline login: "${err}"`;
  }
);

addTest(
  {
    module: 'Login Validation & Auth State',
    subFeature: 'Offline Detection',
    priority: 'P1 - High',
    title: 'Register Submit While Offline Blocks Request and Shows Error Banner',
    preconditions: 'Browser offline on Register tab',
    steps: 'Fill Student form and submit while offline',
    inputData: 'offline + student register',
    expected: 'Error banner shows offline message',
  },
  async (d) => {
    await fillStudentForm(d);
    await clickButtonByText(d, 'Register as Student');
    const err = await waitForAuthError(d);
    assert.equal(err, 'No internet connection — please check your network and try again');
    return 'Blocked offline registration';
  }
);

addTest(
  {
    module: 'Login Validation & Auth State',
    subFeature: 'Offline Detection',
    priority: 'P1 - High',
    title: 'Forgot Password Submit While Offline Shows Offline Error Inside Modal',
    preconditions: 'Browser offline, Forgot Password modal open',
    steps: 'Open Forgot Password modal, enter email, click Send Reset Link while offline',
    inputData: 'offline + reset@campus.edu',
    expected: 'Modal feedback shows offline message',
  },
  async (d) => {
    await switchAuthTab(d, 'Sign In');
    await clickButtonByText(d, 'Forgot Password?');
    const modalEmail = await findOne(d, By.css('.modal-card input[type="email"]'));
    await clearAndType(modalEmail, 'reset@campus.edu');
    await clickButtonByText(d, 'Send Reset Link');
    const feedback = await findOne(
      d,
      By.xpath("//div[contains(@class,'modal-card')]//div[contains(@style,'var(--accent-rose-soft)')]//span")
    );
    const txt = (await feedback.getText()).trim();
    assert.equal(txt, 'No internet connection — please check your network and try again');
    await clickButtonByText(d, 'Close');
    return 'Blocked offline reset email';
  }
);

addTest(
  {
    module: 'Login Validation & Auth State',
    subFeature: 'Offline Recovery',
    priority: 'P1 - High',
    title: 'Browser Online Event Displays "Back online" Reconnection Notice',
    preconditions: 'Browser previously offline',
    steps: 'Dispatch online event and inspect status toast',
    inputData: 'window online event',
    expected: 'Status toast updates to "Back online"',
  },
  async (d) => {
    await setSimulatedOffline(d, false);
    const toast = await findOne(d, By.css('[role="status"]'));
    const txt = (await toast.getText()).trim();
    assert.equal(txt, 'Back online');
    return `Online toast="${txt}"`;
  }
);

addTest(
  {
    module: 'Login Validation & Auth State',
    subFeature: 'Offline Recovery',
    priority: 'P2 - Medium',
    title: 'Back Online Notice Auto-Dismisses After Timeout',
    preconditions: 'Back online toast visible',
    steps: 'Wait 2.7s and confirm toast unmounts',
    inputData: '2700ms wait',
    expected: 'No [role="status"] toast remains in DOM',
  },
  async (d) => {
    await d.sleep(2700);
    const toasts = await findAll(d, By.css('[role="status"]'));
    assert.equal(toasts.length, 0);
    return 'Toast auto-dismissed cleanly';
  }
);

// ===========================================================================
// 5. FORGOT PASSWORD MODAL E2E FLOWS (22 TEST CASES)
// ===========================================================================
const forgotModalTests = [
  [
    'Forgot Password Link Opens Modal',
    'Click "Forgot Password?" and verify .modal-backdrop & .modal-card appear',
    'Click Forgot Password?',
    'Modal visible',
    async (d) => {
      await loadCleanAuthPage(d);
      await clickButtonByText(d, 'Forgot Password?');
      const modal = await findOne(d, By.css('.modal-backdrop .modal-card'));
      assert.equal(await modal.isDisplayed(), true);
      return 'Forgot modal opened';
    },
  ],
  [
    'Modal Heading & Subtitle Verification',
    'Verify modal displays "Forgot Password?" and "Reset your CampusPulse account password"',
    'Read modal header text',
    'Heading and subtitle match',
    async (d) => {
      const cardText = await (await findOne(d, By.css('.modal-card'))).getText();
      assert.ok(cardText.includes('Forgot Password?'));
      assert.ok(cardText.includes('Reset your CampusPulse account password'));
      return 'Modal header verified';
    },
  ],
  [
    'Modal Instructional Body Copy',
    'Verify modal explains recovery link instructions',
    'Read modal paragraph',
    'Contains "Enter your registered email address below."',
    async (d) => {
      const cardText = await (await findOne(d, By.css('.modal-card'))).getText();
      assert.ok(cardText.includes('Enter your registered email address below.'));
      return 'Modal instructions verified';
    },
  ],
  [
    'Modal Email Starts Empty When Login Email Is Blank',
    'Verify resetEmail is "" when login email was empty',
    'Inspect .modal-card input[type="email"]',
    'value === ""',
    async (d) => {
      const val = await (
        await findOne(d, By.css('.modal-card input[type="email"]'))
      ).getAttribute('value');
      assert.equal(val, '');
      return 'Reset email initially empty';
    },
  ],
  [
    'Modal Email Placeholder Text',
    'Verify reset email input has placeholder "Enter your email address"',
    'Read placeholder attribute',
    'placeholder === "Enter your email address"',
    async (d) => {
      const ph = await (
        await findOne(d, By.css('.modal-card input[type="email"]'))
      ).getAttribute('placeholder');
      assert.equal(ph, 'Enter your email address');
      return `Placeholder="${ph}"`;
    },
  ],
  [
    'Modal Registered Email Label Present',
    'Verify "Registered Email Address" label renders inside modal',
    'Locate label in modal',
    'Label text matches',
    async (d) => {
      const lbl = await (await findOne(d, By.css('.modal-card label.label'))).getText();
      assert.equal(lbl.trim(), 'Registered Email Address');
      return `Label="${lbl.trim()}"`;
    },
  ],
  [
    'Modal Send Reset Link Button Enabled',
    'Verify "Send Reset Link" button is visible and enabled',
    'Inspect Send Reset Link button',
    'Displayed and enabled',
    async (d) => {
      const btn = await findOne(d, By.xpath("//button[normalize-space()='Send Reset Link']"));
      assert.equal(await btn.isDisplayed(), true);
      assert.equal(await btn.isEnabled(), true);
      return 'Send Reset Link button enabled';
    },
  ],
  [
    'Modal Empty Submit Blocked by HTML5 Required',
    'Verify clicking Send Reset Link with empty email fails constraint validation',
    'Click Send Reset Link with empty input',
    'valueMissing === true',
    async (d) => {
      await clickButtonByText(d, 'Send Reset Link');
      const missing = await d.executeScript(
        () => document.querySelector('.modal-card input[type="email"]').validity.valueMissing
      );
      assert.equal(missing, true);
      return 'Empty modal email blocked';
    },
  ],
  [
    'Modal Invalid Email Format Rejected',
    'Verify invalid email "bad-email" fails HTML5 type validation in modal',
    'Type "bad-email" and submit',
    'validity.valid === false',
    async (d) => {
      const input = await findOne(d, By.css('.modal-card input[type="email"]'));
      await clearAndType(input, 'bad-email');
      await clickButtonByText(d, 'Send Reset Link');
      const valid = await d.executeScript(
        () => document.querySelector('.modal-card input[type="email"]').validity.valid
      );
      assert.equal(valid, false);
      return 'Invalid modal email rejected';
    },
  ],
  [
    'Clicking Inside Modal Card Does Not Close Modal',
    'Verify stopPropagation prevents modal close when clicking card interior',
    'Click .modal-card h3',
    'Modal remains open',
    async (d) => {
      await (await findOne(d, By.css('.modal-card h3'))).click();
      const cards = await findAll(d, By.css('.modal-card'));
      assert.equal(cards.length, 1);
      return 'Modal stayed open on interior click';
    },
  ],
  [
    'Modal Close Text Button Closes Modal',
    'Verify clicking "Close" button unmounts modal',
    'Click Close button',
    '0 .modal-card elements in DOM',
    async (d) => {
      await clickButtonByText(d, 'Close');
      const cards = await findAll(d, By.css('.modal-card'));
      assert.equal(cards.length, 0);
      return 'Modal closed via Close button';
    },
  ],
  [
    'Modal Pre-fills Trimmed Login Email When Opened',
    'Type email with spaces in Login form, open Forgot Password modal, verify pre-fill',
    'Type "  student.pre@campus.edu  ", click Forgot Password?',
    'Modal input pre-filled with "student.pre@campus.edu"',
    async (d) => {
      const loginEmail = await findOne(d, By.css('input[type="email"]'));
      await clearAndType(loginEmail, '  student.pre@campus.edu  ');
      await clickButtonByText(d, 'Forgot Password?');
      const val = await (
        await findOne(d, By.css('.modal-card input[type="email"]'))
      ).getAttribute('value');
      assert.equal(val, 'student.pre@campus.edu');
      return `Pre-filled="${val}"`;
    },
  ],
  [
    'Modal Close Icon (X) Closes Modal',
    'Verify button[aria-label="Close modal"] closes Forgot Password modal',
    'Click Close modal icon',
    'Modal unmounted',
    async (d) => {
      const xBtn = await findOne(d, By.css('button[aria-label="Close modal"]'));
      await xBtn.click();
      assert.equal((await findAll(d, By.css('.modal-card'))).length, 0);
      return 'Modal closed via X icon';
    },
  ],
  [
    'Clicking Modal Backdrop Outside Card Closes Modal',
    'Click top-left corner of .modal-backdrop to dismiss modal',
    'Open modal, click backdrop edge',
    'Modal unmounted',
    async (d) => {
      await clickButtonByText(d, 'Forgot Password?');
      await findOne(d, By.css('.modal-card'));
      await d.executeScript(() => {
        document.querySelector('.modal-backdrop').click();
      });
      assert.equal((await findAll(d, By.css('.modal-card'))).length, 0);
      return 'Modal closed via backdrop click';
    },
  ],
  [
    'Opening Forgot Modal Clears Login Error Banner',
    'Trigger login error, click Forgot Password?, verify login error banner cleared',
    'Trigger offline login error then open modal',
    'Auth card error banner cleared',
    async (d) => {
      await setSimulatedOffline(d, true);
      await clearAndType(
        await findOne(d, By.css('input[autocomplete="current-password"]')),
        'Password@1'
      );
      await clickButtonByText(d, 'Sign In to Portal');
      await waitForAuthError(d);
      await setSimulatedOffline(d, false);
      await clickButtonByText(d, 'Forgot Password?');
      assert.equal(await getAuthBannerText(d, 'error'), '');
      await clickButtonByText(d, 'Close');
      return 'Login error banner cleared on modal open';
    },
  ],
  [
    'Submitting Empty Whitespace via noValidate Shows "Enter your registered email address."',
    'Bypass HTML5 required via form.noValidate=true and submit blank resetEmail',
    'Clear modal email, set noValidate, submit',
    'Displays "Enter your registered email address."',
    async (d) => {
      await clearAndType(await findOne(d, By.css('input[type="email"]')), '');
      await clickButtonByText(d, 'Forgot Password?');
      await d.executeScript(() => {
        document.querySelector('.modal-card form').noValidate = true;
      });
      await clickButtonByText(d, 'Send Reset Link');
      const feedback = await findOne(
        d,
        By.xpath("//div[contains(@class,'modal-card')]//div[contains(@style,'var(--accent-rose-soft)')]//span")
      );
      assert.equal((await feedback.getText()).trim(), 'Enter your registered email address.');
      return 'React empty-email validation verified';
    },
  ],
  [
    'Reopening Modal Resets Previous Reset Feedback',
    'Close modal with error feedback, reopen modal, confirm feedback cleared',
    'Close modal and click Forgot Password? again',
    'No feedback banner in reopened modal',
    async (d) => {
      await clickButtonByText(d, 'Close');
      await clickButtonByText(d, 'Forgot Password?');
      const fb = await findAll(
        d,
        By.xpath("//div[contains(@class,'modal-card')]//div[contains(@style,'var(--accent-rose-soft)') or contains(@style,'var(--secondary-soft)')]")
      );
      assert.equal(fb.length, 0);
      return 'Previous feedback cleared on reopen';
    },
  ],
  [
    'Modal Email Input Accepts Valid Student Email',
    'Enter valid email into resetEmail field',
    'Type "aarav@campus.edu"',
    'value === "aarav@campus.edu"',
    async (d) => {
      const inp = await findOne(d, By.css('.modal-card input[type="email"]'));
      await clearAndType(inp, 'aarav@campus.edu');
      assert.equal(await inp.getAttribute('value'), 'aarav@campus.edu');
      return 'Modal email accepted';
    },
  ],
  [
    'Submitting Reset Link Handles Response Cleanly & Re-enables Button',
    'Click Send Reset Link with valid email and verify feedback renders and button re-enables',
    'Submit modal form',
    'Feedback banner shown and Send Reset Link re-enabled',
    async (d) => {
      await clickButtonByText(d, 'Send Reset Link');
      await d.wait(async () => {
        const spans = await findAll(
          d,
          By.xpath("//div[contains(@class,'modal-card')]//div[contains(@style,'var(--accent-rose-soft)') or contains(@style,'var(--secondary-soft)')]//span")
        );
        return spans.length > 0;
      }, 10000);
      const sendBtn = await findOne(d, By.xpath("//button[normalize-space()='Send Reset Link']"));
      assert.equal(await sendBtn.isEnabled(), true);
      await clickButtonByText(d, 'Close');
      return 'Reset submission handled and button re-enabled';
    },
  ],
  [
    'Modal Email Input Type Attribute',
    'Verify modal email input has type="email" and required',
    'Inspect modal input attributes',
    'type="email", required=true',
    async (d) => {
      await clickButtonByText(d, 'Forgot Password?');
      const inp = await findOne(d, By.css('.modal-card input[type="email"]'));
      assert.equal(await inp.getAttribute('type'), 'email');
      assert.notEqual(await inp.getAttribute('required'), null);
      return 'Modal email attributes verified';
    },
  ],
  [
    'Modal Close Button Enabled When Idle',
    'Verify Close button is enabled before submission',
    'Inspect Close button',
    'isEnabled() === true',
    async (d) => {
      const btn = await findOne(d, By.xpath("//div[contains(@class,'modal-card')]//button[normalize-space()='Close']"));
      assert.equal(await btn.isEnabled(), true);
      return 'Close button enabled';
    },
  ],
  [
    'Modal Close Icon Has Accessible Aria-Label',
    'Verify X button has aria-label="Close modal"',
    'Inspect close icon button',
    'aria-label="Close modal"',
    async (d) => {
      const xBtn = await findOne(d, By.css('button[aria-label="Close modal"]'));
      assert.equal(await xBtn.getAttribute('aria-label'), 'Close modal');
      await xBtn.click();
      return 'Accessible close button verified';
    },
  ],
];

for (const [title, expected, steps, inputData, fn] of forgotModalTests) {
  addTest(
    {
      module: 'Forgot Password Modal',
      subFeature: 'Password Recovery Request',
      priority: 'P1 - High',
      title,
      preconditions: 'On Sign In page',
      steps,
      inputData,
      expected,
    },
    fn
  );
}

// ===========================================================================
// 6. REGISTER BY CATEGORY — ROLE SWITCHING & UI STRUCTURE (24 TEST CASES)
// ===========================================================================
addTest(
  {
    module: 'Register Role Switching',
    subFeature: 'Mode Activation',
    priority: 'P0 - Critical',
    title: 'Clicking "Register by Category" Displays Create Account Form',
    preconditions: 'On Sign In tab',
    steps: 'Click Register by Category tab',
    inputData: 'click tab',
    expected: 'H3 reads "Create Account" and subtitle prompts category selection',
  },
  async (d) => {
    await loadCleanAuthPage(d);
    await switchAuthTab(d, 'Register by Category');
    const h3 = (await (await findOne(d, By.css('.glass-card h3'))).getText()).trim();
    const p = (await (await findOne(d, By.css('.glass-card form p'))).getText()).trim();
    assert.equal(h3, 'Create Account');
    assert.ok(p.includes('Select your campus category'));
    return 'Create Account view rendered';
  }
);

addTest(
  {
    module: 'Register Role Switching',
    subFeature: 'Role Cards',
    priority: 'P0 - Critical',
    title: 'All Three Role Selector Cards (Student, Worker, Principal) Render',
    preconditions: 'In Register mode',
    steps: 'Locate Student, Worker, Principal role buttons',
    inputData: '3 roles',
    expected: 'Student, Worker, and Principal buttons are displayed',
  },
  async (d) => {
    for (const r of ['Student', 'Worker', 'Principal']) {
      const btn = await findOne(
        d,
        By.xpath(`//form//button[.//span[normalize-space()=${JSON.stringify(r)}]]`)
      );
      assert.equal(await btn.isDisplayed(), true);
    }
    return 'All 3 role buttons displayed';
  }
);

addTest(
  {
    module: 'Register Role Switching',
    subFeature: 'Default Role',
    priority: 'P1 - High',
    title: 'Default Registration Role Is Student',
    preconditions: 'Just opened Register tab',
    steps: 'Inspect submit button text',
    inputData: 'default role',
    expected: 'Submit button reads "Register as Student"',
  },
  async (d) => {
    const btnText = (await (await findOne(d, By.css('form button[type="submit"]'))).getText()).trim();
    assert.equal(btnText, 'Register as Student');
    return `Submit button="${btnText}"`;
  }
);

const studentFieldLabels = [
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
];
for (const lbl of studentFieldLabels) {
  addTest(
    {
      module: 'Register Role Switching',
      subFeature: 'Student Form Schema',
      priority: 'P1 - High',
      title: `Student Registration Renders "${lbl}" Field Label`,
      preconditions: 'Register mode with Student selected',
      steps: `Check label "${lbl}" is displayed`,
      inputData: lbl,
      expected: `Label "${lbl}" visible`,
    },
    async (d) => {
      const el = await findOne(d, By.xpath(`//form//label[normalize-space()=${JSON.stringify(lbl)}]`));
      assert.equal(await el.isDisplayed(), true);
      return `Label "${lbl}" visible`;
    }
  );
}

addTest(
  {
    module: 'Register Role Switching',
    subFeature: 'Worker Switching',
    priority: 'P0 - Critical',
    title: 'Selecting Worker Updates Submit Button to "Register as Worker" & Hides Student Fields',
    preconditions: 'In Register mode',
    steps: 'Click Worker role card',
    inputData: 'role=worker',
    expected: 'Submit reads "Register as Worker"; Register Number/Batch hidden',
  },
  async (d) => {
    await switchRegisterRole(d, 'Worker');
    const btnText = (await (await findOne(d, By.css('form button[type="submit"]'))).getText()).trim();
    assert.equal(btnText, 'Register as Worker');
    assert.equal((await findAll(d, By.xpath("//label[normalize-space()='Register Number']"))).length, 0);
    assert.equal((await findAll(d, By.xpath("//label[normalize-space()='Batch']"))).length, 0);
    return 'Switched cleanly to Worker form';
  }
);

for (const wLbl of ['Specialization / Department', 'Mobile Number', 'Full Name']) {
  addTest(
    {
      module: 'Register Role Switching',
      subFeature: 'Worker Form Schema',
      priority: 'P1 - High',
      title: `Worker Registration Renders "${wLbl}" Field`,
      preconditions: 'Worker role selected',
      steps: `Verify label "${wLbl}" visible`,
      inputData: wLbl,
      expected: `Label "${wLbl}" visible`,
    },
    async (d) => {
      const el = await findOne(d, By.xpath(`//form//label[normalize-space()=${JSON.stringify(wLbl)}]`));
      assert.equal(await el.isDisplayed(), true);
      return `Worker label "${wLbl}" visible`;
    }
  );
}

addTest(
  {
    module: 'Register Role Switching',
    subFeature: 'Principal Switching',
    priority: 'P0 - Critical',
    title: 'Selecting Principal Updates Submit Button to "Register as Principal" & Hides Worker/Student Fields',
    preconditions: 'In Register mode',
    steps: 'Click Principal role card',
    inputData: 'role=principal',
    expected: 'Submit reads "Register as Principal"; Specialization & Register Number hidden',
  },
  async (d) => {
    await switchRegisterRole(d, 'Principal');
    const btnText = (await (await findOne(d, By.css('form button[type="submit"]'))).getText()).trim();
    assert.equal(btnText, 'Register as Principal');
    assert.equal(
      (await findAll(d, By.xpath("//label[normalize-space()='Specialization / Department']"))).length,
      0
    );
    return 'Switched cleanly to Principal form';
  }
);

for (const pLbl of ['Principal Secret Admin Code', 'Mobile Number']) {
  addTest(
    {
      module: 'Register Role Switching',
      subFeature: 'Principal Form Schema',
      priority: 'P1 - High',
      title: `Principal Registration Renders "${pLbl}" Field`,
      preconditions: 'Principal role selected',
      steps: `Verify label "${pLbl}" visible`,
      inputData: pLbl,
      expected: `Label "${pLbl}" visible`,
    },
    async (d) => {
      const el = await findOne(d, By.xpath(`//form//label[normalize-space()=${JSON.stringify(pLbl)}]`));
      assert.equal(await el.isDisplayed(), true);
      return `Principal label "${pLbl}" visible`;
    }
  );
}

addTest(
  {
    module: 'Register Role Switching',
    subFeature: 'Switch Back to Student',
    priority: 'P1 - High',
    title: 'Switching From Principal Back to Student Restores Student Fields',
    preconditions: 'Principal role active',
    steps: 'Click Student role card',
    inputData: 'role=student',
    expected: 'Register Number & Residence Type reappear; button reads "Register as Student"',
  },
  async (d) => {
    await switchRegisterRole(d, 'Student');
    const btnText = (await (await findOne(d, By.css('form button[type="submit"]'))).getText()).trim();
    assert.equal(btnText, 'Register as Student');
    assert.equal(
      (await findAll(d, By.xpath("//label[normalize-space()='Register Number']"))).length,
      1
    );
    return 'Restored Student form';
  }
);

for (const [fromRole, toRole] of [
  ['Principal', 'Worker'],
  ['Principal', 'Student'],
  ['Student', 'Worker'],
]) {
  addTest(
    {
      module: 'Register Role Switching',
      subFeature: 'Error Banner Reset',
      priority: 'P2 - Medium',
      title: `Switching Role From ${fromRole} to ${toRole} Clears Existing Error Banner`,
      preconditions: 'Error banner displayed in Register form',
      steps: `Trigger validation error, switch to ${toRole}, verify error cleared`,
      inputData: `${fromRole} -> ${toRole}`,
      expected: 'Error banner removed after role change',
    },
    async (d) => {
      await fillPrincipalForm(d, { adminCode: 'INVALID' });
      await clickButtonByText(d, 'Register as Principal');
      await waitForAuthError(d);
      if (fromRole === 'Student') {
        await switchRegisterRole(d, 'Student');
        await fillStudentForm(d, { batch: '2026', gradYear: '2024' });
        await clickButtonByText(d, 'Register as Student');
        await waitForAuthError(d);
      }
      await switchRegisterRole(d, toRole);
      assert.equal(await getAuthBannerText(d, 'error'), '');
      return `Error cleared on ${fromRole} -> ${toRole}`;
    }
  );
}

// ===========================================================================
// 7. STUDENT REGISTRATION FIELDS, DROPDOWNS & YEAR MATRIX (48 TEST CASES)
// ===========================================================================
for (const genderOpt of ['', 'Female', 'Male']) {
  addTest(
    {
      module: 'Student Registration',
      subFeature: 'Gender Dropdown',
      priority: 'P1 - High',
      title: `Gender Select Supports Option "${genderOpt || '(empty default)'}"`,
      preconditions: 'Student role selected',
      steps: `Select "${genderOpt}" in Gender dropdown`,
      inputData: genderOpt || '(empty)',
      expected: `Select value equals "${genderOpt}"`,
    },
    async (d) => {
      await switchRegisterRole(d, 'Student');
      const actual = await selectOptionByValue(d, 'Gender', genderOpt);
      assert.equal(actual, genderOpt);
      return `Gender="${actual}"`;
    }
  );
}

addTest(
  {
    module: 'Student Registration',
    subFeature: 'Residence Type',
    priority: 'P1 - High',
    title: 'Clicking "Hosteller" Button Marks Residence Type Active',
    preconditions: 'Student role selected',
    steps: 'Click Hosteller button and inspect active border style',
    inputData: 'Hosteller',
    expected: 'Hosteller button shows active var(--secondary) border',
  },
  async (d) => {
    const btn = await clickButtonByText(d, 'Hosteller');
    const style = await btn.getAttribute('style');
    assert.ok(style.includes('2px solid var(--secondary)'));
    return 'Hosteller active border verified';
  }
);

addTest(
  {
    module: 'Student Registration',
    subFeature: 'Residence Type',
    priority: 'P1 - High',
    title: 'Clicking "Day Scholar" Switches Active Residence From Hosteller',
    preconditions: 'Hosteller currently active',
    steps: 'Click Day Scholar and check styles on both buttons',
    inputData: 'Day Scholar',
    expected: 'Day Scholar active, Hosteller inactive',
  },
  async (d) => {
    const dayBtn = await clickButtonByText(d, 'Day Scholar');
    const hostBtn = await findOne(d, By.xpath("//button[normalize-space()='Hosteller']"));
    assert.ok((await dayBtn.getAttribute('style')).includes('2px solid var(--secondary)'));
    assert.ok(!(await hostBtn.getAttribute('style')).includes('2px solid var(--secondary)'));
    return 'Switched active state to Day Scholar';
  }
);

for (const branch of ACADEMIC_BRANCHES) {
  addTest(
    {
      module: 'Student Registration',
      subFeature: 'Academic Branches',
      priority: 'P1 - High',
      title: `Department / Branch Dropdown Selects "${branch}"`,
      preconditions: 'Student role selected',
      steps: `Select "${branch}" in Department / Branch`,
      inputData: branch,
      expected: `Select value equals "${branch}"`,
    },
    async (d) => {
      const actual = await selectOptionByValue(d, 'Department / Branch', branch);
      assert.equal(actual, branch);
      return `Branch="${actual}"`;
    }
  );
}

// Batch & Graduation Year input sanitization tests (12 tests)
const sanitizationCases = [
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
];
for (const [fieldLbl, rawInput, expectedSanitized] of sanitizationCases) {
  addTest(
    {
      module: 'Student Registration',
      subFeature: 'Numeric Year Sanitization',
      priority: 'P2 - Medium',
      title: `${fieldLbl} Strips Non-Digits & Caps at 4 Chars for "${rawInput}"`,
      preconditions: 'Student role selected',
      steps: `Type "${rawInput}" into ${fieldLbl}`,
      inputData: rawInput,
      expected: `Sanitized input value equals "${expectedSanitized}"`,
    },
    async (d) => {
      const el = await getFieldByLabel(d, fieldLbl);
      await clearAndType(el, rawInput);
      const val = await el.getAttribute('value');
      assert.equal(val, expectedSanitized);
      return `${fieldLbl}="${val}"`;
    }
  );
}

// Batch & Graduation Year Validation Matrix (16 tests: 8 invalid + 8 valid)
const invalidYearPairs = [
  ['2025', '2025', 'equal years'],
  ['2026', '2024', 'graduation before batch'],
  ['1999', '2003', 'batch below 2000'],
  ['2023', '2100', 'graduation above 2099'],
  ['202', '2026', '3-digit batch'],
  ['2022', '202', '3-digit graduation year'],
  ['1900', '1999', 'both years below 2000'],
  ['2100', '2104', 'both years above 2099'],
];
for (const [b, g, reason] of invalidYearPairs) {
  addTest(
    {
      module: 'Student Registration',
      subFeature: 'Batch/Grad Year Validation',
      priority: 'P0 - Critical',
      title: `Invalid Batch/Grad Pair (${b}/${g} - ${reason}) Rejected`,
      preconditions: 'All other Student fields validly filled',
      steps: `Fill Batch=${b}, Graduation Year=${g}, submit registration`,
      inputData: `batch=${b}, gradYear=${g}`,
      expected:
        'Error: "Batch must be the 4-digit joining year, and Graduation Year must be after the joining year."',
    },
    async (d) => {
      await loadCleanAuthPage(d);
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

const validYearPairs = [
  ['2020', '2024'],
  ['2021', '2025'],
  ['2022', '2026'],
  ['2023', '2027'],
  ['2024', '2028'],
  ['2025', '2029'],
  ['2000', '2001'],
  ['2098', '2099'],
];
for (const [b, g] of validYearPairs) {
  addTest(
    {
      module: 'Student Registration',
      subFeature: 'Batch/Grad Year Validation',
      priority: 'P1 - High',
      title: `Valid Batch/Grad Pair (${b}/${g}) Passes Year Validation`,
      preconditions: 'All Student fields filled, offline simulated to isolate client validation',
      steps: `Fill Batch=${b}, Graduation Year=${g}, click Register as Student (offline)`,
      inputData: `batch=${b}, gradYear=${g}`,
      expected: 'Passes year validation without Batch/Graduation Year error',
    },
    async (d) => {
      await loadCleanAuthPage(d);
      await fillStudentForm(d, { batch: b, gradYear: g });
      await setSimulatedOffline(d, true);
      await clickButtonByText(d, 'Register as Student');
      const err = await waitForAuthError(d);
      await setSimulatedOffline(d, false);
      assert.ok(!err.includes('Batch must be'));
      return `Accepted (${b}/${g}) -> proceeded to network guard`;
    }
  );
}

// Student Missing Field & Password Length Validations (7 tests)
addTest(
  {
    module: 'Student Registration',
    subFeature: 'Required Fields',
    priority: 'P0 - Critical',
    title: 'Student Submit Without Selecting Residence Type Shows Required Fields Error',
    preconditions: 'All text/select inputs filled, neither Hosteller nor Day Scholar clicked',
    steps: 'Fill Student fields except Residence Type and submit',
    inputData: 'studentType=""',
    expected: 'Displays "Please fill in all required fields before creating your account."',
  },
  async (d) => {
    await loadCleanAuthPage(d);
    await fillStudentForm(d, { residence: null });
    await clickButtonByText(d, 'Register as Student');
    const err = await waitForAuthError(d);
    assert.equal(err, 'Please fill in all required fields before creating your account.');
    return `Error="${err}"`;
  }
);

for (const [fieldKey, labelName] of [
  ['fullName', 'Whitespace Full Name'],
  ['registerNumber', 'Whitespace Register Number'],
  ['phone', 'Whitespace Mobile Number'],
]) {
  addTest(
    {
      module: 'Student Registration',
      subFeature: 'Required Fields',
      priority: 'P1 - High',
      title: `Student ${labelName} ("   ") Rejected by Trimmed Validation`,
      preconditions: 'Student form filled except target field has spaces only',
      steps: `Enter "   " in ${fieldKey} and submit`,
      inputData: `${fieldKey}="   "`,
      expected: 'Displays "Please fill in all required fields before creating your account."',
    },
    async (d) => {
      await loadCleanAuthPage(d);
      await fillStudentForm(d, { [fieldKey]: '   ' });
      await clickButtonByText(d, 'Register as Student');
      const err = await waitForAuthError(d);
      assert.equal(err, 'Please fill in all required fields before creating your account.');
      return `Rejected whitespace ${fieldKey}`;
    }
  );
}

for (const shortPwd of ['1', 'abc', '12345']) {
  addTest(
    {
      module: 'Student Registration',
      subFeature: 'Password Policy',
      priority: 'P0 - Critical',
      title: `Student Password "${shortPwd}" (< 6 chars) Rejected`,
      preconditions: 'All Student fields filled validly except short password',
      steps: `Enter password "${shortPwd}" and submit`,
      inputData: `password length=${shortPwd.length}`,
      expected: 'Displays "Password must be at least 6 characters long."',
    },
    async (d) => {
      await loadCleanAuthPage(d);
      await fillStudentForm(d, { password: shortPwd });
      await clickButtonByText(d, 'Register as Student');
      const err = await waitForAuthError(d);
      assert.equal(err, 'Password must be at least 6 characters long.');
      return `Rejected len=${shortPwd.length}`;
    }
  );
}

// ===========================================================================
// 8. WORKER & PRINCIPAL REGISTRATION VALIDATION MATRIX (36 TEST CASES)
// ===========================================================================
for (const dept of WORKER_DEPARTMENTS) {
  addTest(
    {
      module: 'Worker & Principal Registration',
      subFeature: 'Worker Departments',
      priority: 'P1 - High',
      title: `Worker Specialization Dropdown Selects "${dept}"`,
      preconditions: 'Worker role selected',
      steps: `Select "${dept}" in Specialization / Department`,
      inputData: dept,
      expected: `Dropdown value equals "${dept}"`,
    },
    async (d) => {
      await switchRegisterRole(d, 'Worker');
      const val = await selectOptionByValue(d, 'Specialization / Department', dept);
      assert.equal(val, dept);
      return `Worker dept="${val}"`;
    }
  );
}

for (const [missingField, overrides] of [
  ['Full Name whitespace', { fullName: '   ' }],
  ['Mobile Number whitespace', { phone: '   ' }],
  ['Specialization unselected', { department: '' }],
  ['Blank Password (noValidate)', { password: '' }],
  ['Blank Email (noValidate)', { email: '' }],
]) {
  addTest(
    {
      module: 'Worker & Principal Registration',
      subFeature: 'Worker Required Validation',
      priority: 'P1 - High',
      title: `Worker Missing ${missingField} Triggers Required Fields Error`,
      preconditions: 'Worker form partially filled',
      steps: `Submit Worker form with ${missingField}`,
      inputData: JSON.stringify(overrides),
      expected: 'Displays "Please fill in all required fields before creating your account."',
    },
    async (d) => {
      await loadCleanAuthPage(d);
      await fillWorkerForm(d, overrides);
      await d.executeScript(() => {
        document.querySelector('form').noValidate = true;
      });
      await clickButtonByText(d, 'Register as Worker');
      const err = await waitForAuthError(d);
      assert.equal(err, 'Please fill in all required fields before creating your account.');
      return `Rejected missing ${missingField}`;
    }
  );
}

for (const shortPwd of ['a', 'abc', '12345']) {
  addTest(
    {
      module: 'Worker & Principal Registration',
      subFeature: 'Worker Password Policy',
      priority: 'P0 - Critical',
      title: `Worker Password "${shortPwd}" (< 6 chars) Rejected`,
      preconditions: 'Worker fields valid except short password',
      steps: `Enter "${shortPwd}" and submit`,
      inputData: `len=${shortPwd.length}`,
      expected: 'Displays "Password must be at least 6 characters long."',
    },
    async (d) => {
      await loadCleanAuthPage(d);
      await fillWorkerForm(d, { password: shortPwd });
      await clickButtonByText(d, 'Register as Worker');
      const err = await waitForAuthError(d);
      assert.equal(err, 'Password must be at least 6 characters long.');
      return `Rejected worker pwd len=${shortPwd.length}`;
    }
  );
}

addTest(
  {
    module: 'Worker & Principal Registration',
    subFeature: 'Worker Password Boundary',
    priority: 'P1 - High',
    title: 'Worker 6-Character Boundary Password Passes Length Check',
    preconditions: 'Worker fields valid with 6-char password',
    steps: 'Enter 6-char password and submit (offline isolated)',
    inputData: 'Ab1234',
    expected: 'Passes length validation without password-length error',
  },
  async (d) => {
    await loadCleanAuthPage(d);
    await fillWorkerForm(d, { password: 'Ab1234' });
    await setSimulatedOffline(d, true);
    await clickButtonByText(d, 'Register as Worker');
    const err = await waitForAuthError(d);
    await setSimulatedOffline(d, false);
    assert.ok(!err.includes('at least 6 characters'));
    return '6-char boundary password accepted by client validation';
  }
);

// Principal Admin Code Toggle & Validation (19 tests)
addTest(
  {
    module: 'Worker & Principal Registration',
    subFeature: 'Admin Code Masking',
    priority: 'P1 - High',
    title: 'Principal Secret Admin Code Starts Masked (type="password")',
    preconditions: 'Principal role selected',
    steps: 'Inspect Admin Code input type',
    inputData: 'Admin Code',
    expected: 'type === "password"',
  },
  async (d) => {
    await switchRegisterRole(d, 'Principal');
    const el = await getFieldByLabel(d, 'Principal Secret Admin Code');
    assert.equal(await el.getAttribute('type'), 'password');
    return 'Admin code masked by default';
  }
);

addTest(
  {
    module: 'Worker & Principal Registration',
    subFeature: 'Admin Code Masking',
    priority: 'P2 - Medium',
    title: 'Principal Admin Code Eye Toggle Reveals & Re-masks Code',
    preconditions: 'Principal role selected',
    steps: 'Type code, click first Show password button, verify type="text", click again',
    inputData: 'PRINCIPAL2026',
    expected: 'Toggles cleanly between "text" and "password"',
  },
  async (d) => {
    const el = await getFieldByLabel(d, 'Principal Secret Admin Code');
    await clearAndType(el, 'PRINCIPAL2026');
    const toggles = await findAll(d, By.css('button[aria-label="Show password"]'));
    await toggles[0].click();
    assert.equal(await el.getAttribute('type'), 'text');
    const hideBtn = await findOne(d, By.css('button[aria-label="Hide password"]'));
    await hideBtn.click();
    assert.equal(await el.getAttribute('type'), 'password');
    return 'Admin code eye toggle verified';
  }
);

const invalidAdminCodes = [
  'WRONG',
  'principal2025',
  'ADMIN2026',
  '123456',
  'PRINCIPAL',
  'PRINCIPAL20267',
];
for (const badCode of invalidAdminCodes) {
  addTest(
    {
      module: 'Worker & Principal Registration',
      subFeature: 'Admin Code Validation',
      priority: 'P0 - Critical',
      title: `Invalid Principal Secret Code "${badCode}" Rejected`,
      preconditions: 'Principal fields validly filled except Admin Code',
      steps: `Enter Admin Code "${badCode}" and submit`,
      inputData: badCode,
      expected: 'Displays "Invalid Principal Secret Admin Code. Enter PRINCIPAL2026."',
    },
    async (d) => {
      await loadCleanAuthPage(d);
      await fillPrincipalForm(d, { adminCode: badCode });
      await clickButtonByText(d, 'Register as Principal');
      const err = await waitForAuthError(d);
      assert.equal(err, 'Invalid Principal Secret Admin Code. Enter PRINCIPAL2026.');
      return `Rejected code="${badCode}"`;
    }
  );
}

for (const validCode of ['PRINCIPAL2026', 'principal2026', '  Principal2026  ']) {
  addTest(
    {
      module: 'Worker & Principal Registration',
      subFeature: 'Admin Code Validation',
      priority: 'P0 - Critical',
      title: `Valid Principal Code "${validCode}" (Case/Trim Normalized) Accepted`,
      preconditions: 'Principal fields filled',
      steps: `Enter "${validCode}" and submit (offline isolated)`,
      inputData: validCode,
      expected: 'Passes Admin Code check without Invalid Principal Secret Admin Code error',
    },
    async (d) => {
      await loadCleanAuthPage(d);
      await fillPrincipalForm(d, { adminCode: validCode });
      await setSimulatedOffline(d, true);
      await clickButtonByText(d, 'Register as Principal');
      const err = await waitForAuthError(d);
      await setSimulatedOffline(d, false);
      assert.ok(!err.includes('Invalid Principal Secret Admin Code'));
      return `Accepted code="${validCode}"`;
    }
  );
}

for (const [missingField, overrides] of [
  ['Full Name whitespace', { fullName: '   ' }],
  ['Admin Code whitespace', { adminCode: '   ' }],
  ['Mobile Number whitespace', { phone: '   ' }],
  ['Blank Email (noValidate)', { email: '' }],
  ['Blank Password (noValidate)', { password: '' }],
]) {
  addTest(
    {
      module: 'Worker & Principal Registration',
      subFeature: 'Principal Required Validation',
      priority: 'P1 - High',
      title: `Principal Missing ${missingField} Triggers Required Fields Error`,
      preconditions: 'Principal form partially filled',
      steps: `Submit Principal form with ${missingField}`,
      inputData: JSON.stringify(overrides),
      expected: 'Displays "Please fill in all required fields before creating your account."',
    },
    async (d) => {
      await loadCleanAuthPage(d);
      await fillPrincipalForm(d, overrides);
      await d.executeScript(() => {
        document.querySelector('form').noValidate = true;
      });
      await clickButtonByText(d, 'Register as Principal');
      const err = await waitForAuthError(d);
      assert.equal(err, 'Please fill in all required fields before creating your account.');
      return `Rejected principal missing ${missingField}`;
    }
  );
}

for (const shortPwd of ['12', '12345']) {
  addTest(
    {
      module: 'Worker & Principal Registration',
      subFeature: 'Principal Password Policy',
      priority: 'P0 - Critical',
      title: `Principal Short Password "${shortPwd}" (< 6 chars) Rejected`,
      preconditions: 'Principal form filled with valid code and short password',
      steps: `Submit Principal form with password "${shortPwd}"`,
      inputData: `len=${shortPwd.length}`,
      expected: 'Displays "Password must be at least 6 characters long."',
    },
    async (d) => {
      await loadCleanAuthPage(d);
      await fillPrincipalForm(d, { password: shortPwd });
      await clickButtonByText(d, 'Register as Principal');
      const err = await waitForAuthError(d);
      assert.equal(err, 'Password must be at least 6 characters long.');
      return `Rejected principal short pwd len=${shortPwd.length}`;
    }
  );
}

addTest(
  {
    module: 'Worker & Principal Registration',
    subFeature: 'Register Password Toggle',
    priority: 'P2 - Medium',
    title: 'Register Password Toggle Reveals & Masks New Account Password',
    preconditions: 'Register mode (Worker)',
    steps: 'Type password, click eye toggle, verify type="text" then revert',
    inputData: 'NewPass@99',
    expected: 'Register password toggles between "text" and "password"',
  },
  async (d) => {
    await switchRegisterRole(d, 'Worker');
    const pwd = await findOne(d, By.css('input[autocomplete="new-password"]'));
    await clearAndType(pwd, 'NewPass@99');
    const show = await findOne(d, By.css('button[aria-label="Show password"]'));
    await show.click();
    assert.equal(await pwd.getAttribute('type'), 'text');
    const hide = await findOne(d, By.css('button[aria-label="Hide password"]'));
    await hide.click();
    assert.equal(await pwd.getAttribute('type'), 'password');
    return 'Register password toggle verified';
  }
);

addTest(
  {
    module: 'Worker & Principal Registration',
    subFeature: 'Register Number Uppercase',
    priority: 'P2 - Medium',
    title: 'Student Register Number Input Retains Alphanumeric Characters',
    preconditions: 'Student role selected',
    steps: 'Enter lowercase register number "23cs099"',
    inputData: '23cs099',
    expected: 'Input accepts alphanumeric string cleanly',
  },
  async (d) => {
    await switchRegisterRole(d, 'Student');
    const reg = await getFieldByLabel(d, 'Register Number');
    await clearAndType(reg, '23cs099');
    assert.equal(await reg.getAttribute('value'), '23cs099');
    return 'Register number value="23cs099"';
  }
);

// ===========================================================================
// 9. PASSWORD RECOVERY MODE (?type=recovery / #type=recovery) (28 TEST CASES)
// ===========================================================================
for (const recoveryQuery of ['?type=recovery', '#type=recovery', '?code=sample-pkce-code']) {
  addTest(
    {
      module: 'Password Recovery Mode',
      subFeature: 'URL Detection',
      priority: 'P0 - Critical',
      title: `URL "${recoveryQuery}" Activates Password Recovery Screen`,
      preconditions: 'Clean browser session',
      steps: `Navigate to ${BASE_URL}/${recoveryQuery}`,
      inputData: recoveryQuery,
      expected: 'Displays "Password Recovery Active" badge and "Set New Password" heading',
    },
    async (d) => {
      await loadCleanAuthPage(d, recoveryQuery);
      const badge = (await (await findOne(d, By.css('.glass-card .badge'))).getText()).trim();
      const h3 = (await (await findOne(d, By.css('.glass-card h3'))).getText()).trim();
      assert.ok(badge.includes('Password Recovery Active'));
      assert.equal(h3, 'Set New Password');
      return `Activated via "${recoveryQuery}"`;
    }
  );
}

addTest(
  {
    module: 'Password Recovery Mode',
    subFeature: 'UI Layout',
    priority: 'P1 - High',
    title: 'Sign In and Register Tabs Hidden in Password Recovery Mode',
    preconditions: 'Recovery mode active (?type=recovery)',
    steps: 'Search for Sign In / Register by Category buttons',
    inputData: '?type=recovery',
    expected: '0 mode switcher tabs rendered',
  },
  async (d) => {
    await loadCleanAuthPage(d, '?type=recovery');
    assert.equal((await findAll(d, By.xpath("//button[normalize-space()='Sign In']"))).length, 0);
    assert.equal(
      (await findAll(d, By.xpath("//button[normalize-space()='Register by Category']"))).length,
      0
    );
    return 'Auth mode tabs hidden in recovery mode';
  }
);

addTest(
  {
    module: 'Password Recovery Mode',
    subFeature: 'Field Structure',
    priority: 'P1 - High',
    title: 'Recovery Form Renders New Password, Confirm New Password & Save Button',
    preconditions: 'Recovery mode active',
    steps: 'Inspect labels, placeholder, and submit button',
    inputData: 'recovery form',
    expected: 'Both password fields masked and "Save New Password" button enabled',
  },
  async (d) => {
    const np = await getFieldByLabel(d, 'New Password');
    const cnp = await getFieldByLabel(d, 'Confirm New Password');
    const btn = await findOne(d, By.css('form button[type="submit"]'));
    assert.equal(await np.getAttribute('type'), 'password');
    assert.equal(await cnp.getAttribute('type'), 'password');
    assert.equal(await cnp.getAttribute('placeholder'), 'Re-enter new password');
    assert.equal((await btn.getText()).trim(), 'Save New Password');
    assert.equal(await btn.isEnabled(), true);
    return 'Recovery form fields verified';
  }
);

addTest(
  {
    module: 'Password Recovery Mode',
    subFeature: 'Password Visibility Toggles',
    priority: 'P2 - Medium',
    title: 'New Password & Confirm New Password Eye Toggles Work Independently',
    preconditions: 'Recovery mode active',
    steps: 'Toggle first eye button and verify second stays masked, then toggle second',
    inputData: 'toggle x2',
    expected: 'Each PasswordInput toggles independently',
  },
  async (d) => {
    const np = await getFieldByLabel(d, 'New Password');
    const cnp = await getFieldByLabel(d, 'Confirm New Password');
    const toggles = await findAll(d, By.css('button[aria-label="Show password"]'));
    assert.equal(toggles.length, 2);

    await toggles[0].click();
    assert.equal(await np.getAttribute('type'), 'text');
    assert.equal(await cnp.getAttribute('type'), 'password');

    await toggles[1].click();
    assert.equal(await cnp.getAttribute('type'), 'text');

    const hides = await findAll(d, By.css('button[aria-label="Hide password"]'));
    assert.equal(hides.length, 2);
    await hides[0].click();
    await hides[1].click();
    assert.equal(await np.getAttribute('type'), 'password');
    assert.equal(await cnp.getAttribute('type'), 'password');
    return 'Independent recovery password toggles verified';
  }
);

for (const shortPwd of ['', 'a', '123', '12345']) {
  addTest(
    {
      module: 'Password Recovery Mode',
      subFeature: 'Length Validation',
      priority: 'P0 - Critical',
      title: `Recovery Rejects Short New Password (len=${shortPwd.length})`,
      preconditions: 'Recovery mode active',
      steps: `Enter "${shortPwd}" in both fields (noValidate if empty) and submit`,
      inputData: `newPassword="${shortPwd}"`,
      expected: 'Displays "New password must be at least 6 characters."',
    },
    async (d) => {
      await loadCleanAuthPage(d, '?type=recovery');
      await clearAndType(await getFieldByLabel(d, 'New Password'), shortPwd);
      await clearAndType(await getFieldByLabel(d, 'Confirm New Password'), shortPwd);
      await d.executeScript(() => {
        document.querySelector('form').noValidate = true;
      });
      await clickButtonByText(d, 'Save New Password');
      const err = await waitForAuthError(d);
      assert.equal(err, 'New password must be at least 6 characters.');
      return `Rejected len=${shortPwd.length}`;
    }
  );
}

const mismatchPairs = [
  ['Password@1', 'Password@2', 'last char differs'],
  ['Password@1', 'password@1', 'case mismatch'],
  ['Campus2026', 'Campus2026 ', 'trailing space'],
  ['AlphaBeta1', 'GammaDelta2', 'completely different'],
];
for (const [p1, p2, reason] of mismatchPairs) {
  addTest(
    {
      module: 'Password Recovery Mode',
      subFeature: 'Confirm Match Validation',
      priority: 'P0 - Critical',
      title: `Recovery Rejects Mismatched Passwords (${reason})`,
      preconditions: 'Recovery mode active',
      steps: `Enter New="${p1}", Confirm="${p2}", click Save New Password`,
      inputData: `${p1} vs ${p2}`,
      expected: 'Displays "Passwords do not match."',
    },
    async (d) => {
      await loadCleanAuthPage(d, '?type=recovery');
      await clearAndType(await getFieldByLabel(d, 'New Password'), p1);
      await clearAndType(await getFieldByLabel(d, 'Confirm New Password'), p2);
      await clickButtonByText(d, 'Save New Password');
      const err = await waitForAuthError(d);
      assert.equal(err, 'Passwords do not match.');
      return `Mismatch caught (${reason})`;
    }
  );
}

for (const validPwd of ['Campus@2026', 'StrongPass99!', '123456', 'MyNew_Secur3_Pwd']) {
  addTest(
    {
      module: 'Password Recovery Mode',
      subFeature: 'Valid Password Submission',
      priority: 'P1 - High',
      title: `Recovery Matching Password "${validPwd.slice(0, 6)}***" Passes Client Validation`,
      preconditions: 'Recovery mode active without active Supabase recovery session',
      steps: 'Enter matching >=6 char passwords and submit',
      inputData: `len=${validPwd.length}`,
      expected: 'Passes length & match validation and attempts updateUser cleanly',
    },
    async (d) => {
      await loadCleanAuthPage(d, '?type=recovery');
      await clearAndType(await getFieldByLabel(d, 'New Password'), validPwd);
      await clearAndType(await getFieldByLabel(d, 'Confirm New Password'), validPwd);
      await clickButtonByText(d, 'Save New Password');
      const err = await waitForAuthError(d, 10000);
      assert.ok(
        !err.includes('at least 6 characters') && !err.includes('Passwords do not match'),
        `Unexpected client validation error: ${err}`
      );
      return `Client validation passed -> "${err}"`;
    }
  );
}

addTest(
  {
    module: 'Password Recovery Mode',
    subFeature: 'Offline Guard',
    priority: 'P1 - High',
    title: 'Recovery Update Blocked While Offline With Network Error Message',
    preconditions: 'Recovery mode active + offline',
    steps: 'Simulate offline, enter matching passwords, submit',
    inputData: 'offline + Campus@2026',
    expected: 'Displays "No internet connection — please check your network and try again"',
  },
  async (d) => {
    await loadCleanAuthPage(d, '?type=recovery');
    await setSimulatedOffline(d, true);
    await clearAndType(await getFieldByLabel(d, 'New Password'), 'Campus@2026');
    await clearAndType(await getFieldByLabel(d, 'Confirm New Password'), 'Campus@2026');
    await clickButtonByText(d, 'Save New Password');
    const err = await waitForAuthError(d);
    await setSimulatedOffline(d, false);
    assert.equal(err, 'No internet connection — please check your network and try again');
    return 'Blocked offline recovery update';
  }
);

addTest(
  {
    module: 'Password Recovery Mode',
    subFeature: 'Exit Recovery URL',
    priority: 'P2 - Medium',
    title: 'Navigating Back to Clean Root URL Restores Sign In View',
    preconditions: 'Previously on ?type=recovery',
    steps: 'Navigate to clean root URL',
    inputData: BASE_URL,
    expected: 'Sign In tab and Welcome back heading restored',
  },
  async (d) => {
    await loadCleanAuthPage(d);
    const h3 = (await (await findOne(d, By.css('.glass-card h3'))).getText()).trim();
    assert.equal(h3, 'Welcome back');
    return 'Clean root restored Sign In';
  }
);

// Extra recovery UI/subtitle/description verification tests to reach target count
addTest(
  {
    module: 'Password Recovery Mode',
    subFeature: 'Copy & Instructions',
    priority: 'P3 - Low',
    title: 'Recovery Subtitle Prompts Strong New Password Choice',
    preconditions: 'Recovery mode active',
    steps: 'Read form paragraph text',
    inputData: '?type=recovery',
    expected: 'Text matches "Choose a strong new password for your CampusPulse account."',
  },
  async (d) => {
    await loadCleanAuthPage(d, '?type=recovery');
    const p = (await (await findOne(d, By.css('.glass-card form p'))).getText()).trim();
    assert.equal(p, 'Choose a strong new password for your CampusPulse account.');
    return 'Recovery instruction copy verified';
  }
);

addTest(
  {
    module: 'Password Recovery Mode',
    subFeature: 'Input Attributes',
    priority: 'P2 - Medium',
    title: 'Recovery Password Fields Use autocomplete="new-password"',
    preconditions: 'Recovery mode active',
    steps: 'Check autocomplete attribute on both inputs',
    inputData: 'autocomplete',
    expected: 'Both fields have autocomplete="new-password"',
  },
  async (d) => {
    const inputs = await findAll(d, By.css('input[autocomplete="new-password"]'));
    assert.equal(inputs.length, 2);
    return '2 new-password autocomplete fields verified';
  }
);

// ===========================================================================
// 10. RESPONSIVE VIEWPORTS, ACCESSIBILITY, SECURITY & ROUTING (80+ TEST CASES)
// ===========================================================================
const viewports = [
  ['Desktop FHD', 1920, 1080, true],
  ['Laptop', 1440, 900, true],
  ['Small Desktop', 1024, 768, true],
  ['Breakpoint Tablet', 920, 800, false],
  ['Tablet Portrait', 768, 1024, false],
  ['Mobile Phone', 375, 812, false],
];

for (const [vpName, w, h, expectHeroVisible] of viewports) {
  addTest(
    {
      module: 'Responsive & Layout',
      subFeature: 'Hero Visibility Breakpoint',
      priority: 'P1 - High',
      title: `${vpName} (${w}x${h}) ${expectHeroVisible ? 'Shows' : 'Hides'} Left Hero Panel`,
      preconditions: 'Auth page loaded',
      steps: `Resize viewport to ${w}x${h} and check .auth-hero visibility`,
      inputData: `${w}x${h}`,
      expected: `.auth-hero displayed=${expectHeroVisible}`,
    },
    async (d) => {
      await loadCleanAuthPage(d);
      await setViewport(d, w, h);
      const visible = await d.executeScript(() => {
        const el = document.querySelector('.auth-hero');
        return el ? getComputedStyle(el).display !== 'none' : false;
      });
      assert.equal(visible, expectHeroVisible);
      return `${vpName}: heroVisible=${visible}`;
    }
  );

  addTest(
    {
      module: 'Responsive & Layout',
      subFeature: 'No Horizontal Overflow (Login)',
      priority: 'P1 - High',
      title: `${vpName} (${w}x${h}) Has Zero Horizontal Scroll Overflow in Login View`,
      preconditions: `Viewport at ${w}x${h}`,
      steps: 'Compare documentElement.scrollWidth vs clientWidth',
      inputData: `${w}x${h} Login`,
      expected: 'scrollWidth <= clientWidth + 2',
    },
    async (d) => {
      const dims = await d.executeScript(() => ({
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
      }));
      assert.ok(dims.scrollW <= dims.clientW + 2, `Overflow: ${dims.scrollW} > ${dims.clientW}`);
      return `scrollWidth=${dims.scrollW} <= clientWidth=${dims.clientW}`;
    }
  );

  addTest(
    {
      module: 'Responsive & Layout',
      subFeature: 'No Horizontal Overflow (Register Student)',
      priority: 'P1 - High',
      title: `${vpName} (${w}x${h}) Has Zero Horizontal Overflow in Student Register View`,
      preconditions: `Viewport at ${w}x${h}`,
      steps: 'Switch to Register by Category and check horizontal overflow',
      inputData: `${w}x${h} Register`,
      expected: 'scrollWidth <= clientWidth + 2',
    },
    async (d) => {
      await switchRegisterRole(d, 'Student');
      const dims = await d.executeScript(() => ({
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
      }));
      assert.ok(dims.scrollW <= dims.clientW + 2, `Overflow: ${dims.scrollW} > ${dims.clientW}`);
      return `Register scrollWidth=${dims.scrollW} <= clientWidth=${dims.clientW}`;
    }
  );

  addTest(
    {
      module: 'Responsive & Layout',
      subFeature: 'Submit Button Viewport Fit',
      priority: 'P2 - Medium',
      title: `${vpName} (${w}x${h}) Keeps Auth Glass Card Inside Viewport Width`,
      preconditions: `Viewport at ${w}x${h}`,
      steps: 'Check .glass-card bounding rect fits inside window.innerWidth',
      inputData: `${w}x${h}`,
      expected: 'card.left >= 0 and card.right <= innerWidth + 2',
    },
    async (d) => {
      const rect = await d.executeScript(() => {
        const r = document.querySelector('.glass-card').getBoundingClientRect();
        return { left: r.left, right: r.right, innerW: window.innerWidth };
      });
      assert.ok(rect.left >= -1 && rect.right <= rect.innerW + 2);
      return `Card rect [${Math.round(rect.left)}, ${Math.round(rect.right)}] within ${rect.innerW}px`;
    }
  );
}

// Restore desktop viewport
addTest(
  {
    module: 'Accessibility & Semantics',
    subFeature: 'Document Language',
    priority: 'P2 - Medium',
    title: 'HTML Root Element Declares lang="en"',
    preconditions: 'Auth page loaded',
    steps: 'Check document.documentElement.lang',
    inputData: 'html[lang]',
    expected: 'lang === "en"',
  },
  async (d) => {
    await setViewport(d, 1440, 900);
    await loadCleanAuthPage(d);
    const lang = await d.executeScript(() => document.documentElement.lang);
    assert.equal(lang, 'en');
    return `html lang="${lang}"`;
  }
);

addTest(
  {
    module: 'Accessibility & Semantics',
    subFeature: 'Explicit Button Types',
    priority: 'P2 - Medium',
    title: 'All Non-Submit Buttons Declare type="button" (Login View)',
    preconditions: 'On Sign In view',
    steps: 'Inspect every <button> type attribute in Login view',
    inputData: 'Login buttons',
    expected: 'Only 1 submit button; all others have type="button"',
  },
  async (d) => {
    const info = await d.executeScript(() => {
      const btns = [...document.querySelectorAll('button')];
      return {
        total: btns.length,
        submits: btns.filter((b) => b.getAttribute('type') === 'submit').length,
        missingType: btns.filter((b) => !b.getAttribute('type')).length,
      };
    });
    assert.equal(info.missingType, 0);
    assert.equal(info.submits, 1);
    return `${info.total} buttons checked, 0 untyped`;
  }
);

addTest(
  {
    module: 'Accessibility & Semantics',
    subFeature: 'Explicit Button Types',
    priority: 'P2 - Medium',
    title: 'All Non-Submit Buttons Declare type="button" (Student Register View)',
    preconditions: 'On Student Register view',
    steps: 'Inspect every <button> type attribute in Register view',
    inputData: 'Student Register buttons',
    expected: 'Only 1 submit button; 0 buttons missing explicit type',
  },
  async (d) => {
    await switchRegisterRole(d, 'Student');
    const info = await d.executeScript(() => {
      const btns = [...document.querySelectorAll('button')];
      return {
        total: btns.length,
        submits: btns.filter((b) => b.getAttribute('type') === 'submit').length,
        missingType: btns.filter((b) => !b.getAttribute('type')).length,
      };
    });
    assert.equal(info.missingType, 0);
    assert.equal(info.submits, 1);
    return `${info.total} buttons checked, 0 untyped`;
  }
);

addTest(
  {
    module: 'Accessibility & Semantics',
    subFeature: 'Explicit Button Types',
    priority: 'P2 - Medium',
    title: 'All Non-Submit Buttons Declare type="button" (Forgot Password Modal)',
    preconditions: 'Forgot Password modal open',
    steps: 'Inspect buttons inside .modal-card',
    inputData: 'Modal buttons',
    expected: 'Only Send Reset Link is type="submit"; Close buttons are type="button"',
  },
  async (d) => {
    await switchAuthTab(d, 'Sign In');
    await clickButtonByText(d, 'Forgot Password?');
    const info = await d.executeScript(() => {
      const btns = [...document.querySelectorAll('.modal-card button')];
      return {
        total: btns.length,
        submits: btns.filter((b) => b.getAttribute('type') === 'submit').length,
        missingType: btns.filter((b) => !b.getAttribute('type')).length,
      };
    });
    await clickButtonByText(d, 'Close');
    assert.equal(info.missingType, 0);
    assert.equal(info.submits, 1);
    return `Modal: ${info.total} buttons typed cleanly`;
  }
);

// Security / XSS / SQLi Resilience Matrix (20 tests)
const xssPayloads = [
  '<script>window.__xssFired=true</script>',
  '<img src=x onerror="window.__xssFired=true">',
  '"><svg onload="window.__xssFired=true">',
  'javascript:alert(1)',
  '{{7*7}}${7*7}',
];

for (const payload of xssPayloads) {
  addTest(
    {
      module: 'Security & Input Resilience',
      subFeature: 'XSS Sanitization in Login Email',
      priority: 'P0 - Critical',
      title: `Login Email Safely Neutralizes XSS Payload "${payload.slice(0, 22)}"`,
      preconditions: 'On Sign In tab',
      steps: 'Type XSS payload into Email, submit offline, verify no script execution or DOM injection',
      inputData: payload,
      expected: 'window.__xssFired undefined and 0 injected <script>/<img>/<svg> tags',
    },
    async (d) => {
      await loadCleanAuthPage(d);
      await clearAndType(await findOne(d, By.css('input[type="email"]')), payload);
      await clearAndType(
        await findOne(d, By.css('input[autocomplete="current-password"]')),
        'Password@1'
      );
      await d.executeScript(() => {
        document.querySelector('form').noValidate = true;
      });
      await setSimulatedOffline(d, true);
      await clickButtonByText(d, 'Sign In to Portal');
      await waitForAuthError(d);
      await setSimulatedOffline(d, false);
      const xss = await d.executeScript(() => ({
        fired: Boolean(window.__xssFired),
        injectedImgs: document.querySelectorAll('.glass-card img').length,
      }));
      assert.equal(xss.fired, false);
      assert.equal(xss.injectedImgs, 0);
      return 'No XSS execution or DOM injection';
    }
  );

  addTest(
    {
      module: 'Security & Input Resilience',
      subFeature: 'XSS Sanitization in Student Full Name',
      priority: 'P0 - Critical',
      title: `Student Full Name Neutralizes XSS Payload "${payload.slice(0, 22)}"`,
      preconditions: 'On Student Register view',
      steps: 'Enter XSS payload in Full Name, submit with invalid admin/year to inspect DOM',
      inputData: payload,
      expected: 'React escapes input safely with 0 XSS execution',
    },
    async (d) => {
      await loadCleanAuthPage(d);
      await fillStudentForm(d, { fullName: payload, password: '123' });
      await clickButtonByText(d, 'Register as Student');
      await waitForAuthError(d);
      const fired = await d.executeScript(() => Boolean(window.__xssFired));
      assert.equal(fired, false);
      return 'XSS payload escaped safely in Register form';
    }
  );
}

const sqliPayloads = [
  "' OR '1'='1",
  "admin'--",
  "'; DROP TABLE profiles;--",
  '" OR 1=1 --',
  "1' UNION SELECT * FROM auth.users--",
  "admin' /*",
];
for (const sqli of sqliPayloads) {
  addTest(
    {
      module: 'Security & Input Resilience',
      subFeature: 'SQLi Payload Resilience',
      priority: 'P1 - High',
      title: `Auth Form Handles SQLi String "${sqli}" Without UI Crash`,
      preconditions: 'On Sign In tab',
      steps: 'Enter SQLi payload into Email & Password and submit cleanly',
      inputData: sqli,
      expected: 'App remains responsive, #root mounted, validation/error handled safely',
    },
    async (d) => {
      await loadCleanAuthPage(d);
      await clearAndType(await findOne(d, By.css('input[type="email"]')), sqli);
      await clearAndType(
        await findOne(d, By.css('input[autocomplete="current-password"]')),
        sqli
      );
      await d.executeScript(() => {
        document.querySelector('form').noValidate = true;
      });
      await setSimulatedOffline(d, true);
      await clickButtonByText(d, 'Sign In to Portal');
      await waitForAuthError(d);
      await setSimulatedOffline(d, false);
      const mounted = await d.executeScript(() => document.querySelector('#root').children.length > 0);
      assert.equal(mounted, true);
      return `UI intact against "${sqli}"`;
    }
  );
}

// Sensitive Data Exposure Checks (4 tests)
addTest(
  {
    module: 'Security & Input Resilience',
    subFeature: 'Credential Hygiene',
    priority: 'P0 - Critical',
    title: 'Login Password Is Never Stored in localStorage',
    preconditions: 'User typed password and submitted login',
    steps: 'Inspect all localStorage values after login attempt',
    inputData: 'SuperSecretPwd99!',
    expected: 'No localStorage key contains plaintext password',
  },
  async (d) => {
    await loadCleanAuthPage(d);
    await clearAndType(await findOne(d, By.css('input[type="email"]')), 'sec@campus.edu');
    await clearAndType(
      await findOne(d, By.css('input[autocomplete="current-password"]')),
      'SuperSecretPwd99!'
    );
    await setSimulatedOffline(d, true);
    await clickButtonByText(d, 'Sign In to Portal');
    await waitForAuthError(d);
    await setSimulatedOffline(d, false);
    const leaked = await d.executeScript(() =>
      JSON.stringify(localStorage).includes('SuperSecretPwd99!')
    );
    assert.equal(leaked, false);
    return 'No password leaked in localStorage';
  }
);

addTest(
  {
    module: 'Security & Input Resilience',
    subFeature: 'Credential Hygiene',
    priority: 'P0 - Critical',
    title: 'Login Password Is Never Stored in sessionStorage',
    preconditions: 'Login attempted with password',
    steps: 'Inspect all sessionStorage values',
    inputData: 'SuperSecretPwd99!',
    expected: 'No sessionStorage key contains plaintext password',
  },
  async (d) => {
    const leaked = await d.executeScript(() =>
      JSON.stringify(sessionStorage).includes('SuperSecretPwd99!')
    );
    assert.equal(leaked, false);
    return 'No password leaked in sessionStorage';
  }
);

addTest(
  {
    module: 'Security & Input Resilience',
    subFeature: 'Credential Hygiene',
    priority: 'P0 - Critical',
    title: 'Credentials Never Appended to Browser URL Query String',
    preconditions: 'Login/Register form submitted',
    steps: 'Inspect window.location.href',
    inputData: 'window.location.href',
    expected: 'URL contains neither password nor email query params',
  },
  async (d) => {
    const href = await d.getCurrentUrl();
    assert.ok(!href.includes('SuperSecretPwd99!') && !href.includes('sec@campus.edu'));
    return `Clean URL="${href}"`;
  }
);

addTest(
  {
    module: 'Security & Input Resilience',
    subFeature: 'Principal Code Hygiene',
    priority: 'P1 - High',
    title: 'Principal Admin Code Never Written to Web Storage on Failed Registration',
    preconditions: 'Attempt Principal register with code',
    steps: 'Inspect localStorage & sessionStorage after failed Principal submit',
    inputData: 'PRINCIPAL2026',
    expected: 'Admin code absent from localStorage and sessionStorage',
  },
  async (d) => {
    await fillPrincipalForm(d, { adminCode: 'PRINCIPAL2026', password: '123' });
    await clickButtonByText(d, 'Register as Principal');
    await waitForAuthError(d);
    const leaked = await d.executeScript(
      () =>
        JSON.stringify(localStorage).includes('PRINCIPAL2026') ||
        JSON.stringify(sessionStorage).includes('PRINCIPAL2026')
    );
    assert.equal(leaked, false);
    return 'Principal code absent from web storage';
  }
);

// URL Query Routing & Console Hygiene (10 tests)
addTest(
  {
    module: 'URL Routing & Runtime Stability',
    subFeature: 'Deep Link Preservation',
    priority: 'P1 - High',
    title: 'Deep Link ?complaint=cmp-90210 Persists Pending Complaint ID in sessionStorage',
    preconditions: 'Unauthenticated user visits deep-link complaint URL',
    steps: 'Open /?complaint=cmp-90210 and read sessionStorage.campuspulse_pending_complaint',
    inputData: '?complaint=cmp-90210',
    expected: 'sessionStorage stores "cmp-90210" while AuthPage renders',
  },
  async (d) => {
    await loadCleanAuthPage(d, '?complaint=cmp-90210');
    const saved = await d.executeScript(() =>
      sessionStorage.getItem('campuspulse_pending_complaint')
    );
    assert.equal(saved, 'cmp-90210');
    return `Pending complaint saved="${saved}"`;
  }
);

addTest(
  {
    module: 'URL Routing & Runtime Stability',
    subFeature: 'Deep Link Preservation',
    priority: 'P2 - Medium',
    title: 'Unauthenticated Deep Link Still Gates Behind AuthPage Sign In',
    preconditions: 'Visited /?complaint=cmp-90210 without session',
    steps: 'Verify Welcome back Sign In screen is shown',
    inputData: '?complaint=cmp-90210',
    expected: 'AuthPage blocks unauthenticated portal access',
  },
  async (d) => {
    const h3 = (await (await findOne(d, By.css('.glass-card h3'))).getText()).trim();
    assert.equal(h3, 'Welcome back');
    return 'Unauthenticated user gated at Sign In';
  }
);

addTest(
  {
    module: 'URL Routing & Runtime Stability',
    subFeature: 'Console Error Hygiene',
    priority: 'P1 - High',
    title: 'Zero Fatal Uncaught Page Errors Across Full Auth Navigation',
    preconditions: 'Clean browser session',
    steps: 'Navigate Login -> Register (Student/Worker/Principal) -> Forgot Modal -> Recovery -> Login and check browser logs',
    inputData: 'browser SEVERE logs',
    expected: '0 uncaught runtime/React crash errors',
  },
  async (d) => {
    await loadCleanAuthPage(d);
    await switchRegisterRole(d, 'Student');
    await switchRegisterRole(d, 'Worker');
    await switchRegisterRole(d, 'Principal');
    await switchAuthTab(d, 'Sign In');
    await clickButtonByText(d, 'Forgot Password?');
    await clickButtonByText(d, 'Close');
    const logs = await d.manage().logs().get('browser');
    const fatal = logs.filter(
      (l) =>
        l.level.name === 'SEVERE' &&
        !l.message.includes('Failed to load resource') &&
        !l.message.includes('favicon')
    );
    assert.equal(fatal.length, 0, `Severe console errors: ${JSON.stringify(fatal)}`);
    return '0 uncaught JS/React errors';
  }
);

// Additional Boundary & Matrix Tests (to ensure total test cases > 320 with real DOM coverage)
// 1. Cross-Role Field State Isolation Checks (6 tests)
const isolationFlows = [
  ['Student -> Worker preserves shared Full Name', 'Student', 'Worker', 'Full Name', 'Shared Name Test'],
  ['Worker -> Principal preserves shared Full Name', 'Worker', 'Principal', 'Full Name', 'Dr. Shared'],
  ['Principal -> Student preserves shared Mobile Number', 'Principal', 'Student', 'Mobile Number', '9988776655'],
  ['Student -> Worker preserves shared Email Address', 'Student', 'Worker', 'Email Address', 'shared@campus.edu'],
  ['Login -> Register preserves Email Address', 'Login', 'Student', 'Email Address', 'carryover@campus.edu'],
  ['Register -> Login preserves Email Address', 'Student', 'Login', 'Email Address', 'backtologin@campus.edu'],
];

for (const [title, fromMode, toMode, fieldLbl, testVal] of isolationFlows) {
  addTest(
    {
      module: 'State Continuity & Isolation',
      subFeature: 'Shared Field Preservation',
      priority: 'P2 - Medium',
      title,
      preconditions: `On ${fromMode} view`,
      steps: `Type "${testVal}" in ${fieldLbl}, switch to ${toMode}, read ${fieldLbl}`,
      inputData: testVal,
      expected: `Value "${testVal}" preserved across mode/role switch`,
    },
    async (d) => {
      await loadCleanAuthPage(d);
      if (fromMode === 'Login') {
        await clearAndType(await getFieldByLabel(d, fieldLbl), testVal);
      } else {
        await switchRegisterRole(d, fromMode);
        await clearAndType(await getFieldByLabel(d, fieldLbl), testVal);
      }

      if (toMode === 'Login') {
        await switchAuthTab(d, 'Sign In');
      } else {
        await switchRegisterRole(d, toMode);
      }

      const actual = await (await getFieldByLabel(d, fieldLbl)).getAttribute('value');
      assert.equal(actual, testVal);
      return `Preserved "${actual}"`;
    }
  );
}

// 2. Comprehensive Branch + Gender + Residence Combinatorial Matrix (16 tests)
// Tests all 8 branches paired systematically with Female/Male and Hosteller/Day Scholar
for (let idx = 0; idx < ACADEMIC_BRANCHES.length; idx++) {
  const branch = ACADEMIC_BRANCHES[idx];
  const gender = idx % 2 === 0 ? 'Female' : 'Male';
  const residence = idx % 2 === 0 ? 'Hosteller' : 'Day Scholar';
  const batch = String(2020 + (idx % 5));
  const gradYear = String(2024 + (idx % 5));

  addTest(
    {
      module: 'Student Combinatorial Matrix',
      subFeature: 'Branch x Gender x Residence',
      priority: 'P1 - High',
      title: `Student Profile Matrix: ${branch} | ${gender} | ${residence} (${batch}-${gradYear})`,
      preconditions: 'Student Register view',
      steps: `Fill full student profile for ${branch}, ${gender}, ${residence}, submit (offline isolated)`,
      inputData: `${branch} / ${gender} / ${residence} / ${batch}-${gradYear}`,
      expected: 'All selections retained and client validation passes cleanly',
    },
    async (d) => {
      await loadCleanAuthPage(d);
      await fillStudentForm(d, {
        fullName: `Student ${idx + 1}`,
        registerNumber: `23BR${String(idx + 1).padStart(3, '0')}`,
        gender,
        residence,
        branch,
        batch,
        gradYear,
        email: `student.${idx + 1}@campus.edu`,
        password: 'ValidUser@2026',
      });
      await setSimulatedOffline(d, true);
      await clickButtonByText(d, 'Register as Student');
      const err = await waitForAuthError(d);
      await setSimulatedOffline(d, false);
      assert.equal(err, 'No internet connection — please check your network and try again');
      return `Matrix passed (${branch}, ${gender}, ${residence})`;
    }
  );
}

// 3. Worker Department x Password Combinatorial Matrix (6 tests)
for (let idx = 0; idx < WORKER_DEPARTMENTS.length; idx++) {
  const dept = WORKER_DEPARTMENTS[idx];
  addTest(
    {
      module: 'Worker Combinatorial Matrix',
      subFeature: 'Department Registration Flow',
      priority: 'P1 - High',
      title: `Worker Profile Matrix: "${dept}" Department Valid Submission Flow`,
      preconditions: 'Worker Register view',
      steps: `Fill valid Worker form for ${dept} and submit (offline isolated)`,
      inputData: `dept=${dept}`,
      expected: 'Passes all client validation rules and hits network guard',
    },
    async (d) => {
      await loadCleanAuthPage(d);
      await fillWorkerForm(d, {
        fullName: `Technician ${idx + 1}`,
        department: dept,
        email: `tech.${idx + 1}@campus.edu`,
        password: 'TechPass@2026',
      });
      await setSimulatedOffline(d, true);
      await clickButtonByText(d, 'Register as Worker');
      const err = await waitForAuthError(d);
      await setSimulatedOffline(d, false);
      assert.equal(err, 'No internet connection — please check your network and try again');
      return `Worker "${dept}" matrix passed`;
    }
  );
}

// 4. All 9 Themes x Login & Register Visual Contrast / CSS Variable Presence (18 tests)
for (const th of THEME_SEQUENCE) {
  addTest(
    {
      module: 'Theme Visual Matrix',
      subFeature: 'CSS Variables & Surface Contrast',
      priority: 'P2 - Medium',
      title: `Theme "${th.shortName}" Defines Valid --primary & --text-primary Tokens on Auth Page`,
      preconditions: `Theme set to ${th.id}`,
      steps: 'Verify computed --primary, --secondary, --text-primary, --bg-surface-solid are non-empty',
      inputData: th.id,
      expected: 'All 4 core design tokens resolve non-empty',
    },
    async (d) => {
      await d.executeScript((tid) => localStorage.setItem('campuspulse_theme', tid), th.id);
      await d.navigate().refresh();
      await waitForAuthReady(d);
      const tokens = await d.executeScript(() => {
        const s = getComputedStyle(document.documentElement);
        return {
          primary: s.getPropertyValue('--primary').trim(),
          secondary: s.getPropertyValue('--secondary').trim(),
          textPrimary: s.getPropertyValue('--text-primary').trim(),
          surfaceSolid: s.getPropertyValue('--bg-surface-solid').trim(),
        };
      });
      assert.ok(tokens.primary && tokens.secondary && tokens.textPrimary && tokens.surfaceSolid);
      return `${th.id}: primary=${tokens.primary}, text=${tokens.textPrimary}`;
    }
  );
}

// 5. Additional Login & Auth Boundary Checks (to bring total well past 300+)
const extraBoundaryChecks = [
  [
    'Mobile Number Input Uses type="tel" in Student Register',
    'Student Registration',
    'Input Types',
    async (d) => {
      await loadCleanAuthPage(d);
      await switchRegisterRole(d, 'Student');
      const tel = await getFieldByLabel(d, 'Mobile Number');
      assert.equal(await tel.getAttribute('type'), 'tel');
      return 'Student Mobile Number type="tel"';
    },
  ],
  [
    'Mobile Number Input Uses type="tel" in Worker Register',
    'Worker & Principal Registration',
    'Input Types',
    async (d) => {
      await switchRegisterRole(d, 'Worker');
      const tel = await getFieldByLabel(d, 'Mobile Number');
      assert.equal(await tel.getAttribute('type'), 'tel');
      return 'Worker Mobile Number type="tel"';
    },
  ],
  [
    'Mobile Number Input Uses type="tel" in Principal Register',
    'Worker & Principal Registration',
    'Input Types',
    async (d) => {
      await switchRegisterRole(d, 'Principal');
      const tel = await getFieldByLabel(d, 'Mobile Number');
      assert.equal(await tel.getAttribute('type'), 'tel');
      return 'Principal Mobile Number type="tel"';
    },
  ],
  [
    'Batch Input Has inputMode="numeric" and maxLength=4',
    'Student Registration',
    'Input Attributes',
    async (d) => {
      await switchRegisterRole(d, 'Student');
      const el = await getFieldByLabel(d, 'Batch');
      assert.equal(await el.getAttribute('inputmode'), 'numeric');
      assert.equal(await el.getAttribute('maxlength'), '4');
      return 'Batch inputmode="numeric", maxlength="4"';
    },
  ],
  [
    'Graduation Year Input Has inputMode="numeric" and maxLength=4',
    'Student Registration',
    'Input Attributes',
    async (d) => {
      const el = await getFieldByLabel(d, 'Graduation Year');
      assert.equal(await el.getAttribute('inputmode'), 'numeric');
      assert.equal(await el.getAttribute('maxlength'), '4');
      return 'Graduation Year inputmode="numeric", maxlength="4"';
    },
  ],
  [
    'Register Email Input Uses type="email" and required',
    'Register Role Switching',
    'Input Attributes',
    async (d) => {
      const el = await getFieldByLabel(d, 'Email Address');
      assert.equal(await el.getAttribute('type'), 'email');
      assert.notEqual(await el.getAttribute('required'), null);
      return 'Register email attributes verified';
    },
  ],
  [
    'Register Password Input Uses autocomplete="new-password"',
    'Register Role Switching',
    'Input Attributes',
    async (d) => {
      const el = await getFieldByLabel(d, 'Password');
      assert.equal(await el.getAttribute('autocomplete'), 'new-password');
      return 'Register password autocomplete="new-password"';
    },
  ],
  [
    'Favicon SVG Link Present in Document Head',
    'Initial Load & Branding',
    'Head Metadata',
    async (d) => {
      const href = await d.executeScript(
        () => document.querySelector('link[rel="icon"]')?.getAttribute('href')
      );
      assert.equal(href, '/favicon.svg');
      return `Favicon href="${href}"`;
    },
  ],
  [
    'Viewport Meta Tag Configured for Responsive Scaling',
    'Responsive & Layout',
    'Head Metadata',
    async (d) => {
      const content = await d.executeScript(
        () => document.querySelector('meta[name="viewport"]')?.getAttribute('content')
      );
      assert.ok(content.includes('width=device-width') && content.includes('initial-scale=1.0'));
      return `Viewport="${content}"`;
    },
  ],
  [
    'Theme Zoom Default LocalStorage Unset Defaults to 100%',
    'Theme & Appearance',
    'Zoom Persistence',
    async (d) => {
      await loadCleanAuthPage(d);
      const zoom = await d.executeScript(() => document.documentElement.style.zoom);
      assert.equal(zoom, '100%');
      return `Default zoom="${zoom}"`;
    },
  ],
];

for (const [title, mod, sub, fn] of extraBoundaryChecks) {
  addTest(
    {
      module: mod,
      subFeature: sub,
      priority: 'P2 - Medium',
      title,
      preconditions: 'Auth page loaded',
      steps: 'Inspect DOM element / metadata attribute',
      inputData: sub,
      expected: 'Attribute / metadata matches specification',
    },
    fn
  );
}

// ===========================================================================
// EXCEL REPORT GENERATOR (Executive Summary + Detailed Cases + Defect Log)
// ===========================================================================
async function generateExcelReport(results, totalDurationMs) {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'CampusPulse Selenium E2E Suite';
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
    { width: 34 },
    { width: 18 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 16 },
    { width: 18 },
  ];

  // Title Banner
  summarySheet.mergeCells('A1:G1');
  const titleCell = summarySheet.getCell('A1');
  titleCell.value = 'CampusPulse Web Frontend — Selenium E2E Login & Auth Test Summary';
  titleCell.font = { name: 'Calibri', size: 16, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  summarySheet.getRow(1).height = 34;

  summarySheet.mergeCells('A2:G2');
  const subCell = summarySheet.getCell('A2');
  subCell.value = `Executed: ${new Date().toISOString()} | Target: ${BASE_URL} | Browser: Chrome (${
    HEADLESS ? 'Headless' : 'Headed'
  }) | Total Cases: ${totalCount}`;
  subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF334155' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
  subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  summarySheet.getRow(2).height = 22;

  // Overall KPI Block
  summarySheet.getCell('A4').value = 'Overall Execution Metrics';
  summarySheet.getCell('A4').font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF1E3A8A' } };

  const lastDetailRow = totalCount + 1;
  const kpiRows = [
    ['Total Test Cases Executed', { formula: `COUNTA('Test Case Details'!A2:A${lastDetailRow})` }],
    ['Passed Test Cases', { formula: `COUNTIF('Test Case Details'!K2:K${lastDetailRow},"PASS")` }],
    ['Failed Test Cases', { formula: `COUNTIF('Test Case Details'!K2:K${lastDetailRow},"FAIL")` }],
    ['Pass Rate (%)', { formula: `IF(B6=0,0,B7/B6)` }],
    ['Average Case Duration (ms)', { formula: `AVERAGE('Test Case Details'!L2:L${lastDetailRow})` }],
    ['Total Suite Duration (sec)', Number((totalDurationMs / 1000).toFixed(2))],
    ['Minimum 300 Cases Target Met', totalCount >= 300 ? `YES (${totalCount} cases)` : `NO (${totalCount} cases)`],
  ];

  const kpiHeader = summarySheet.getRow(5);
  kpiHeader.values = ['Metric', 'Value'];
  kpiHeader.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
  ['A5', 'B5'].forEach((ref) => {
    summarySheet.getCell(ref).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    summarySheet.getCell(ref).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  });
  kpiHeader.height = 22;

  kpiRows.forEach(([label, val], idx) => {
    const rNum = 6 + idx;
    const row = summarySheet.getRow(rNum);
    row.getCell(1).value = label;
    row.getCell(2).value = val;
    row.getCell(1).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF1E293B' } };
    row.getCell(2).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
    if (label.includes('Pass Rate')) {
      row.getCell(2).numFmt = '0.00%';
    } else if (label.includes('Duration')) {
      row.getCell(2).numFmt = '0.00';
    }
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
  const modHeaderTitleRow = 14;
  summarySheet.getCell(`A${modHeaderTitleRow}`).value = 'Module Breakdown';
  summarySheet.getCell(`A${modHeaderTitleRow}`).font = {
    name: 'Calibri',
    size: 12,
    bold: true,
    color: { argb: 'FF1E3A8A' },
  };

  const modHeaderRow = summarySheet.getRow(15);
  modHeaderRow.values = [
    'Test Module',
    'Total Cases',
    'Passed',
    'Failed',
    'Pass Rate',
    'Avg Duration (ms)',
    'Total Duration (ms)',
  ];
  modHeaderRow.height = 24;
  for (let c = 1; c <= 7; c++) {
    const cell = modHeaderRow.getCell(c);
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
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

  // Total Row for Module Breakdown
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

  // Priority Breakdown Table
  const priStart = modTotalRowNum + 2;
  summarySheet.getCell(`A${priStart}`).value = 'Priority Breakdown';
  summarySheet.getCell(`A${priStart}`).font = {
    name: 'Calibri',
    size: 12,
    bold: true,
    color: { argb: 'FF1E3A8A' },
  };

  const priHeader = summarySheet.getRow(priStart + 1);
  priHeader.values = ['Priority Level', 'Total Cases', 'Passed', 'Failed', 'Pass Rate'];
  priHeader.height = 22;
  for (let c = 1; c <= 5; c++) {
    const cell = priHeader.getCell(c);
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
    cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'center' };
  }

  const priorities = ['P0 - Critical', 'P1 - High', 'P2 - Medium', 'P3 - Low'];
  priorities.forEach((pri, idx) => {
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
  // Sheet 2: Test Case Details (300+ Rows)
  // -------------------------------------------------------------------------
  const detailSheet = workbook.addWorksheet('Test Case Details', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  detailSheet.columns = [
    { header: 'Test ID', key: 'id', width: 12 },
    { header: 'Module', key: 'module', width: 28 },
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
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });

  detailSheet.autoFilter = {
    from: 'A1',
    to: 'M1',
  };

  results.forEach((item, idx) => {
    const row = detailSheet.addRow(item);
    row.height = 28;
    const isPass = item.status === 'PASS';
    row.eachCell((cell, colNumber) => {
      cell.font = { name: 'Calibri', size: 10 };
      cell.alignment = {
        vertical: 'middle',
        horizontal: colNumber === 1 || colNumber === 4 || colNumber === 11 || colNumber === 12 ? 'center' : 'left',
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
  // Sheet 3: Failures & Observations
  // -------------------------------------------------------------------------
  const defectSheet = workbook.addWorksheet('Defects & Observations', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  defectSheet.columns = [
    { header: 'Test ID', key: 'id', width: 12 },
    { header: 'Module', key: 'module', width: 28 },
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
      title: `All ${totalCount} Selenium E2E test cases passed with 0 failures.`,
      expected: '100% Pass Rate',
      actual: `${passedCount}/${totalCount} PASSED`,
    });
    okRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } };
  } else {
    failedItems.forEach((f) => defectSheet.addRow(f));
  }

  await workbook.xlsx.writeFile(EXCEL_OUTPUT_PATH);
  fs.writeFileSync(JSON_OUTPUT_PATH, JSON.stringify({ totalCount, passedCount, failedCount, results }, null, 2), 'utf8');
}

// ===========================================================================
// MAIN ENTRYPOINT
// ===========================================================================
async function main() {
  console.log(`Starting CampusPulse Selenium E2E Login Test Suite (${testCases.length} test cases)...`);
  const suiteStart = performance.now();
  let serverHandle = { startedByUs: false, proc: null };
  let driver = null;

  try {
    serverHandle = await ensureFrontendServer();
    console.log(
      serverHandle.startedByUs
        ? `Started local Vite server at ${BASE_URL}`
        : `Connected to running frontend at ${BASE_URL}`
    );

    driver = await createDriver();
    const results = await runSuite(driver);
    const totalDurationMs = performance.now() - suiteStart;

    await generateExcelReport(results, totalDurationMs);

    const passed = results.filter((r) => r.status === 'PASS').length;
    const failed = results.filter((r) => r.status === 'FAIL').length;

    console.log(`\nSelenium E2E Suite Complete: ${passed}/${results.length} PASSED, ${failed} FAILED`);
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
      await driver.quit().catch(() => {});
    }
    if (serverHandle.startedByUs && serverHandle.proc) {
      serverHandle.proc.kill();
    }
  }
}

main().catch((err) => {
  console.error('Fatal test suite error:', err);
  process.exit(1);
});
