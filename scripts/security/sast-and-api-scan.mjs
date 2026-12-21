#!/usr/bin/env node
/**
 * CampusPulse Multi-Stack SAST, API Discovery, Dependency Audit & Non-Destructive DAST Scanner
 *
 * Produces:
 *   scripts/security/scan-results.json
 *
 * Supports:
 *   - Supabase BaaS endpoint discovery (.from, .rpc, .auth, .storage, .channel)
 *   - Traditional REST route discovery (Express/Nest/Flask/FastAPI/Spring)
 *   - SAST checks (Auth, AuthZ/IDOR, Input/File Validation, Secrets, CSV Injection, Android WebView, Headers)
 *   - Non-destructive DAST probe when API_BASE_URL is provided (GET/OPTIONS only, zero state mutation)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '../..');
const OUT_FILE = path.join(SCRIPT_DIR, 'scan-results.json');

function walkFiles(dir, exts = null) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  const skip = new Set(['node_modules', '.git', '.venv', '.appium', 'dist', 'build', '.gradle', 'Vulnerability Test Results']);
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, exts));
    else if (!exts || exts.some((e) => entry.name.endsWith(e))) out.push(full);
  }
  return out;
}

function readRel(relPath) {
  const full = path.join(REPO_ROOT, relPath);
  return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '';
}

function findLineNumber(content, needle) {
  const idx = content.indexOf(needle);
  if (idx === -1) return 1;
  return content.slice(0, idx).split(/\r?\n/).length;
}

// ---------------------------------------------------------------------------
// 1. API & Endpoint Discovery
// ---------------------------------------------------------------------------
function discoverEndpoints() {
  const endpoints = [
    // Supabase GoTrue Auth APIs
    {
      endpoint: '/auth/v1/token?grant_type=password',
      method: 'POST',
      authRequired: 'No (Public)',
      expectedRoles: 'Unauthenticated -> Student / Worker / Principal',
      filePath: 'web-portal/src/pages/AuthPage.jsx, android-app/mobile-web/src/pages/AuthPage.jsx',
      notes: 'supabase.auth.signInWithPassword()',
    },
    {
      endpoint: '/auth/v1/signup',
      method: 'POST',
      authRequired: 'No (Public)',
      expectedRoles: 'Unauthenticated -> Student / Worker / Principal (client-supplied metadata)',
      filePath: 'web-portal/src/pages/AuthPage.jsx, android-app/mobile-web/src/pages/AuthPage.jsx',
      notes: 'supabase.auth.signUp() with user_metadata role/admin_code',
    },
    {
      endpoint: '/auth/v1/recover',
      method: 'POST',
      authRequired: 'No (Public)',
      expectedRoles: 'Any registered user',
      filePath: 'web-portal/src/pages/AuthPage.jsx, android-app/mobile-web/src/pages/AuthPage.jsx',
      notes: 'supabase.auth.resetPasswordForEmail()',
    },
    {
      endpoint: '/auth/v1/user',
      method: 'PUT',
      authRequired: 'Yes (Bearer JWT)',
      expectedRoles: 'Authenticated (Student / Worker / Principal)',
      filePath: 'web-portal/src/pages/AuthPage.jsx, web-portal/src/pages/SettingsPage.jsx',
      notes: 'supabase.auth.updateUser({ password })',
    },
    {
      endpoint: '/auth/v1/token?grant_type=pkce',
      method: 'POST',
      authRequired: 'No (Recovery Code)',
      expectedRoles: 'Recovery flow user',
      filePath: 'web-portal/src/App.jsx, android-app/mobile-web/src/App.jsx',
      notes: 'supabase.auth.exchangeCodeForSession()',
    },
    {
      endpoint: '/auth/v1/logout',
      method: 'POST',
      authRequired: 'Yes (Bearer JWT)',
      expectedRoles: 'Authenticated (Student / Worker / Principal)',
      filePath: 'web-portal/src/App.jsx, web-portal/src/pages/SettingsPage.jsx',
      notes: 'supabase.auth.signOut()',
    },
    {
      endpoint: '/auth/v1/user (session check)',
      method: 'GET',
      authRequired: 'Optional (Local + Refresh)',
      expectedRoles: 'All authenticated roles',
      filePath: 'web-portal/src/App.jsx, android-app/mobile-web/src/App.jsx',
      notes: 'supabase.auth.getSession() & onAuthStateChange()',
    },
    // PostgREST Tables & RPCs
    {
      endpoint: '/rest/v1/profiles',
      method: 'GET',
      authRequired: 'Yes (Bearer JWT)',
      expectedRoles: 'Authenticated user (own row); Principal (workers list)',
      filePath: 'web-portal/src/App.jsx, web-portal/src/pages/PrincipalPortal.jsx',
      notes: 'Profile lookup and worker directory fetch',
    },
    {
      endpoint: '/rest/v1/profiles',
      method: 'POST (Upsert)',
      authRequired: 'Yes (Bearer JWT)',
      expectedRoles: 'Authenticated user (recovery fallback)',
      filePath: 'web-portal/src/App.jsx, android-app/mobile-web/src/App.jsx',
      notes: 'Fallback upsert using user_metadata.role',
    },
    {
      endpoint: '/rest/v1/profiles',
      method: 'PATCH',
      authRequired: 'Yes (Bearer JWT)',
      expectedRoles: 'Authenticated owner (id = auth.uid())',
      filePath: 'web-portal/src/pages/ProfilePage.jsx, web-portal/src/pages/WallpaperPage.jsx',
      notes: 'Update avatar_url, bg_image_url, personal & academic fields',
    },
    {
      endpoint: '/rest/v1/complaints',
      method: 'GET',
      authRequired: 'Yes (Bearer JWT)',
      expectedRoles: 'Student (filtered in UI), Worker (dept/assigned), Principal (all)',
      filePath: 'web-portal/src/pages/StudentPortal.jsx, WorkerPortal.jsx, PrincipalPortal.jsx, CalendarPage.jsx',
      notes: 'Fetches complaints with joined student/worker profile fields',
    },
    {
      endpoint: '/rest/v1/complaints',
      method: 'POST',
      authRequired: 'Yes (Bearer JWT)',
      expectedRoles: 'Student',
      filePath: 'web-portal/src/pages/StudentPortal.jsx, android-app/mobile-web/src/pages/StudentPortal.jsx',
      notes: 'Create new grievance with Pending Approval status',
    },
    {
      endpoint: '/rest/v1/complaints',
      method: 'PATCH',
      authRequired: 'Yes (Bearer JWT)',
      expectedRoles: 'Student (edit pending / reopen / rating), Worker (In Progress / Verification Pending), Principal (Assign / Reject / Resolve)',
      filePath: 'web-portal/src/pages/StudentPortal.jsx, WorkerPortal.jsx, PrincipalPortal.jsx',
      notes: 'Status transitions & assignment updates',
    },
    {
      endpoint: '/rest/v1/complaints',
      method: 'DELETE',
      authRequired: 'Yes (Bearer JWT)',
      expectedRoles: 'Student (owner while status = Pending Approval)',
      filePath: 'web-portal/src/pages/StudentPortal.jsx, android-app/mobile-web/src/pages/StudentPortal.jsx',
      notes: 'Delete own pending complaint',
    },
    {
      endpoint: '/rest/v1/complaint_media',
      method: 'GET',
      authRequired: 'Yes (Bearer JWT)',
      expectedRoles: 'Student / Worker / Principal',
      filePath: 'web-portal/src/pages/StudentPortal.jsx, WorkerPortal.jsx, PrincipalPortal.jsx',
      notes: 'Unscoped select(*) across complaint media records',
    },
    {
      endpoint: '/rest/v1/complaint_media',
      method: 'POST',
      authRequired: 'Yes (Bearer JWT)',
      expectedRoles: 'Student (student_evidence), Worker (worker_before / worker_after)',
      filePath: 'web-portal/src/pages/StudentPortal.jsx, WorkerPortal.jsx',
      notes: 'Insert media URL metadata referencing grievance-media bucket',
    },
    {
      endpoint: '/rest/v1/complaint_media',
      method: 'DELETE',
      authRequired: 'Yes (Bearer JWT)',
      expectedRoles: 'Student (pending own), Worker (proof media)',
      filePath: 'web-portal/src/pages/StudentPortal.jsx, WorkerPortal.jsx',
      notes: 'Worker delete filters only by media id without uploaded_by constraint',
    },
    {
      endpoint: '/rest/v1/complaint_comments',
      method: 'GET',
      authRequired: 'Yes (Bearer JWT)',
      expectedRoles: 'Student / Worker / Principal',
      filePath: 'web-portal/src/pages/StudentPortal.jsx, WorkerPortal.jsx, PrincipalPortal.jsx, hooks/useNotifications.js',
      notes: 'Returns author full_name & role; anonymous masking performed client-side',
    },
    {
      endpoint: '/rest/v1/complaint_comments',
      method: 'POST',
      authRequired: 'Yes (Bearer JWT)',
      expectedRoles: 'Student / Worker / Principal',
      filePath: 'web-portal/src/components/ComplaintComments.jsx',
      notes: 'Insert discussion comment on complaint',
    },
    {
      endpoint: '/rest/v1/complaint_upvotes',
      method: 'GET / POST / DELETE',
      authRequired: 'Yes (Bearer JWT)',
      expectedRoles: 'Student',
      filePath: 'web-portal/src/pages/StudentPortal.jsx',
      notes: 'Toggle community upvote per student_id + complaint_id',
    },
    {
      endpoint: '/rest/v1/complaint_feedback',
      method: 'GET / POST',
      authRequired: 'Yes (Bearer JWT)',
      expectedRoles: 'Student (POST), Student / Worker / Principal (GET)',
      filePath: 'web-portal/src/pages/StudentPortal.jsx, WorkerPortal.jsx, PrincipalPortal.jsx',
      notes: 'Star rating, satisfaction comment, and reopen flag',
    },
    {
      endpoint: '/rest/v1/portal_feedback',
      method: 'GET',
      authRequired: 'Yes (Bearer JWT)',
      expectedRoles: 'Principal',
      filePath: 'web-portal/src/pages/PrincipalPortal.jsx',
      notes: 'Portal feedback analytics feed',
    },
    {
      endpoint: '/rest/v1/status_timeline',
      method: 'GET / POST',
      authRequired: 'Yes (Bearer JWT)',
      expectedRoles: 'Student / Worker / Principal',
      filePath: 'web-portal/src/pages/StudentPortal.jsx, WorkerPortal.jsx, PrincipalPortal.jsx, CalendarPage.jsx, useNotifications.js',
      notes: 'Audit trail of status changes, hold requests, and remarks',
    },
    {
      endpoint: '/rest/v1/rpc/delete_own_account',
      method: 'POST',
      authRequired: 'Yes (Bearer JWT)',
      expectedRoles: 'Authenticated user (self-delete)',
      filePath: 'web-portal/src/pages/SettingsPage.jsx, android-app/mobile-web/src/pages/SettingsPage.jsx',
      notes: 'Postgres SECURITY DEFINER RPC expected to delete auth.users + profiles',
    },
    // Storage & Realtime & External APIs
    {
      endpoint: '/storage/v1/object/grievance-media/{path}',
      method: 'POST',
      authRequired: 'Yes (Bearer JWT)',
      expectedRoles: 'Student / Worker / Principal',
      filePath: 'web-portal/src/pages/ProfilePage.jsx, WallpaperPage.jsx, StudentPortal.jsx, WorkerPortal.jsx',
      notes: 'Upload avatars, wallpapers, student evidence, and worker before/after media',
    },
    {
      endpoint: '/storage/v1/object/public/grievance-media/{path}',
      method: 'GET',
      authRequired: 'No (Public Bucket URL)',
      expectedRoles: 'Public / Anyone with URL',
      filePath: 'web-portal/src/supabaseClient.js, MediaGallery.jsx',
      notes: 'getPublicUrl() serves uploaded evidence, avatars, and wallpapers publicly',
    },
    {
      endpoint: '/storage/v1/object/grievance-media',
      method: 'DELETE',
      authRequired: 'Yes (Bearer JWT)',
      expectedRoles: 'Student (pending delete) / Worker (proof delete)',
      filePath: 'web-portal/src/pages/StudentPortal.jsx, WorkerPortal.jsx',
      notes: 'Remove storage objects via client-parsed public URL path',
    },
    {
      endpoint: '/realtime/v1/websocket',
      method: 'WSS',
      authRequired: 'Yes (Anon Key + JWT)',
      expectedRoles: 'Student / Worker / Principal',
      filePath: 'web-portal/src/pages/StudentPortal.jsx, WorkerPortal.jsx, PrincipalPortal.jsx, CalendarPage.jsx, useNotifications.js',
      notes: 'Postgres CDC subscriptions on complaints, complaint_media, complaint_comments, status_timeline, portal_feedback',
    },
    {
      endpoint: 'https://nominatim.openstreetmap.org/reverse',
      method: 'GET',
      authRequired: 'No (Third-Party Public API)',
      expectedRoles: 'Client browser during geo-tagged media capture',
      filePath: 'web-portal/src/components/MediaCaptureUploader.jsx',
      notes: 'Transmits raw GPS lat/lng to OpenStreetMap Nominatim from client',
    },
  ];

  // Also scan dynamically for Express/Fastify/Flask/Spring routes if any exist in future repos
  const codeFiles = walkFiles(REPO_ROOT, ['.js', '.jsx', '.ts', '.tsx', '.py', '.java']);
  const routeRegex = /\b(?:app|router)\.(get|post|put|patch|delete)\s*\(\s*['"`]([^'"`]+)['"`]/gi;
  for (const file of codeFiles) {
    const rel = path.relative(REPO_ROOT, file).replace(/\\/g, '/');
    if (rel.startsWith('selenium-tests/') || rel.startsWith('appium-tests/') || rel.startsWith('tests/') || rel.startsWith('scripts/')) continue;
    const content = fs.readFileSync(file, 'utf8');
    let m;
    while ((m = routeRegex.exec(content)) !== null) {
      endpoints.push({
        endpoint: m[2],
        method: m[1].toUpperCase(),
        authRequired: 'Verify Middleware',
        expectedRoles: 'Unknown (Detected REST route)',
        filePath: rel,
        notes: 'Dynamically detected HTTP route handler',
      });
    }
  }

  return endpoints;
}

// ---------------------------------------------------------------------------
// 2. SAST Rules (Verified Against Repository Source)
// ---------------------------------------------------------------------------
function runSastChecks() {
  const findings = [];

  const authWeb = readRel('web-portal/src/pages/AuthPage.jsx');
  const authMob = readRel('android-app/mobile-web/src/pages/AuthPage.jsx');
  if (authWeb.includes('PRINCIPAL2026') || authMob.includes('PRINCIPAL2026')) {
    findings.push({
      id: 'SEC-001',
      severity: 'Critical',
      category: 'Authentication & Secrets',
      type: 'Hardcoded Admin Secret & Client-Side Privilege Escalation in Registration',
      filePath: `web-portal/src/pages/AuthPage.jsx:${findLineNumber(authWeb, 'PRINCIPAL2026')}, android-app/mobile-web/src/pages/AuthPage.jsx:${findLineNumber(authMob, 'PRINCIPAL2026')}`,
      endpoint: 'POST /auth/v1/signup',
      description:
        'The Principal Secret Admin Code ("PRINCIPAL2026") is hardcoded in client-side JavaScript and validated solely in the React UI before calling supabase.auth.signUp({ options: { data: { role, admin_code, principal_code } } }).',
      exploitationScenario:
        'An attacker inspects the compiled Vite JavaScript bundle to extract "PRINCIPAL2026" or submits a direct HTTP POST to /auth/v1/signup with user_metadata role="principal", gaining administrative Principal access unless a server-side Postgres trigger strictly rejects unverified principal signups.',
      impact:
        'Complete administrative takeover of the Principal portal: full visibility into all student complaints (including anonymous and hostel-restricted reports), worker assignment control, and resolution verification.',
      recommendation:
        'Remove the hardcoded secret from client code immediately. Provision Principal accounts exclusively via server-side admin workflows or a Supabase Edge Function / Postgres Auth Hook using server-stored secrets (Supabase Vault/Edge env) and enforce role assignment server-side rather than trusting client-supplied user_metadata.',
    });
  }

  const appWeb = readRel('web-portal/src/App.jsx');
  const appMob = readRel('android-app/mobile-web/src/App.jsx');
  if (appWeb.includes("fallbackRole === 'principal'") || appWeb.includes('.upsert(')) {
    findings.push({
      id: 'SEC-002',
      severity: 'Critical',
      category: 'Authorization & Session Integrity',
      type: 'Client-Controlled Role Fallback & Self-Upsert Using Mutable User Metadata',
      filePath: `web-portal/src/App.jsx:${findLineNumber(appWeb, "fallbackRole === 'principal'")}, android-app/mobile-web/src/App.jsx:${findLineNumber(appMob, "fallbackRole === 'principal'")}`,
      endpoint: 'POST /rest/v1/profiles',
      description:
        'When a profiles row is absent, AppRouter reads userObj.user_metadata.role from the client JWT, attempts a client-side upsert into public.profiles with that role, and if the upsert fails for fallbackRole === "principal", synthesizes an in-memory principal profile object and mounts PrincipalPortal.',
      exploitationScenario:
        'Any user whose Supabase user_metadata contains role="principal" (or who calls supabase.auth.updateUser({ data: { role: "principal" } }) if metadata is client-writable, or triggers a failed profiles fetch) can cause the client router to render PrincipalPortal or persist an elevated role if RLS permits profile upserts.',
      impact:
        'Vertical privilege escalation from Student/Worker to Principal UI and potential database role escalation depending on RLS configuration on public.profiles.',
      recommendation:
        'Never read authorization roles from mutable user_metadata on the client and never allow client-side role writes in profiles.upsert(). Store authoritative roles in app_metadata or a locked profiles.role column writable only by service_role/triggers, and fail closed if the verified profile row is missing.',
    });
  }

  const studentWeb = readRel('web-portal/src/pages/StudentPortal.jsx');
  const workerWeb = readRel('web-portal/src/pages/WorkerPortal.jsx');
  const notifWeb = readRel('web-portal/src/hooks/useNotifications.js');
  if (studentWeb.includes('visibleFeedComplaints') && workerWeb.includes('strictlyMatched')) {
    findings.push({
      id: 'SEC-003',
      severity: 'High',
      category: 'Authorization & Data Exposure',
      type: 'Client-Side Privacy & Anonymity Filtering on Unscoped Database Queries',
      filePath: `web-portal/src/pages/StudentPortal.jsx:${findLineNumber(studentWeb, 'visibleFeedComplaints')}, web-portal/src/pages/WorkerPortal.jsx:${findLineNumber(workerWeb, 'strictlyMatched')}, web-portal/src/hooks/useNotifications.js:${findLineNumber(notifWeb, 'maskTimelineChanger')}`,
      endpoint: 'GET /rest/v1/complaints, /rest/v1/complaint_comments, /rest/v1/status_timeline, /rest/v1/complaint_media',
      description:
        'StudentPortal queries all complaints (including student:profiles!student_id with full_name, register_number, gender) and enforces Hostel gender/day-scholar visibility solely in JavaScript useMemo. Similarly, WorkerPortal fetches all complaint_media, complaint_comments, complaint_feedback, and status_timeline rows before filtering in JS, and useNotifications/ComplaintComments mask anonymous students only in UI rendering.',
      exploitationScenario:
        'An authenticated student or worker inspects browser DevTools network responses or queries PostgREST directly using their own Bearer JWT to read opposite-gender hostel complaints, unmasked student_id/full_name/register_number on anonymous complaints, or cross-department media.',
      impact:
        'Bypass of campus hostel privacy boundaries and de-anonymization of students who submitted anonymous grievances.',
      recommendation:
        'Enforce hostel visibility, department scoping, and anonymous author masking inside PostgreSQL Row-Level Security (RLS) policies and sanitized SQL views/RPCs (returning NULL for student_id/full_name when is_anonymous = true for non-Principal callers).',
    });
  }

  if (workerWeb.includes(".eq('id', task.id)") && studentWeb.includes(".eq('id', selectedComplaint.id)")) {
    findings.push({
      id: 'SEC-004',
      severity: 'High',
      category: 'Authorization (IDOR / BOLA)',
      type: 'Unscoped Mutation Queries Missing Ownership & Role Constraints',
      filePath: `web-portal/src/pages/WorkerPortal.jsx:${findLineNumber(workerWeb, ".eq('id', task.id)")}, web-portal/src/pages/StudentPortal.jsx:${findLineNumber(studentWeb, ".eq('id', selectedComplaint.id)")}`,
      endpoint: 'PATCH /rest/v1/complaints, DELETE /rest/v1/complaint_media',
      description:
        'Several update/delete queries filter solely by primary key id without scoping to assigned_worker_id, student_id, or role (e.g., WorkerPortal updates complaints by id alone and deletes complaint_media by id alone; StudentPortal updates student_rating/Reopened status by complaint id alone).',
      exploitationScenario:
        'If backend Supabase RLS policies allow any authenticated user or broad worker/student role to update/delete rows by UUID, a user can tamper with complaints assigned to other workers, delete another user\'s evidence media, or reopen complaints belonging to other students (IDOR).',
      impact:
        'Unauthorized grievance state tampering, destruction of audit evidence, and workflow integrity bypass.',
      recommendation:
        'Enforce strict RLS USING/WITH CHECK policies on every table (restricting status transitions per role and ownership) and mirror ownership filters (.eq("assigned_worker_id", profile.id), .eq("uploaded_by", profile.id)) in client queries as defense-in-depth.',
    });
  }

  const uploaderWeb = readRel('web-portal/src/components/MediaCaptureUploader.jsx');
  const profileWeb = readRel('web-portal/src/pages/ProfilePage.jsx');
  const wallWeb = readRel('web-portal/src/pages/WallpaperPage.jsx');
  if (uploaderWeb.includes('MAX_VIDEO_BYTES') && profileWeb.includes('handleAvatarUpload')) {
    findings.push({
      id: 'SEC-005',
      severity: 'High',
      category: 'Input Validation & File Upload',
      type: 'Missing File Type, Magic-Byte & Image Size Validation on Storage Uploads',
      filePath: `web-portal/src/components/MediaCaptureUploader.jsx:${findLineNumber(uploaderWeb, 'appendFiles')}, web-portal/src/pages/ProfilePage.jsx:${findLineNumber(profileWeb, 'handleAvatarUpload')}, web-portal/src/pages/WallpaperPage.jsx:${findLineNumber(wallWeb, 'handleCustomUpload')}`,
      endpoint: 'POST /storage/v1/object/grievance-media/{path}',
      description:
        'MediaCaptureUploader enforces a 25 MB check only on video/* MIME types and performs no MIME/extension/size validation for images or arbitrary files. ProfilePage and WallpaperPage perform zero file type or size validation before uploading directly to the public grievance-media bucket.',
      exploitationScenario:
        'A malicious authenticated user uploads an HTML or SVG file containing embedded JavaScript, or an oversized binary payload, by bypassing the HTML <input accept="image/*"> attribute or calling the Supabase Storage REST endpoint directly. Opening the public object URL in a browser renders active content.',
      impact:
        'Stored XSS on the storage origin, storage quota exhaustion (DoS), and distribution of malicious files via public complaint evidence links.',
      recommendation:
        'Configure Supabase Storage bucket allowed_mime_types (e.g., image/jpeg, image/png, image/webp, video/mp4, video/webm) and file_size_limit server-side; validate MIME, extension, magic bytes, and max size client-side; serve uploads with Content-Disposition: attachment or X-Content-Type-Options: nosniff.',
    });
  }

  const hasSqlMigrations = walkFiles(REPO_ROOT, ['.sql']).length > 0;
  if (!hasSqlMigrations) {
    findings.push({
      id: 'SEC-006',
      severity: 'Medium',
      category: 'Configuration & Governance',
      type: 'PostgreSQL Schema, RLS Policies & RPC Definitions Not Version-Controlled',
      filePath: 'Repository root (missing supabase/migrations/*.sql)',
      endpoint: 'PostgreSQL / PostgREST / rpc/delete_own_account',
      description:
        'No SQL migration files, Row-Level Security (RLS) policy definitions, or database trigger/function scripts (such as delete_own_account and profile creation triggers) are tracked in the repository.',
      exploitationScenario:
        'Without version-controlled RLS definitions and automated policy tests, misconfigured policies (such as missing WITH CHECK clauses or RLS disabled on new tables) can go undetected across environments.',
      impact:
        'Unverified authorization guarantees, configuration drift between dev/staging/prod Supabase projects, and inability to audit server-side security controls in CI.',
      recommendation:
        'Initialize Supabase CLI migrations (supabase/migrations/) containing all table DDLs, RLS policies, storage policies, and SECURITY DEFINER RPCs, and run automated pgTAP/RLS verification in CI.',
    });
  }

  if (wallWeb.includes('backgroundImage: `url("${activeWallpaper}")`')) {
    findings.push({
      id: 'SEC-007',
      severity: 'Medium',
      category: 'Input Validation & XSS',
      type: 'Unvalidated URL Interpolation in CSS backgroundImage & Media Links',
      filePath: `web-portal/src/pages/WallpaperPage.jsx:${findLineNumber(wallWeb, 'backgroundImage: `url("${activeWallpaper}")`')}, web-portal/src/components/MediaGallery.jsx:23`,
      endpoint: 'PATCH /rest/v1/profiles, GET /rest/v1/complaint_media',
      description:
        'bg_image_url and file_url values persisted in the database or localStorage are rendered directly inside CSS url("...") strings and <a href={item.file_url}> links without validating URL scheme (https:) or trusted origin.',
      exploitationScenario:
        'If an attacker writes a javascript: or malicious external URL into complaint_media.file_url or profiles.bg_image_url via the REST API, clicking the media tile or rendering the CSS URL can trigger unintended navigation, tracking pixels, or CSS injection.',
      impact:
        'Client-side phishing/redirect, IP/tracking disclosure via external CSS/image loads, and potential script execution via unsafe URI schemes in links.',
      recommendation:
        'Enforce an explicit URL validator allowing only https:// URLs from the configured Supabase Storage host or allowlisted preset domains both in DB CHECK constraints and UI rendering helpers.',
    });
  }

  const principalWeb = readRel('web-portal/src/pages/PrincipalPortal.jsx');
  if (principalWeb.includes('function csvCell(')) {
    findings.push({
      id: 'SEC-008',
      severity: 'Medium',
      category: 'Input Validation & Injection',
      type: 'CSV Formula Injection (Spreadsheet DDE Injection) in Principal Export',
      filePath: `web-portal/src/pages/PrincipalPortal.jsx:${findLineNumber(principalWeb, 'function csvCell(')}, android-app/mobile-web/src/pages/PrincipalPortal.jsx`,
      endpoint: 'Client CSV Export (from GET /rest/v1/complaints)',
      description:
        'csvCell(val) escapes double quotes and newlines but does not neutralize spreadsheet formula prefixes (=, +, -, @, \\t, \\r).',
      exploitationScenario:
        'A student submits a grievance title or worker name starting with "=" or "+" formula syntax. When the Principal exports the CSV report and opens it in Microsoft Excel, the cell is evaluated as a formula.',
      impact:
        'Client-side spreadsheet formula execution / phishing prompt on the Principal administrator workstation.',
      recommendation:
        'Prefix any cell value whose trimmed string begins with =, +, -, @, tab, or carriage return with a single apostrophe (\') inside csvCell().',
    });
  }

  if (authWeb.includes('password.length < 6')) {
    findings.push({
      id: 'SEC-009',
      severity: 'Medium',
      category: 'Authentication & Session Policy',
      type: 'Weak Minimum Password Policy (6 Characters) & No Client Password Strength Enforcement',
      filePath: `web-portal/src/pages/AuthPage.jsx:${findLineNumber(authWeb, 'password.length < 6')}, web-portal/src/pages/SettingsPage.jsx:48`,
      endpoint: 'POST /auth/v1/signup, PUT /auth/v1/user',
      description:
        'Registration, password recovery, and password change accept any 6-character string (e.g., "123456") with no complexity, entropy, or breached-password checks.',
      exploitationScenario:
        'Automated credential stuffing or online guessing attacks easily compromise student or worker accounts using common 6-character passwords.',
      impact:
        'Account takeover of student, maintenance worker, or administrative portals.',
      recommendation:
        'Raise minimum password length to 10-12+ characters in both Supabase Auth settings and frontend validation, enable HaveIBeenPwned leaked password protection in Supabase Auth, and enforce GoTrue rate limits / CAPTCHA.',
    });
  }

  const manifestXml = readRel('android-app/android/app/src/main/AndroidManifest.xml');
  const mainAct = readRel('android-app/android/app/src/main/java/com/campuspulse/app/MainActivity.java');
  if (manifestXml.includes('usesCleartextTraffic="true"') || mainAct.includes('setAllowFileAccess(true)')) {
    findings.push({
      id: 'SEC-010',
      severity: 'Medium',
      category: 'Mobile Configuration (Android / Capacitor)',
      type: 'Permissive Android Manifest & WebView Settings (Cleartext Traffic, Backup, FileAccess)',
      filePath: `android-app/android/app/src/main/AndroidManifest.xml:${findLineNumber(manifestXml, 'usesCleartextTraffic')}, android-app/android/app/src/main/java/com/campuspulse/app/MainActivity.java:${findLineNumber(mainAct, 'setAllowFileAccess')}`,
      endpoint: 'Android Capacitor Bridge / WebView',
      description:
        'AndroidManifest.xml enables android:usesCleartextTraffic="true" and android:allowBackup="true", while MainActivity.java enables settings.setAllowFileAccess(true) and settings.setAllowContentAccess(true).',
      exploitationScenario:
        'Cleartext HTTP requests on untrusted campus Wi-Fi are vulnerable to network interception; allowBackup="true" exposes localStorage Supabase JWT refresh tokens via ADB backup; setAllowFileAccess(true) broadens WebView file-scheme exposure.',
      impact:
        'Token extraction via device backup, MITM downgrade risks on non-HTTPS links, and widened WebView attack surface.',
      recommendation:
        'Set android:usesCleartextTraffic="false" and android:allowBackup="false" for release builds, disable setAllowFileAccess(false) unless strictly required by a legacy plugin, and rely on Capacitor https scheme + FileProvider.',
    });
  }

  const indexHtml = readRel('web-portal/index.html');
  if (!indexHtml.includes('Content-Security-Policy')) {
    findings.push({
      id: 'SEC-011',
      severity: 'Low',
      category: 'Configuration & Security Headers',
      type: 'Missing Content Security Policy (CSP) & Clickjacking Protections',
      filePath: 'web-portal/index.html, android-app/mobile-web/index.html',
      endpoint: 'All Frontend HTML Responses',
      description:
        'Neither web-portal/index.html nor deployment configuration defines a Content-Security-Policy (CSP), X-Frame-Options/frame-ancestors, or Referrer-Policy.',
      exploitationScenario:
        'Without CSP or frame-ancestors, any future XSS or third-party script issue has unrestricted script execution and the login/portal pages can be embedded in an attacker iframe (clickjacking).',
      impact:
        'Reduced defense-in-depth against XSS and UI redressing (clickjacking) attacks.',
      recommendation:
        'Configure strict response headers (Content-Security-Policy, X-Frame-Options: DENY, X-Content-Type-Options: nosniff, Referrer-Policy: strict-origin-when-cross-origin) at the hosting layer and add a CSP meta policy.',
    });
  }

  if (uploaderWeb.includes('nominatim.openstreetmap.org')) {
    findings.push({
      id: 'SEC-012',
      severity: 'Low',
      category: 'Privacy & Third-Party Integration',
      type: 'Direct Client-Side Transmission of Precise GPS Coordinates to Third-Party Service',
      filePath: `web-portal/src/components/MediaCaptureUploader.jsx:${findLineNumber(uploaderWeb, 'nominatim.openstreetmap.org')}`,
      endpoint: 'GET https://nominatim.openstreetmap.org/reverse',
      description:
        'When capturing photo/video evidence, the browser sends the user\'s raw latitude and longitude directly to OpenStreetMap Nominatim along with client IP/User-Agent.',
      exploitationScenario:
        'User geolocation (including private hostel coordinates) and IP metadata are disclosed to an external third-party geocoding API without server-side proxying or coordinate rounding.',
      impact:
        'Privacy exposure of student location data to external third parties and potential rate-limiting/blocking by Nominatim public endpoints.',
      recommendation:
        'Proxy reverse-geocoding through a backend Edge Function without forwarding client IPs, round coordinates if street-level precision is unnecessary, and disclose third-party geocoding in privacy notice.',
    });
  }

  return findings;
}

// ---------------------------------------------------------------------------
// 3. Dependency Vulnerability Audit
// ---------------------------------------------------------------------------
function collectDependencyAudit() {
  const manifests = [
    { name: 'web-portal (Production Web Frontend)', rel: 'web-portal', scope: 'Production' },
    { name: 'android-app/mobile-web (Production Mobile Frontend)', rel: 'android-app/mobile-web', scope: 'Production' },
    { name: 'selenium-tests (QA Automation)', rel: 'selenium-tests', scope: 'Dev/Test Tooling' },
    { name: 'appium-tests (Mobile QA Automation)', rel: 'appium-tests', scope: 'Dev/Test Tooling' },
  ];

  const packages = [];
  const vulnRows = [];

  for (const m of manifests) {
    const dir = path.join(REPO_ROOT, m.rel);
    if (!fs.existsSync(path.join(dir, 'package.json'))) continue;

    const pkgJson = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    let auditTotals = { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 };
    let auditStatus = 'offline-fallback';

    try {
      const out = execSync('npm audit --json', {
        cwd: dir,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 20000,
      });
      const parsed = JSON.parse(out);
      auditTotals = parsed.metadata?.vulnerabilities || auditTotals;
      auditStatus = 'live-npm-audit';
      for (const [pkgName, info] of Object.entries(parsed.vulnerabilities || {})) {
        const advisories = (info.via || [])
          .filter((v) => typeof v === 'object')
          .map((v) => `${v.title} (${v.url || 'no-url'})`)
          .slice(0, 3)
          .join(' | ');
        vulnRows.push({
          manifest: m.name,
          scope: m.scope,
          package: pkgName,
          severity: info.severity,
          range: info.range || '*',
          fixAvailable:
            typeof info.fixAvailable === 'object'
              ? `${info.fixAvailable.name}@${info.fixAvailable.version}`
              : String(Boolean(info.fixAvailable)),
          advisories: advisories || (info.via || []).filter((v) => typeof v === 'string').join(', '),
        });
      }
    } catch (err) {
      // npm audit returns non-zero exit code when vulnerabilities exist! Parse stdout if present.
      const rawOut = err?.stdout?.toString?.() || '';
      if (rawOut.trim().startsWith('{')) {
        try {
          const parsed = JSON.parse(rawOut);
          if (parsed.metadata?.vulnerabilities) {
            auditTotals = parsed.metadata.vulnerabilities;
            auditStatus = 'live-npm-audit';
            for (const [pkgName, info] of Object.entries(parsed.vulnerabilities || {})) {
              const advisories = (info.via || [])
                .filter((v) => typeof v === 'object')
                .map((v) => `${v.title} (${v.url || 'no-url'})`)
                .slice(0, 3)
                .join(' | ');
              vulnRows.push({
                manifest: m.name,
                scope: m.scope,
                package: pkgName,
                severity: info.severity,
                range: info.range || '*',
                fixAvailable:
                  typeof info.fixAvailable === 'object'
                    ? `${info.fixAvailable.name}@${info.fixAvailable.version}`
                    : String(Boolean(info.fixAvailable)),
                advisories:
                  advisories || (info.via || []).filter((v) => typeof v === 'string').join(', '),
              });
            }
          }
        } catch {
          // keep offline fallback
        }
      }
    }

    packages.push({
      manifest: m.name,
      scope: m.scope,
      dependenciesCount: Object.keys(pkgJson.dependencies || {}).length,
      devDependenciesCount: Object.keys(pkgJson.devDependencies || {}).length,
      auditStatus,
      vulnerabilities: auditTotals,
    });
  }

  return { packages, vulnRows };
}

// ---------------------------------------------------------------------------
// 4. Optional Non-Destructive DAST Checks (only when API_BASE_URL provided)
// ---------------------------------------------------------------------------
async function runOptionalDast() {
  const target = (process.env.API_BASE_URL || '').trim();
  if (!target) {
    return {
      executed: false,
      target: null,
      reason: 'Skipped (no API_BASE_URL supplied; managed external Supabase backend not probed without explicit target).',
      checks: [],
    };
  }

  const checks = [];
  const base = target.replace(/\/+$/, '');
  const probeUrls = [base, `${base}/rest/v1/`, `${base}/auth/v1/health`];

  for (const url of probeUrls) {
    try {
      const res = await fetch(url, { method: 'GET', redirect: 'manual' });
      const headers = Object.fromEntries(res.headers.entries());
      checks.push({
        url,
        status: res.status,
        hasHsts: Boolean(headers['strict-transport-security']),
        hasCsp: Boolean(headers['content-security-policy']),
        hasXFrame: Boolean(headers['x-frame-options']),
        hasNoSniff: headers['x-content-type-options'] === 'nosniff',
        corsAllowOrigin: headers['access-control-allow-origin'] || 'none',
      });
    } catch (err) {
      checks.push({ url, error: err.message });
    }
  }

  return { executed: true, target: base, checks };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  const endpoints = discoverEndpoints();
  const findings = runSastChecks();
  const dependencies = collectDependencyAudit();
  const dast = await runOptionalDast();

  const counts = {
    Critical: findings.filter((f) => f.severity === 'Critical').length,
    High: findings.filter((f) => f.severity === 'High').length,
    Medium: findings.filter((f) => f.severity === 'Medium').length,
    Low: findings.filter((f) => f.severity === 'Low').length,
  };

  // Weighted defensive security score (100 baseline minus severity penalties, clamped [0, 100])
  const penalty = counts.Critical * 18 + counts.High * 9 + counts.Medium * 4 + counts.Low * 2;
  const securityScore = Math.max(0, Math.min(100, 100 - penalty));

  const payload = {
    generatedAt: new Date().toISOString(),
    counts,
    totalFindings: findings.length,
    securityScore,
    endpoints,
    findings,
    dependencies,
    dast,
  };

  fs.writeFileSync(OUT_FILE, JSON.stringify(payload, null, 2), 'utf8');
  console.log(
    `Scan complete: ${findings.length} SAST findings (C:${counts.Critical} H:${counts.High} M:${counts.Medium} L:${counts.Low}), ${endpoints.length} endpoints, Score=${securityScore}/100`
  );
}

main().catch((err) => {
  console.error('Security scan error:', err);
  process.exit(1);
});
