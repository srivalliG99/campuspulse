import json
import os
import sys
import time
from urllib.parse import urlparse

import requests
from selenium import webdriver
from selenium.common.exceptions import TimeoutException, UnexpectedAlertPresentException
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import Select, WebDriverWait

from generate_excel_report import generate_reports


REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
REPORTS_DIR = os.path.join(REPO_ROOT, "tests", "reports")
SCREENSHOTS_DIR = os.path.join(REPORTS_DIR, "screenshots")
UNIT_RESULTS_PATH = os.path.join(REPORTS_DIR, "unit_results.json")


def create_driver():
    options = Options()
    options.add_argument("--headless=new")
    options.add_argument("--no-sandbox")
    options.add_argument("--disable-dev-shm-usage")
    options.add_argument("--disable-gpu")
    options.add_argument("--window-size=1440,900")
    options.set_capability("goog:loggingPrefs", {"browser": "ALL"})
    driver_path = os.environ.get("CHROMEDRIVER_PATH", "").strip()
    if driver_path and os.path.exists(driver_path):
        driver = webdriver.Chrome(service=Service(executable_path=driver_path), options=options)
    else:
        driver = webdriver.Chrome(options=options)
    driver.set_page_load_timeout(30)
    return driver


def wait_for_app_ready(driver, timeout=15):
    WebDriverWait(driver, timeout).until(
        lambda d: d.execute_script("return document.readyState") == "complete"
    )
    WebDriverWait(driver, timeout).until(
        lambda d: len(d.find_element(By.ID, "root").get_attribute("innerHTML").strip()) > 0
    )


def reset_to_auth(driver, base_url):
    driver.get(base_url + "/")
    wait_for_app_ready(driver)
    driver.execute_script("window.localStorage.clear(); window.sessionStorage.clear();")
    driver.get(base_url + "/")
    wait_for_app_ready(driver)
    WebDriverWait(driver, 10).until(
        EC.presence_of_element_located((By.XPATH, "//button[contains(., 'Sign In')]"))
    )


def safe_screenshot(driver, test_id):
    os.makedirs(SCREENSHOTS_DIR, exist_ok=True)
    path = os.path.join(SCREENSHOTS_DIR, f"{test_id}.png")
    try:
        driver.save_screenshot(path)
        return os.path.relpath(path, REPO_ROOT).replace("\\", "/")
    except Exception:
        return ""


def click_button_by_text(driver, text):
    btn = WebDriverWait(driver, 10).until(
        EC.element_to_be_clickable((By.XPATH, f"//button[contains(normalize-space(.), '{text}')]"))
    )
    btn.click()
    return btn


def run_functionality_tests(driver, base_url):
    results = []

    def record(test_id, name, module, steps, expected, fn):
        start = time.perf_counter()
        screenshot = ""
        try:
            actual = fn()
            status = "PASS"
        except Exception as exc:
            status = "FAIL"
            actual = str(exc).splitlines()[0][:240]
            screenshot = safe_screenshot(driver, test_id)
        duration = round(time.perf_counter() - start, 2)
        results.append(
            {
                "id": test_id,
                "name": name,
                "module": module,
                "steps": steps,
                "expected": expected,
                "actual": actual,
                "status": status,
                "duration_s": duration,
                "screenshot": screenshot,
            }
        )

    # FUNC-01: Page Load, Title & Root Mount
    def func_01():
        reset_to_auth(driver, base_url)
        title = driver.title
        assert "CampusPulse" in title, f"Unexpected page title: {title}"
        favicon = driver.find_element(By.CSS_SELECTOR, "link[rel='icon']").get_attribute("href")
        assert "favicon.svg" in (favicon or ""), f"Missing favicon.svg: {favicon}"
        return f"Title='{title}', favicon loaded"

    record(
        "FUNC-01",
        "Initial Page Load, Title & Favicon Verification",
        "App Shell",
        "Open target URL and inspect document.title, favicon, and #root mount",
        "Title contains 'CampusPulse', SVG favicon linked, React #root populated",
        func_01,
    )

    # FUNC-02: Brand Logo & Hero Panel
    def func_02():
        reset_to_auth(driver, base_url)
        body_text = driver.find_element(By.TAG_NAME, "body").text
        for expected_phrase in ["CampusPulse", "Smart Categorization", "Before & After Proof", "Sign In to Portal"]:
            assert expected_phrase in body_text, f"Missing '{expected_phrase}' on Auth screen"
        return "Logo, hero cards, and Sign In form rendered cleanly"

    record(
        "FUNC-02",
        "Branding & Auth Hero Features Visibility",
        "AuthPage",
        "Inspect Auth hero panel and login CTA",
        "CampusPulse brand, hero feature highlights, and login button visible",
        func_02,
    )

    # FUNC-03: Theme Switcher Cycling & localStorage Persistence
    def func_03():
        reset_to_auth(driver, base_url)
        seen_names = []
        for _ in range(4):
            theme_btn = WebDriverWait(driver, 10).until(
                EC.element_to_be_clickable((By.CSS_SELECTOR, "button.btn.btn-outline.btn-sm"))
            )
            seen_names.append(theme_btn.text.strip())
            theme_btn.click()
            time.sleep(0.2)
        unique_themes = set(seen_names)
        assert len(unique_themes) == 4, f"Expected 4 distinct themes, got: {seen_names}"
        stored = driver.execute_script("return window.localStorage.getItem('campuspulse_theme');")
        assert stored, "Expected campuspulse_theme to be persisted in localStorage"
        return f"Cycled themes: {', '.join(seen_names)} (saved='{stored}')"

    record(
        "FUNC-03",
        "4-Theme Switcher Cycling & Persistence",
        "ThemeContext / AuthPage",
        "Click theme switcher button 4 times and inspect localStorage",
        "Cycles through 4 distinct themes and saves active theme ID",
        func_03,
    )

    # FUNC-04: Password Show/Hide Toggle
    def func_04():
        reset_to_auth(driver, base_url)
        pw_input = driver.find_element(By.CSS_SELECTOR, "input[autocomplete='current-password']")
        assert pw_input.get_attribute("type") == "password"
        toggle_btn = driver.find_element(By.CSS_SELECTOR, "button[aria-label='Show password']")
        toggle_btn.click()
        assert pw_input.get_attribute("type") == "text", "Password input did not switch to text"
        hide_btn = driver.find_element(By.CSS_SELECTOR, "button[aria-label='Hide password']")
        hide_btn.click()
        assert pw_input.get_attribute("type") == "password", "Password input did not switch back to password"
        return "Password input toggles cleanly between password and text"

    record(
        "FUNC-04",
        "Password Show/Hide Eye Icon Toggle",
        "PasswordInput",
        "Toggle eye button on Login password field",
        "Input type alternates between 'password' and 'text' with accessible aria-label",
        func_04,
    )

    # FUNC-05: Role Category Tabs Switching
    def func_05():
        reset_to_auth(driver, base_url)
        click_button_by_text(driver, "Register by Category")
        WebDriverWait(driver, 10).until(
            EC.presence_of_element_located((By.XPATH, "//h3[contains(., 'Create Account')]"))
        )
        # Student tab default
        body_student = driver.find_element(By.TAG_NAME, "form").text
        assert "Register Number" in body_student and "Residence Type" in body_student and "Batch" in body_student

        # Switch to Worker
        click_button_by_text(driver, "Worker")
        WebDriverWait(driver, 5).until(
            lambda d: "Specialization / Department" in d.find_element(By.TAG_NAME, "form").text
        )

        # Switch to Principal
        click_button_by_text(driver, "Principal")
        WebDriverWait(driver, 5).until(
            lambda d: "Principal Secret Admin Code" in d.find_element(By.TAG_NAME, "form").text
        )
        return "All 3 role category tabs render dedicated signup fields cleanly"

    record(
        "FUNC-05",
        "Register by Category Role Tabs (Student / Worker / Principal)",
        "AuthPage",
        "Open Register tab and toggle Student, Worker, and Principal role cards",
        "Each role displays its respective mandatory registration fields",
        func_05,
    )

    # FUNC-06: Student Form Validation, Clean Labels, and Batch/Grad Year Rule
    def func_06():
        reset_to_auth(driver, base_url)
        click_button_by_text(driver, "Register by Category")
        form = WebDriverWait(driver, 10).until(EC.presence_of_element_located((By.TAG_NAME, "form")))
        assert "(optional)" not in form.text.lower(), "Found unexpected '(optional)' label"

        # Fill all student fields with invalid year ordering (Batch 2027, Grad 2023)
        text_inputs = form.find_elements(By.CSS_SELECTOR, "input[type='text']")
        # Order in Student form: [0]=Full Name, [1]=Register Number, [2]=Batch, [3]=Graduation Year
        text_inputs[0].send_keys("Test Student")
        text_inputs[1].send_keys("2023CSE001")
        text_inputs[2].send_keys("2023-2027")  # Should sanitize to '2023', let's check then overwrite with 2027
        sanitized_batch = text_inputs[2].get_attribute("value")
        assert sanitized_batch == "2023", f"Expected numeric sanitization to '2023', got '{sanitized_batch}'"
        text_inputs[2].clear()
        text_inputs[2].send_keys("2027")
        text_inputs[3].send_keys("2023")

        selects = form.find_elements(By.TAG_NAME, "select")
        Select(selects[0]).select_by_value("Female")
        Select(selects[1]).select_by_value("CSE")

        click_button_by_text(driver, "Hosteller")
        form.find_element(By.CSS_SELECTOR, "input[type='tel']").send_keys("9876543210")
        form.find_element(By.CSS_SELECTOR, "input[type='email']").send_keys("student.test@campus.edu")
        form.find_element(By.CSS_SELECTOR, "input[type='password']").send_keys("Password123")

        form.find_element(By.CSS_SELECTOR, "button[type='submit']").click()
        err_el = WebDriverWait(driver, 8).until(
            EC.presence_of_element_located((By.XPATH, "//span[contains(., '4-digit joining year')]"))
        )
        return f"Validation triggered: '{err_el.text}'"

    record(
        "FUNC-06",
        "Student Registration Numeric Sanitization & Batch/Year Validation",
        "AuthPage",
        "Verify no '(optional)' labels, test numeric filtering on Batch, and submit Grad Year <= Batch",
        "Batch strips non-digits and displays clear 4-digit year ordering error",
        func_06,
    )

    # FUNC-07: Principal Secret Admin Code Validation
    def func_07():
        reset_to_auth(driver, base_url)
        click_button_by_text(driver, "Register by Category")
        click_button_by_text(driver, "Principal")
        form = WebDriverWait(driver, 10).until(EC.presence_of_element_located((By.TAG_NAME, "form")))
        form.find_element(By.CSS_SELECTOR, "input[type='text']").send_keys("Dr Principal Test")
        form.find_element(By.CSS_SELECTOR, "input[type='tel']").send_keys("9876500000")
        form.find_element(By.CSS_SELECTOR, "input[type='email']").send_keys("principal.test@campus.edu")
        pw_fields = form.find_elements(By.CSS_SELECTOR, "input[type='password']")
        pw_fields[0].send_keys("WRONG_CODE")  # Admin code
        pw_fields[1].send_keys("SecurePass123")  # Password

        form.find_element(By.CSS_SELECTOR, "button[type='submit']").click()
        err_el = WebDriverWait(driver, 8).until(
            EC.presence_of_element_located((By.XPATH, "//span[contains(., 'Invalid Principal Secret Admin Code')]"))
        )
        return f"Rejected invalid admin code: '{err_el.text}'"

    record(
        "FUNC-07",
        "Principal Secret Admin Code Frontend Enforcement",
        "AuthPage",
        "Submit Principal registration with wrong admin code 'WRONG_CODE'",
        "Blocks signup with 'Invalid Principal Secret Admin Code. Enter PRINCIPAL2026.'",
        func_07,
    )

    # FUNC-08: Forgot Password Modal Workflow
    def func_08():
        reset_to_auth(driver, base_url)
        click_button_by_text(driver, "Forgot Password?")
        modal_heading = WebDriverWait(driver, 8).until(
            EC.presence_of_element_located((By.XPATH, "//h3[contains(., 'Forgot Password?')]"))
        )
        assert modal_heading.is_displayed()
        email_modal = driver.find_element(By.CSS_SELECTOR, ".modal-card input[type='email']")
        email_modal.send_keys("student@campus.edu")
        close_btn = driver.find_element(By.CSS_SELECTOR, ".modal-card button[aria-label='Close modal']")
        close_btn.click()
        WebDriverWait(driver, 5).until(
            EC.invisibility_of_element_located((By.CSS_SELECTOR, ".modal-card"))
        )
        return "Forgot Password modal opens, accepts email, and closes cleanly"

    record(
        "FUNC-08",
        "Forgot Password Link & Modal Interaction",
        "AuthPage",
        "Click 'Forgot Password?', type email in modal input, and dismiss modal",
        "Modal opens and closes smoothly without page reload",
        func_08,
    )

    # FUNC-09: Login Invalid Credentials Handling
    def func_09():
        reset_to_auth(driver, base_url)
        form = driver.find_element(By.TAG_NAME, "form")
        form.find_element(By.CSS_SELECTOR, "input[type='email']").send_keys("nonexistent.ci@campuspulse.edu")
        form.find_element(By.CSS_SELECTOR, "input[type='password']").send_keys("WrongPass!999")
        form.find_element(By.CSS_SELECTOR, "button[type='submit']").click()

        err_box = WebDriverWait(driver, 15).until(
            EC.presence_of_element_located((By.XPATH, "//div[contains(@style, 'accent-rose-soft')]//span"))
        )
        assert len(err_box.text.strip()) > 0
        # Ensure still on AuthPage
        assert len(driver.find_elements(By.XPATH, "//button[contains(., 'Sign In to Portal')]")) > 0
        return f"Handled invalid sign-in gracefully: '{err_box.text.strip()[:90]}'"

    record(
        "FUNC-09",
        "Invalid Login Rejection & Safe Error Feedback",
        "AuthPage / Supabase Auth",
        "Submit invalid credentials and observe UI state",
        "Remains on Sign In page and renders visible error message",
        func_09,
    )

    # FUNC-10: Deep-Link Complaint Persistence
    def func_10():
        test_uuid = "11111111-2222-3333-4444-555555555555"
        driver.get(f"{base_url}/?complaint={test_uuid}")
        wait_for_app_ready(driver)
        stored = driver.execute_script("return window.sessionStorage.getItem('campuspulse_pending_complaint');")
        assert stored == test_uuid, f"Expected sessionStorage pending complaint={test_uuid}, got '{stored}'"
        return f"Pending deep-link persisted in sessionStorage: {stored}"

    record(
        "FUNC-10",
        "Shareable Deep-Link Query Parameter Persistence",
        "AppRouter",
        "Open /?complaint=<uuid> while signed out and inspect sessionStorage",
        "Stores complaint ID in sessionStorage for post-login auto-open",
        func_10,
    )

    # FUNC-11: Responsive Viewport Check (Desktop & Mobile)
    def func_11():
        reset_to_auth(driver, base_url)
        # Desktop
        driver.set_window_size(1440, 900)
        time.sleep(0.2)
        desktop_overflow = driver.execute_script(
            "return document.documentElement.scrollWidth > document.documentElement.clientWidth + 2;"
        )
        assert not desktop_overflow, "Horizontal overflow detected at 1440px desktop width"

        # Mobile
        driver.set_window_size(390, 844)
        time.sleep(0.2)
        mobile_overflow = driver.execute_script(
            "return document.documentElement.scrollWidth > document.documentElement.clientWidth + 2;"
        )
        driver.set_window_size(1440, 900)
        assert not mobile_overflow, "Horizontal overflow detected at 390px mobile width"
        return "Zero horizontal overflow at 1440x900 desktop and 390x844 mobile"

    record(
        "FUNC-11",
        "Responsive Viewport Layout Audit (1440px & 390px)",
        "Layout / CSS",
        "Resize viewport to 1440x900 and 390x844 and check horizontal scrollWidth",
        "No horizontal overflow on either viewport size",
        func_11,
    )

    # FUNC-12: Runtime Fatal JS Error Check
    def func_12():
        reset_to_auth(driver, base_url)
        logs = driver.get_log("browser")
        fatal = [
            entry["message"]
            for entry in logs
            if entry.get("level") == "SEVERE"
            and "supabase" not in entry.get("message", "").lower()
            and "failed to load resource" not in entry.get("message", "").lower()
        ]
        assert len(fatal) == 0, f"Unexpected browser console SEVERE errors: {fatal[:2]}"
        return f"0 fatal JS exceptions on initial load (checked {len(logs)} log entries)"

    record(
        "FUNC-12",
        "Uncaught Runtime JavaScript Exception Check",
        "Browser Runtime",
        "Inspect Chrome console logs after full app mount",
        "Zero uncaught SEVERE JavaScript runtime errors",
        func_12,
    )

    return results


def run_vulnerability_tests(driver, base_url):
    results = []

    def record(test_id, name, owasp, payload, target, expected, severity, fn):
        start = time.perf_counter()
        try:
            actual = fn()
            status = "PASS"
        except Exception as exc:
            status = "FAIL"
            actual = str(exc).splitlines()[0][:240]
            safe_screenshot(driver, test_id)
        results.append(
            {
                "id": test_id,
                "name": name,
                "owasp": owasp,
                "payload": payload,
                "target": target,
                "expected": expected,
                "actual": actual,
                "severity": severity,
                "status": status,
                "duration_s": round(time.perf_counter() - start, 2),
            }
        )

    # VULN-01: DOM / Reflected XSS in Registration & Login Inputs
    def vuln_01():
        reset_to_auth(driver, base_url)
        click_button_by_text(driver, "Register by Category")
        form = WebDriverWait(driver, 10).until(EC.presence_of_element_located((By.TAG_NAME, "form")))
        xss_payload = "<img src=x onerror=\"window.__xss_hit=1;alert('XSS')\">"
        name_input = form.find_element(By.CSS_SELECTOR, "input[type='text']")
        name_input.send_keys(xss_payload)

        # Also test Forgot Password modal email input
        click_button_by_text(driver, "Sign In")
        click_button_by_text(driver, "Forgot Password?")
        modal_input = WebDriverWait(driver, 6).until(
            EC.presence_of_element_located((By.CSS_SELECTOR, ".modal-card input[type='email']"))
        )
        modal_input.send_keys("<script>window.__xss_hit=2</script>")

        try:
            driver.switch_to.alert.dismiss()
            raise AssertionError("Browser alert() executed via XSS payload!")
        except UnexpectedAlertPresentException:
            raise AssertionError("UnexpectedAlertPresentException triggered by XSS!")
        except Exception as exc:
            if "no such alert" not in str(exc).lower():
                raise

        xss_hit = driver.execute_script("return window.__xss_hit || null;")
        assert xss_hit is None, f"XSS marker executed: {xss_hit}"
        return "Payloads treated strictly as text; zero alert() or script execution"

    record(
        "VULN-01",
        "DOM XSS Injection Defense in Form Inputs",
        "A03: Injection",
        "<img src=x onerror=alert('XSS')> & <script>...",
        "Full Name & Forgot Password Inputs",
        "React escapes payloads cleanly; no alert() or global execution",
        "High",
        vuln_01,
    )

    # VULN-02: URL Query & Hash XSS Probe
    def vuln_02():
        driver.get(f"{base_url}/?complaint=%22%3E%3Cscript%3Ewindow.__xss_url%3D1%3C/script%3E#<img src=x onerror=alert(1)>")
        wait_for_app_ready(driver)
        xss_hit = driver.execute_script("return window.__xss_url || null;")
        assert xss_hit is None, "URL XSS marker executed!"
        body = driver.find_element(By.ID, "root").get_attribute("innerHTML")
        assert "<script>window.__xss_url" not in body, "Raw script tag injected into #root HTML"
        return "Query and hash XSS payloads neutralized without DOM injection"

    record(
        "VULN-02",
        "URL Query & Fragment XSS Sanitization",
        "A03: Injection",
        "?complaint=\"><script>...#<img onerror=...>",
        "window.location search & hash handlers",
        "URL parser isolates parameters safely; zero script tags rendered",
        "High",
        vuln_02,
    )

    # VULN-03: SQL Injection Auth Bypass Probe
    def vuln_03():
        reset_to_auth(driver, base_url)
        form = driver.find_element(By.TAG_NAME, "form")
        form.find_element(By.CSS_SELECTOR, "input[type='email']").send_keys("' OR '1'='1'--@campus.edu")
        form.find_element(By.CSS_SELECTOR, "input[type='password']").send_keys("' OR '1'='1")
        form.find_element(By.CSS_SELECTOR, "button[type='submit']").click()
        time.sleep(1.5)
        body_text = driver.find_element(By.TAG_NAME, "body").text
        assert "Dashboard Overview" not in body_text, "Authenticated dashboard rendered on SQLi attempt!"
        assert "Sign In to Portal" in body_text, "User escaped Sign In gate"
        return "SQLi login payload denied; Sign In boundary remained intact"

    record(
        "VULN-03",
        "SQL Injection Authentication Bypass Probe",
        "A03: Injection",
        "Email: ' OR '1'='1'--@campus.edu | PW: ' OR '1'='1",
        "Sign In Form / Supabase Auth",
        "Parameterized auth rejects SQLi string; dashboard remains inaccessible",
        "High",
        vuln_03,
    )

    # VULN-04: Broken Access Control / Direct Protected Route Access
    def vuln_04():
        protected_markers = ["Submit a New Grievance", "Priority Action Queue", "Assigned Maintenance Tasks"]
        for path_suffix in ["/dashboard", "/student", "/worker", "/principal"]:
            driver.get(f"{base_url}{path_suffix}")
            wait_for_app_ready(driver)
            page_text = driver.find_element(By.TAG_NAME, "body").text
            for marker in protected_markers:
                assert marker not in page_text, f"Protected view leaked on {path_suffix}: {marker}"
        return "All direct protected paths blocked from unauthenticated access"

    record(
        "VULN-04",
        "Unauthenticated Access Control on Protected Views",
        "A01: Broken Access Control",
        "GET /dashboard, /student, /worker, /principal without session",
        "AppRouter & Role Portals",
        "Zero Student/Worker/Principal portal UI or data accessible unauthenticated",
        "High",
        vuln_04,
    )

    # VULN-05: Principal Privilege Escalation via Admin Code Bypass
    def vuln_05():
        reset_to_auth(driver, base_url)
        click_button_by_text(driver, "Register by Category")
        click_button_by_text(driver, "Principal")
        for attempt in ["principal2025", "' OR 1=1--", "ADMIN"]:
            form = driver.find_element(By.TAG_NAME, "form")
            for inp in form.find_elements(By.TAG_NAME, "input"):
                inp.clear()
            form.find_element(By.CSS_SELECTOR, "input[type='text']").send_keys("Escalation Test")
            form.find_element(By.CSS_SELECTOR, "input[type='tel']").send_keys("9876543211")
            form.find_element(By.CSS_SELECTOR, "input[type='email']").send_keys("esc@campus.edu")
            pw_fields = form.find_elements(By.CSS_SELECTOR, "input[type='password']")
            pw_fields[0].send_keys(attempt)
            pw_fields[1].send_keys("TestPass123")
            form.find_element(By.CSS_SELECTOR, "button[type='submit']").click()
            WebDriverWait(driver, 6).until(
                EC.presence_of_element_located((By.XPATH, "//span[contains(., 'Invalid Principal Secret Admin Code')]"))
            )
        return "Blocked 3 admin-code bypass/SQLi attempts before account creation"

    record(
        "VULN-05",
        "Principal Role Escalation & Secret Code Bypass Check",
        "A07: Auth Failures",
        "Codes: ['principal2025', \"' OR 1=1--\", 'ADMIN']",
        "Principal Registration Gate",
        "All unauthorized Principal signup attempts rejected immediately",
        "High",
        vuln_05,
    )

    # VULN-06: Password Recovery Flow Without Valid Token
    def vuln_06():
        driver.get(f"{base_url}/?type=recovery")
        wait_for_app_ready(driver)
        heading = WebDriverWait(driver, 8).until(
            EC.presence_of_element_located((By.XPATH, "//h3[contains(., 'Set New Password')]"))
        )
        assert heading.is_displayed()
        pw_fields = driver.find_elements(By.CSS_SELECTOR, "input[type='password']")
        pw_fields[0].send_keys("AttackerNewPass1!")
        pw_fields[1].send_keys("AttackerNewPass1!")
        driver.find_element(By.CSS_SELECTOR, "button[type='submit']").click()
        err_el = WebDriverWait(driver, 12).until(
            EC.presence_of_element_located((By.XPATH, "//div[contains(@style, 'accent-rose-soft')]//span"))
        )
        assert "Dashboard Overview" not in driver.find_element(By.TAG_NAME, "body").text
        return f"Forged recovery blocked safely: '{err_el.text.strip()[:90]}'"

    record(
        "VULN-06",
        "Forged Password Recovery Token Rejection",
        "A01: Broken Access Control",
        "Navigate to /?type=recovery without valid Supabase session token",
        "AuthPage Recovery Update",
        "Rejects password update without authenticated recovery session",
        "High",
        vuln_06,
    )

    # VULN-07: Sensitive Credentials & Secret Exposure Audit
    def vuln_07():
        reset_to_auth(driver, base_url)
        storage_dump = driver.execute_script(
            "return JSON.stringify({ls: Object.entries(localStorage), ss: Object.entries(sessionStorage)});"
        )
        html_source = driver.page_source
        forbidden = ["service_role", "PRINCIPAL2026", "postgres://", "BEGIN PRIVATE KEY"]
        # Check rendered DOM & browser storage (excluding bundled JS variable validation message if not visible)
        visible_text = driver.find_element(By.TAG_NAME, "body").text
        for secret_pat in forbidden:
            assert secret_pat not in storage_dump, f"Sensitive marker '{secret_pat}' found in Web Storage"
            assert secret_pat not in html_source, f"Sensitive marker '{secret_pat}' found in rendered DOM"
            assert secret_pat not in visible_text, f"Sensitive marker '{secret_pat}' visible on screen"
        return "Zero service_role keys, DB URIs, or private secrets in storage/DOM"

    record(
        "VULN-07",
        "Client Storage & DOM Secret Exposure Audit",
        "A02: Cryptographic Failures",
        "Scan localStorage, sessionStorage, page_source for secret signatures",
        "Browser Storage & Rendered HTML",
        "No service_role keys, DB strings, or secrets leaked in DOM/storage",
        "Medium",
        vuln_07,
    )

    # VULN-08: Stack Trace & Verbose Error Disclosure
    def vuln_08():
        reset_to_auth(driver, base_url)
        form = driver.find_element(By.TAG_NAME, "form")
        form.find_element(By.CSS_SELECTOR, "input[type='email']").send_keys("probe@campus.edu")
        form.find_element(By.CSS_SELECTOR, "input[type='password']").send_keys("badpass")
        form.find_element(By.CSS_SELECTOR, "button[type='submit']").click()
        err_el = WebDriverWait(driver, 12).until(
            EC.presence_of_element_located((By.XPATH, "//div[contains(@style, 'accent-rose-soft')]//span"))
        )
        msg = err_el.text
        for leak in ["at Object.", "node_modules", "SELECT ", "pg_", "C:\\Users\\", "/home/runner"]:
            assert leak not in msg, f"Internal stack/SQL detail leaked: {msg}"
        return "Error alerts sanitized; zero file paths or SQL internals disclosed"

    record(
        "VULN-08",
        "Error Message Stack Trace & Path Disclosure Check",
        "A05: Security Misconfiguration",
        "Trigger auth failure and inspect rendered error string",
        "Auth Error Banner",
        "No stack traces, OS file paths, or SQL syntax returned to user",
        "Low",
        vuln_08,
    )

    # VULN-09: Mixed Content & Tabnabbing (rel=noopener) Audit
    def vuln_09():
        reset_to_auth(driver, base_url)
        scheme = urlparse(base_url).scheme
        unsafe_links = driver.execute_script(
            """
            const bad = [];
            document.querySelectorAll('a[target="_blank"]').forEach(a => {
              const rel = (a.getAttribute('rel') || '').toLowerCase();
              if (!rel.includes('noopener')) bad.push(a.href);
            });
            return bad;
            """
        )
        assert len(unsafe_links) == 0, f"Found target=_blank without rel=noopener: {unsafe_links}"

        if scheme == "https":
            mixed = driver.execute_script(
                """
                const res = [];
                document.querySelectorAll('script[src], link[href], img[src]').forEach(el => {
                  const u = el.src || el.href || '';
                  if (u.startsWith('http://')) res.push(u);
                });
                return res;
                """
            )
            assert len(mixed) == 0, f"Mixed HTTP assets loaded on HTTPS page: {mixed}"
        return f"Zero unsafe target=_blank links; scheme={scheme} mixed-content clean"

    record(
        "VULN-09",
        "Tabnabbing & Mixed Content Asset Audit",
        "A05: Security Misconfiguration",
        "Inspect all external anchors and script/link/image URLs",
        "DOM Links & Resource Tags",
        "No missing rel=noopener or insecure HTTP subresources on HTTPS",
        "Low",
        vuln_09,
    )

    # VULN-10: Numeric Input Sanitization & Max-Length Enforcement
    def vuln_10():
        reset_to_auth(driver, base_url)
        click_button_by_text(driver, "Register by Category")
        form = WebDriverWait(driver, 10).until(EC.presence_of_element_located((By.TAG_NAME, "form")))
        text_inputs = form.find_elements(By.CSS_SELECTOR, "input[type='text']")
        batch_input = text_inputs[2]
        batch_input.send_keys("<script>20abc24xyz999")
        val = batch_input.get_attribute("value")
        assert val.isdigit() and len(val) <= 4, f"Expected <=4 digits only, got '{val}'"
        return f"Batch input strictly stripped non-digits and capped length: '{val}'"

    record(
        "VULN-10",
        "Numeric Input Boundary & Character Stripping",
        "A04: Insecure Design",
        "Send '<script>20abc24xyz999' to Student Batch field",
        "Batch & Graduation Year Inputs",
        "Non-numeric chars stripped and input capped at 4 digits",
        "Low",
        vuln_10,
    )

    return results


def wait_for_target_reachable(target_url, retries=15):
    for _ in range(retries):
        try:
            resp = requests.get(target_url, timeout=5)
            if resp.status_code < 500:
                return True
        except Exception:
            pass
        time.sleep(1)
    return False


def main():
    target_url = os.environ.get("TARGET_URL", "http://127.0.0.1:4173").rstrip("/")
    print(f"Running CampusPulse E2E Selenium Suite against: {target_url}")

    if not wait_for_target_reachable(target_url):
        print(f"ERROR: Target URL {target_url} is not reachable.", file=sys.stderr)
        sys.exit(1)

    if os.path.exists(UNIT_RESULTS_PATH):
        with open(UNIT_RESULTS_PATH, "r", encoding="utf-8") as f:
            unit_results = json.load(f)
    else:
        unit_results = []

    driver = create_driver()
    try:
        func_results = run_functionality_tests(driver, target_url)
        vuln_results = run_vulnerability_tests(driver, target_url)
    finally:
        driver.quit()

    xlsx_path, md_path, overall = generate_reports(
        REPORTS_DIR,
        target_url,
        func_results,
        vuln_results,
        unit_results,
    )

    print(f"\nExcel report generated: {xlsx_path}")
    print(f"Markdown summary generated: {md_path}")
    print(
        f"Overall: {overall['passed']}/{overall['total']} PASSED, "
        f"{overall['failed']} FAILED, {overall['skipped']} SKIPPED ({overall['pass_rate']}%)"
    )

    if overall["failed"] > 0:
        sys.exit(1)


if __name__ == "__main__":
    main()
