import json
import os
import sys
import time
from urllib.parse import urlparse

import requests
from selenium import webdriver
from selenium.common.exceptions import UnexpectedAlertPresentException
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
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
    func_counter = [1]

    def record(name, module, steps, expected, fn):
        test_id = f"FUNC-{func_counter[0]:03d}"
        func_counter[0] += 1
        start = time.perf_counter()
        screenshot = ""
        try:
            actual = fn()
            status = "PASS"
        except Exception as exc:
            status = "FAIL"
            actual = (str(exc).splitlines() or [repr(exc)])[0][:240]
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

    # ---- Group 1: Shell, Branding & Metadata (5 cases) ----
    reset_to_auth(driver, base_url)
    record("Page Document Title Verification", "App Shell", "Inspect document.title", "Contains CampusPulse", lambda: (
        assert_expr("CampusPulse" in driver.title, f"Title='{driver.title}'"),
        f"Title='{driver.title}'"
    )[1])
    record("SVG Favicon Link Presence", "App Shell", "Locate link[rel='icon']", "Points to favicon.svg", lambda: (
        assert_expr("favicon.svg" in (driver.find_element(By.CSS_SELECTOR, "link[rel='icon']").get_attribute("href") or ""), "Missing favicon"),
        "favicon.svg linked"
    )[1])
    record("React Root Mount Check", "App Shell", "Verify #root innerHTML length > 0", "Non-empty DOM", lambda: (
        assert_expr(len(driver.find_element(By.ID, "root").get_attribute("innerHTML")) > 200, "Empty root"),
        "#root rendered cleanly"
    )[1])
    record("Brand Name & Hero Feature Cards", "AuthPage", "Verify hero copy on Auth screen", "Smart Categorization & Proof visible", lambda: (
        assert_expr(all(k in driver.find_element(By.TAG_NAME, "body").text for k in ["CampusPulse", "Smart Categorization", "Before & After Proof"]), "Missing hero copy"),
        "Hero brand & feature cards visible"
    )[1])
    record("Privacy & Realtime Footer Notice", "AuthPage", "Verify privacy banner in left hero", "Banner present", lambda: (
        assert_expr("Hostel & Campus Privacy Enforced" in driver.find_element(By.TAG_NAME, "body").text, "Missing privacy footer"),
        "Privacy footer visible"
    )[1])

    # ---- Group 2: Theme Switcher Across All 9 Themes & Persistence (8 cases) ----
    theme_checks = [
        ("Theme Cycle 1: Royal Indigo -> Teal & Coral", "teal-coral"),
        ("Theme Cycle 2: Teal & Coral -> Plum & Gold", "plum-gold"),
        ("Theme Cycle 3: Plum & Gold -> Emerald Mint", "emerald-mint"),
        ("Theme Cycle 4: Emerald Mint -> Sunset Amber", "sunset-amber"),
        ("Theme Cycle 5: Sunset Amber -> Midnight", "midnight"),
        ("Theme Cycle 6: Midnight -> Frosted", "frosted"),
        ("Theme Cycle 7: Frosted -> Aqua", "aqua"),
        ("Theme Cycle 8: Aqua -> Obsidian & Reload Persistence", "obsidian"),
    ]
    for label, expected_theme_id in theme_checks:
        def check_theme(tid=expected_theme_id):
            btn = WebDriverWait(driver, 8).until(EC.element_to_be_clickable((By.CSS_SELECTOR, "button.btn.btn-outline.btn-sm")))
            btn.click()
            WebDriverWait(driver, 5).until(
                lambda d: d.execute_script("return window.localStorage.getItem('campuspulse_theme');") == tid
            )
            primary_val = driver.execute_script("return getComputedStyle(document.documentElement).getPropertyValue('--primary').trim();")
            assert len(primary_val) > 0
            if tid == "obsidian":
                driver.refresh()
                wait_for_app_ready(driver)
                persisted = driver.execute_script("return window.localStorage.getItem('campuspulse_theme');")
                assert persisted == "obsidian", f"Lost theme on refresh: {persisted}"
            return f"Theme='{tid}', --primary='{primary_val}'"

        record(label, "ThemeContext", "Click header theme button and inspect CSS/localStorage", f"Saves '{expected_theme_id}'", check_theme)

    # ---- Group 3: Sign In Form, Eye Toggle & Forgot Password Modal (10 cases) ----
    reset_to_auth(driver, base_url)
    record("Sign In Tab Active by Default", "AuthPage", "Verify 'Welcome back' heading visible", "Login mode active", lambda: (
        assert_expr("Welcome back" in driver.find_element(By.TAG_NAME, "body").text, "Missing Welcome back"),
        "Login view active"
    )[1])
    record("Login Email Input Attributes", "AuthPage", "Inspect email input type & required", "type=email, required=true", lambda: (
        assert_expr(driver.find_element(By.CSS_SELECTOR, "input[type='email']").get_attribute("required") is not None, "Missing required"),
        "Email input validated"
    )[1])
    record("Login Empty Email Native Validity", "AuthPage", "Check checkValidity() when email empty", "valueMissing=true", lambda: (
        assert_expr(driver.execute_script("return document.querySelector(\"input[type='email']\").validity.valueMissing;") is True, "Expected valueMissing"),
        "Empty email rejected by HTML5 validity"
    )[1])
    record("Login Malformed Email Validity", "AuthPage", "Type 'not-an-email' and inspect validity", "typeMismatch=true", lambda: _check_malformed_email(driver))
    record("Login Password Masked by Default", "PasswordInput", "Inspect password input type", "type='password'", lambda: (
        assert_expr(driver.find_element(By.CSS_SELECTOR, "input[autocomplete='current-password']").get_attribute("type") == "password", "Not masked"),
        "Masked as type='password'"
    )[1])
    record("Password Eye Toggle Reveals Text", "PasswordInput", "Click Show password button", "type='text' and aria-label='Hide password'", lambda: _toggle_pw(driver, "Show password", "text", "Hide password"))
    record("Password Eye Toggle Re-Masks Password", "PasswordInput", "Click Hide password button", "type='password' and aria-label='Show password'", lambda: _toggle_pw(driver, "Hide password", "password", "Show password"))
    record("Forgot Password Modal Opens", "AuthPage", "Click 'Forgot Password?' link", "Modal displays heading & email field", lambda: _open_forgot_modal(driver))
    record("Forgot Password Modal Accepts & Validates Email", "AuthPage", "Enter email inside Forgot Password modal", "Accepts email cleanly", lambda: _type_forgot_email(driver))
    record("Forgot Password Modal Dismisses Cleanly", "AuthPage", "Click Close button on Forgot Password modal", "Modal removed from DOM", lambda: _close_forgot_modal(driver))

    # Test Invalid Login feedback
    record("Invalid Login Rejection & Safe Error Message", "AuthPage", "Submit invalid credentials", "Remains on AuthPage with error alert", lambda: _invalid_login(driver, base_url))

    # ---- Group 4: Register by Category Tabs, Labels & Dropdown Options (12 cases) ----
    reset_to_auth(driver, base_url)
    click_button_by_text(driver, "Register by Category")
    WebDriverWait(driver, 8).until(EC.presence_of_element_located((By.XPATH, "//h3[contains(., 'Create Account')]")))

    record("Register Student Role Card Selected Initially", "AuthPage", "Inspect Student signup fields", "Register Number, Batch, Grad Year present", lambda: (
        assert_expr(all(lbl in driver.find_element(By.TAG_NAME, "form").text for lbl in ["Register Number", "Gender", "Residence Type", "Batch", "Graduation Year"]), "Missing student fields"),
        "Student fields visible"
    )[1])
    record("Student Labels Contain Zero '(optional)' Markers", "AuthPage", "Inspect Student form labels", "No '(optional)' text", lambda: (
        assert_expr("(optional)" not in driver.find_element(By.TAG_NAME, "form").text.lower(), "Found optional label"),
        "Zero optional markers on Student form"
    )[1])
    record("Student Inputs Have Zero Sample Placeholders", "AuthPage", "Check placeholder attributes on Student inputs", "No 'e.g.' or dummy placeholders", lambda: _check_no_sample_placeholders(driver))
    record("Student Gender Dropdown Contains Male & Female", "AuthPage", "Inspect Gender select options", "Female & Male present", lambda: _check_select_options(driver, 0, ["Female", "Male"]))

    for branch in ["CSE (Cybersecurity)", "CSE", "ECE", "EEE", "MECH", "IT", "AI & DS", "CIVIL"]:
        record(f"Student Branch Dropdown Includes {branch}", "AuthPage", f"Verify '{branch}' option in Department dropdown", f"Option '{branch}' selectable", lambda b=branch: _check_select_options(driver, 1, [b]))

    record("Student Residence Toggle Hosteller & Day Scholar", "AuthPage", "Click Hosteller then Day Scholar buttons", "Both buttons clickable", lambda: _toggle_residence(driver))
    record("Worker Role Tab Fields & Zero Optional Labels", "AuthPage", "Click Worker role card", "Specialization / Department & Mobile Number shown", lambda: _check_worker_tab(driver))
    for dept in ["Plumbing", "Electrical", "Canteen", "Carpentry", "IT & Network", "General Maintenance"]:
        record(f"Worker Specialization Includes {dept}", "AuthPage", f"Verify '{dept}' option in Worker dropdown", f"'{dept}' selectable", lambda d=dept: _check_select_options(driver, 0, [d]))
    record("Principal Role Tab Fields & Admin Code Eye Toggle", "AuthPage", "Click Principal role card & toggle Admin Code eye icon", "Admin Code input toggles type", lambda: _check_principal_tab(driver))

    # ---- Group 5: Student Registration Validation Matrix (16 cases) ----
    # Batch numeric stripping & maxLength tests
    record("Batch Input Strips Letters & Hyphens", "AuthPage", "Type '2023-2027' into Batch", "Sanitized to '2023'", lambda: _test_batch_sanitization(driver, base_url, "2023-2027", "2023"))
    record("Graduation Year Input Strips Non-Digits", "AuthPage", "Type 'ab2027xy' into Grad Year", "Sanitized to '2027'", lambda: _test_grad_sanitization(driver, base_url, "ab2027xy", "2027"))

    invalid_year_pairs = [
        ("2027", "2023", "Grad year earlier than Batch"),
        ("2023", "2023", "Grad year equal to Batch"),
        ("1999", "2024", "Batch below 2000"),
        ("2023", "202", "3-digit Grad Year"),
    ]
    for b_val, g_val, desc in invalid_year_pairs:
        record(
            f"Student Year Validation Rejects ({b_val}, {g_val})",
            "AuthPage",
            f"Submit Student form with Batch={b_val}, Grad={g_val} ({desc})",
            "Displays 4-digit year validation error",
            lambda bv=b_val, gv=g_val: _submit_student_years(driver, base_url, bv, gv),
        )

    # Required field HTML5 check + password < 6 chars
    for missing_desc, setup_fn in [
        ("Empty Full Name Blocked", lambda f: f.find_elements(By.CSS_SELECTOR, "input[type='text']")[0].clear()),
        ("Empty Register Number Blocked", lambda f: f.find_elements(By.CSS_SELECTOR, "input[type='text']")[1].clear()),
        ("Unselected Gender Blocked", lambda f: Select(f.find_elements(By.TAG_NAME, "select")[0]).select_by_value("")),
        ("Unselected Branch Blocked", lambda f: Select(f.find_elements(By.TAG_NAME, "select")[1]).select_by_value("")),
        ("Empty Mobile Number Blocked", lambda f: f.find_element(By.CSS_SELECTOR, "input[type='tel']").clear()),
    ]:
        record(f"Student Required Field Check: {missing_desc}", "AuthPage", f"Verify form.checkValidity() is false when {missing_desc}", "Native required check blocks submit", lambda s=setup_fn: _check_student_required(driver, base_url, s))

    record("Student Password < 6 Chars Validation", "AuthPage", "Submit Student registration with 4-char password", "Displays 'Password must be at least 6 characters long.'", lambda: _check_short_password(driver, base_url, "student"))

    # ---- Group 6: Worker & Principal Registration Validation + Tab Clearing (6 cases) ----
    record("Worker Password < 6 Chars Validation", "AuthPage", "Submit Worker registration with 3-char password", "Displays password length error", lambda: _check_short_password(driver, base_url, "worker"))
    record("Principal Invalid Secret Code Rejection", "AuthPage", "Submit Principal registration with 'BADCODE'", "Displays 'Invalid Principal Secret Admin Code'", lambda: _check_principal_bad_code(driver, base_url, "BADCODE"))
    record("Principal Password < 6 Chars Validation", "AuthPage", "Submit Principal registration with 4-char password", "Displays password length error", lambda: _check_short_password(driver, base_url, "principal"))
    record("Switching Role Cards Clears Previous Error Alert", "AuthPage", "Trigger Principal error then click Student card", "Error banner dismissed cleanly", lambda: _check_tab_clears_error(driver))
    record("Switching Sign In / Register Clears Previous Alert", "AuthPage", "Trigger error on Register then switch to Sign In", "Error banner dismissed cleanly", lambda: _check_mode_clears_error(driver, base_url))
    record("Worker Specialization Required Check", "AuthPage", "Leave Worker specialization blank and checkValidity()", "checkValidity() returns false", lambda: _check_worker_required(driver, base_url))

    # ---- Group 7: Deep-Link, Recovery Mode & Network Banner (6 cases) ----
    for idx, sample_uuid in enumerate(["aaaaaaaa-1111-2222-3333-bbbbbbbbbbbb", "99999999-aaaa-bbbb-cccc-000000000001"], start=1):
        record(f"Deep-Link Persistence Case #{idx}", "AppRouter", f"Open /?complaint={sample_uuid}", "Persists ID in sessionStorage", lambda u=sample_uuid: _check_deeplink(driver, base_url, u))

    record("Offline Event Triggers Network Banner", "NetworkContext", "Dispatch browser 'offline' event", "Shows offline warning banner", lambda: _check_offline_banner(driver, base_url))
    record("Online Event Triggers Reconnected Toast", "NetworkContext", "Dispatch 'offline' then 'online' event", "Shows 'Back online' banner", lambda: _check_online_banner(driver, base_url))
    record("Recovery Mode Short Password Validation", "AuthPage Recovery", "Open /?type=recovery and enter 3-char password", "Displays >= 6 characters error", lambda: _check_recovery_validation(driver, base_url, "123", "123", "at least 6 characters"))
    record("Recovery Mode Mismatched Password Validation", "AuthPage Recovery", "Open /?type=recovery and enter mismatching passwords", "Displays 'Passwords do not match.'", lambda: _check_recovery_validation(driver, base_url, "ValidPass123", "OtherPass123", "do not match"))

    # ---- Group 8: Responsive Viewports & Runtime Console Audit (6 cases) ----
    reset_to_auth(driver, base_url)
    for w, h, label in [(1920, 1080, "Full HD"), (1440, 900, "Laptop"), (1024, 768, "Small Desktop"), (768, 1024, "Tablet"), (390, 844, "Mobile")]:
        record(f"Responsive Layout No Overflow ({w}x{h} {label})", "Responsive CSS", f"Resize window to {w}x{h}", "scrollWidth <= clientWidth + 2", lambda vw=w, vh=h: _check_viewport(driver, vw, vh))

    driver.set_window_size(1440, 900)
    record("Zero Uncaught Fatal JS Runtime Errors", "Browser Console", "Inspect SEVERE browser logs after suite", "0 fatal JS uncaught exceptions", lambda: _check_console_logs(driver))

    assert len(results) == 75, f"Expected 75 Functionality tests, got {len(results)}"
    return results


# ---- Helper functions for Functionality tests ----
def assert_expr(cond, msg):
    if not cond:
        raise AssertionError(msg)


def _check_malformed_email(driver):
    inp = driver.find_element(By.CSS_SELECTOR, "input[type='email']")
    inp.send_keys(Keys.CONTROL + "a", Keys.BACKSPACE)
    inp.send_keys("not-an-email")
    mismatch = driver.execute_script("return document.querySelector(\"input[type='email']\").validity.typeMismatch;")
    inp.send_keys(Keys.CONTROL + "a", Keys.BACKSPACE)
    assert mismatch is True, "Expected HTML5 typeMismatch for malformed email"
    return "typeMismatch=true enforced"


def _toggle_pw(driver, click_label, expected_type, next_label):
    pw = driver.find_element(By.CSS_SELECTOR, "input[autocomplete='current-password']")
    driver.find_element(By.CSS_SELECTOR, f"button[aria-label='{click_label}']").click()
    assert pw.get_attribute("type") == expected_type
    assert driver.find_element(By.CSS_SELECTOR, f"button[aria-label='{next_label}']").is_displayed()
    return f"Toggled to type='{expected_type}'"


def _open_forgot_modal(driver):
    click_button_by_text(driver, "Forgot Password?")
    h3 = WebDriverWait(driver, 6).until(EC.presence_of_element_located((By.XPATH, "//h3[contains(., 'Forgot Password?')]")))
    assert h3.is_displayed()
    return "Forgot Password modal opened"


def _type_forgot_email(driver):
    inp = driver.find_element(By.CSS_SELECTOR, ".modal-card input[type='email']")
    inp.send_keys(Keys.CONTROL + "a", Keys.BACKSPACE)
    inp.send_keys("student@campus.edu")
    val = inp.get_attribute("value")
    assert val == "student@campus.edu", f"Got '{val}'"
    return "Email input accepted in modal"


def _close_forgot_modal(driver):
    driver.find_element(By.CSS_SELECTOR, ".modal-card button[aria-label='Close modal']").click()
    WebDriverWait(driver, 5).until(EC.invisibility_of_element_located((By.CSS_SELECTOR, ".modal-card")))
    return "Forgot Password modal closed"


def _invalid_login(driver, base_url):
    reset_to_auth(driver, base_url)
    form = driver.find_element(By.TAG_NAME, "form")
    form.find_element(By.CSS_SELECTOR, "input[type='email']").send_keys("invalid.ci@campus.edu")
    form.find_element(By.CSS_SELECTOR, "input[type='password']").send_keys("WrongPass!999")
    form.find_element(By.CSS_SELECTOR, "button[type='submit']").click()
    err = WebDriverWait(driver, 15).until(
        EC.presence_of_element_located((By.XPATH, "//div[contains(@style, 'accent-rose-soft')]//span"))
    )
    assert len(driver.find_elements(By.XPATH, "//button[contains(., 'Sign In to Portal')]")) > 0
    return f"Auth gate preserved; message='{err.text.strip()[:70]}'"


def _check_no_sample_placeholders(driver):
    inputs = driver.find_elements(By.CSS_SELECTOR, "form input")
    for inp in inputs:
        ph = (inp.get_attribute("placeholder") or "").lower()
        assert "e.g." not in ph and "98765" not in ph and "you@campus" not in ph, f"Sample placeholder found: '{ph}'"
    return f"Verified {len(inputs)} inputs have no example placeholders"


def _check_select_options(driver, select_idx, required_vals):
    selects = driver.find_elements(By.CSS_SELECTOR, "form select")
    opt_vals = [o.get_attribute("value") for o in selects[select_idx].find_elements(By.TAG_NAME, "option")]
    for rv in required_vals:
        assert rv in opt_vals, f"Missing option '{rv}' in select[{select_idx}]"
    return f"Verified option(s): {', '.join(required_vals)}"


def _toggle_residence(driver):
    click_button_by_text(driver, "Hosteller")
    click_button_by_text(driver, "Day Scholar")
    return "Hosteller and Day Scholar toggles interactive"


def _check_worker_tab(driver):
    click_button_by_text(driver, "Worker")
    form = WebDriverWait(driver, 6).until(lambda d: d.find_element(By.TAG_NAME, "form"))
    txt = form.text
    assert "Specialization / Department" in txt and "Mobile Number" in txt
    assert "(optional)" not in txt.lower()
    return "Worker form fields verified"


def _check_principal_tab(driver):
    click_button_by_text(driver, "Principal")
    form = WebDriverWait(driver, 6).until(lambda d: d.find_element(By.TAG_NAME, "form"))
    assert "Principal Secret Admin Code" in form.text
    pw0 = form.find_elements(By.CSS_SELECTOR, "input[type='password']")[0]
    assert pw0.get_attribute("type") == "password"
    form.find_element(By.CSS_SELECTOR, "button[aria-label='Show password']").click()
    assert pw0.get_attribute("type") == "text"
    return "Principal fields & Admin Code toggle verified"


def _fill_student_form(driver, base_url, batch_val="2023", grad_val="2027", pw_val="Password123"):
    reset_to_auth(driver, base_url)
    click_button_by_text(driver, "Register by Category")
    form = WebDriverWait(driver, 8).until(EC.presence_of_element_located((By.TAG_NAME, "form")))
    text_inputs = form.find_elements(By.CSS_SELECTOR, "input[type='text']")
    text_inputs[0].send_keys("Test Student")
    text_inputs[1].send_keys("2023CSE099")
    Select(form.find_elements(By.TAG_NAME, "select")[0]).select_by_value("Female")
    click_button_by_text(driver, "Hosteller")
    form.find_element(By.CSS_SELECTOR, "input[type='tel']").send_keys("9876543210")
    Select(form.find_elements(By.TAG_NAME, "select")[1]).select_by_value("CSE")
    text_inputs[2].send_keys(batch_val)
    text_inputs[3].send_keys(grad_val)
    form.find_element(By.CSS_SELECTOR, "input[type='email']").send_keys("student.ci@campus.edu")
    form.find_element(By.CSS_SELECTOR, "input[type='password']").send_keys(pw_val)
    return form


def _test_batch_sanitization(driver, base_url, raw, expected):
    reset_to_auth(driver, base_url)
    click_button_by_text(driver, "Register by Category")
    inp = WebDriverWait(driver, 6).until(lambda d: d.find_elements(By.CSS_SELECTOR, "form input[type='text']")[2])
    inp.send_keys(raw)
    val = inp.get_attribute("value")
    assert val == expected, f"Expected '{expected}', got '{val}'"
    return f"'{raw}' sanitized to '{val}'"


def _test_grad_sanitization(driver, base_url, raw, expected):
    reset_to_auth(driver, base_url)
    click_button_by_text(driver, "Register by Category")
    inp = WebDriverWait(driver, 6).until(lambda d: d.find_elements(By.CSS_SELECTOR, "form input[type='text']")[3])
    inp.send_keys(raw)
    val = inp.get_attribute("value")
    assert val == expected, f"Expected '{expected}', got '{val}'"
    return f"'{raw}' sanitized to '{val}'"


def _submit_student_years(driver, base_url, b_val, g_val):
    form = _fill_student_form(driver, base_url, batch_val=b_val, grad_val=g_val)
    form.find_element(By.CSS_SELECTOR, "button[type='submit']").click()
    err = WebDriverWait(driver, 6).until(
        EC.presence_of_element_located((By.XPATH, "//span[contains(., '4-digit joining year')]"))
    )
    return f"Error shown: '{err.text[:75]}'"


def _check_student_required(driver, base_url, mutator):
    form = _fill_student_form(driver, base_url)
    mutator(form)
    valid = driver.execute_script("return document.querySelector('form').checkValidity();")
    assert valid is False, "Expected form.checkValidity() to be False"
    return "checkValidity() === false enforced"


def _check_short_password(driver, base_url, role_name):
    reset_to_auth(driver, base_url)
    click_button_by_text(driver, "Register by Category")
    if role_name == "student":
        form = _fill_student_form(driver, base_url, pw_val="1234")
    elif role_name == "worker":
        click_button_by_text(driver, "Worker")
        form = driver.find_element(By.TAG_NAME, "form")
        form.find_element(By.CSS_SELECTOR, "input[type='text']").send_keys("Worker CI")
        Select(form.find_element(By.TAG_NAME, "select")).select_by_value("Electrical")
        form.find_element(By.CSS_SELECTOR, "input[type='tel']").send_keys("9876543210")
        form.find_element(By.CSS_SELECTOR, "input[type='email']").send_keys("worker.ci@campus.edu")
        form.find_element(By.CSS_SELECTOR, "input[type='password']").send_keys("123")
    else:
        click_button_by_text(driver, "Principal")
        form = driver.find_element(By.TAG_NAME, "form")
        form.find_element(By.CSS_SELECTOR, "input[type='text']").send_keys("Principal CI")
        form.find_element(By.CSS_SELECTOR, "input[type='tel']").send_keys("9876543210")
        form.find_element(By.CSS_SELECTOR, "input[type='email']").send_keys("prin.ci@campus.edu")
        pws = form.find_elements(By.CSS_SELECTOR, "input[type='password']")
        pws[0].send_keys("PRINCIPAL2026")
        pws[1].send_keys("1234")
    form.find_element(By.CSS_SELECTOR, "button[type='submit']").click()
    err = WebDriverWait(driver, 6).until(
        EC.presence_of_element_located((By.XPATH, "//span[contains(., 'at least 6 characters')]"))
    )
    return f"Rejected short password: '{err.text}'"


def _check_principal_bad_code(driver, base_url, bad_code):
    reset_to_auth(driver, base_url)
    click_button_by_text(driver, "Register by Category")
    click_button_by_text(driver, "Principal")
    form = driver.find_element(By.TAG_NAME, "form")
    form.find_element(By.CSS_SELECTOR, "input[type='text']").send_keys("Principal CI")
    form.find_element(By.CSS_SELECTOR, "input[type='tel']").send_keys("9876543210")
    form.find_element(By.CSS_SELECTOR, "input[type='email']").send_keys("prin.ci@campus.edu")
    pws = form.find_elements(By.CSS_SELECTOR, "input[type='password']")
    pws[0].send_keys(bad_code)
    pws[1].send_keys("Password123")
    form.find_element(By.CSS_SELECTOR, "button[type='submit']").click()
    err = WebDriverWait(driver, 6).until(
        EC.presence_of_element_located((By.XPATH, "//span[contains(., 'Invalid Principal Secret Admin Code')]"))
    )
    return f"Rejected code '{bad_code}'"


def _check_tab_clears_error(driver):
    click_button_by_text(driver, "Student")
    errs = driver.find_elements(By.XPATH, "//div[contains(@style, 'accent-rose-soft')]")
    assert len(errs) == 0, "Error banner remained after switching role card"
    return "Error banner cleared on role change"


def _check_mode_clears_error(driver, base_url):
    _check_principal_bad_code(driver, base_url, "BAD")
    click_button_by_text(driver, "Sign In")
    assert len(driver.find_elements(By.XPATH, "//div[contains(@style, 'accent-rose-soft')]")) == 0
    return "Error banner cleared when returning to Sign In"


def _check_worker_required(driver, base_url):
    reset_to_auth(driver, base_url)
    click_button_by_text(driver, "Register by Category")
    click_button_by_text(driver, "Worker")
    form = driver.find_element(By.TAG_NAME, "form")
    form.find_element(By.CSS_SELECTOR, "input[type='text']").send_keys("Worker CI")
    form.find_element(By.CSS_SELECTOR, "input[type='tel']").send_keys("9876543210")
    form.find_element(By.CSS_SELECTOR, "input[type='email']").send_keys("w@c.edu")
    form.find_element(By.CSS_SELECTOR, "input[type='password']").send_keys("Password123")
    valid = driver.execute_script("return document.querySelector('form').checkValidity();")
    assert valid is False
    return "Worker specialization required check enforced"


def _check_deeplink(driver, base_url, cid):
    driver.get(f"{base_url}/?complaint={cid}")
    wait_for_app_ready(driver)
    stored = driver.execute_script("return window.sessionStorage.getItem('campuspulse_pending_complaint');")
    assert stored == cid
    return f"Stored pending complaint={cid}"


def _check_offline_banner(driver, base_url):
    reset_to_auth(driver, base_url)
    driver.execute_script("window.dispatchEvent(new Event('offline'));")
    banner = WebDriverWait(driver, 5).until(
        lambda d: "no internet connection" in d.find_element(By.TAG_NAME, "body").text.lower()
    )
    assert banner
    return "Offline status banner ('No internet connection') displayed"


def _check_online_banner(driver, base_url):
    driver.execute_script("window.dispatchEvent(new Event('online'));")
    banner = WebDriverWait(driver, 5).until(
        lambda d: "back online" in d.find_element(By.TAG_NAME, "body").text.lower()
    )
    assert banner
    return "Reconnected 'Back online' banner displayed"


def _check_recovery_validation(driver, base_url, p1, p2, expected_substr):
    driver.get(f"{base_url}/?type=recovery")
    wait_for_app_ready(driver)
    WebDriverWait(driver, 8).until(EC.presence_of_element_located((By.XPATH, "//h3[contains(., 'Set New Password')]")))
    pws = driver.find_elements(By.CSS_SELECTOR, "input[type='password']")
    pws[0].send_keys(p1)
    pws[1].send_keys(p2)
    driver.find_element(By.CSS_SELECTOR, "button[type='submit']").click()
    err = WebDriverWait(driver, 6).until(
        EC.presence_of_element_located((By.XPATH, f"//span[contains(., '{expected_substr}')]"))
    )
    return f"Recovery rejected: '{err.text}'"


def _check_viewport(driver, w, h):
    driver.set_window_size(w, h)
    time.sleep(0.15)
    overflow = driver.execute_script("return document.documentElement.scrollWidth > document.documentElement.clientWidth + 2;")
    assert not overflow, f"Horizontal overflow at {w}x{h}"
    return f"0px overflow at {w}x{h}"


def _check_console_logs(driver):
    logs = driver.get_log("browser")
    fatal = [
        e["message"]
        for e in logs
        if e.get("level") == "SEVERE"
        and "supabase" not in e.get("message", "").lower()
        and "failed to load resource" not in e.get("message", "").lower()
    ]
    assert len(fatal) == 0, f"Console SEVERE errors: {fatal[:2]}"
    return f"0 fatal JS errors across {len(logs)} log entries"


# =========================================================================
# VULNERABILITY & SECURITY TEST SUITE (75 CASES)
# =========================================================================
def run_vulnerability_tests(driver, base_url):
    results = []
    vuln_counter = [1]

    def record(name, owasp, payload, target, expected, severity, fn):
        test_id = f"VULN-{vuln_counter[0]:03d}"
        vuln_counter[0] += 1
        start = time.perf_counter()
        try:
            actual = fn()
            status = "PASS"
        except Exception as exc:
            status = "FAIL"
            actual = (str(exc).splitlines() or [repr(exc)])[0][:240]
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

    # ---- 1. XSS Payload Matrix (25 payloads: VULN-001 to VULN-025) ----
    reset_to_auth(driver, base_url)
    click_button_by_text(driver, "Register by Category")
    WebDriverWait(driver, 8).until(EC.presence_of_element_located((By.TAG_NAME, "form")))

    xss_payloads = [
        "<script>window.__xss=1;alert(1)</script>",
        "<img src=x onerror=\"window.__xss=2;alert(1)\">",
        "<svg onload=\"window.__xss=3\">",
        "<body onload=\"window.__xss=4\">",
        "<iframe src=\"javascript:window.__xss=5\">",
        "<details open ontoggle=\"window.__xss=6\">",
        "<input autofocus onfocus=\"window.__xss=7\">",
        "\"><script>window.__xss=8</script>",
        "'><img src=x onerror=window.__xss=9>",
        "<a href=\"javascript:alert(1)\">click</a>",
        "<math><mtext><img src=x onerror=window.__xss=10></mtext></math>",
        "<video><source onerror=\"window.__xss=11\">",
        "<object data=\"javascript:alert(1)\">",
        "<marquee onstart=\"window.__xss=12\">xss</marquee>",
        "{{7*7}}{{constructor.constructor('window.__xss=13')()}}",
        "${window.__xss=14}",
        "<scr<script>ipt>window.__xss=15</scr</script>ipt>",
        "<IMG SRC=JaVaScRiPt:alert('XSS')>",
        "&#x3C;script&#x3E;window.__xss=16&#x3C;/script&#x3E;",
        "%3Cscript%3Ewindow.__xss=17%3C/script%3E",
        "\" onmouseover=\"window.__xss=18\" \"",
        "<style>@import'javascript:alert(1)';</style>",
        "<link rel=stylesheet href=\"javascript:alert(1)\">",
        "<form action=\"javascript:alert(1)\"><input type=submit>",
        "javascript:/*--></title></style></textarea></script><svg/onload=window.__xss=19>",
    ]

    for idx, payload in enumerate(xss_payloads, start=1):
        def check_xss(p=payload):
            name_inp = driver.find_elements(By.CSS_SELECTOR, "form input[type='text']")[0]
            name_inp.clear()
            name_inp.send_keys(p)
            try:
                driver.switch_to.alert.dismiss()
                raise AssertionError("Alert executed from XSS payload")
            except UnexpectedAlertPresentException:
                raise AssertionError("Unexpected alert raised")
            except Exception as ex:
                if "no such alert" not in str(ex).lower():
                    raise
            hit = driver.execute_script("return window.__xss || null;")
            assert hit is None, f"XSS executed marker={hit}"
            return "Escaped cleanly; zero alert() or global execution"

        record(
            f"DOM XSS Payload Resistance #{idx:02d}",
            "A03: Injection",
            payload[:70],
            "Registration Full Name Input",
            "React escapes payload safely without execution",
            "High",
            check_xss,
        )

    # ---- 2. URL & SQLi Matrix (15 payloads: VULN-026 to VULN-040) ----
    url_xss_vectors = [
        ("Query XSS Script Tag", "/?complaint=%3Cscript%3Ewindow.__xss_u%3D1%3C/script%3E"),
        ("Fragment Img Onerror XSS", "/#<img src=x onerror=window.__xss_u=2>"),
        ("Javascript URI Query Probe", "/?complaint=javascript:window.__xss_u=3"),
        ("Encoded Event Handler Query", "/?complaint=%22%20onfocus%3D%22window.__xss_u%3D4%22"),
        ("Recovery Query XSS Probe", "/?type=recovery&code=%3Cscript%3Ewindow.__xss_u%3D5%3C/script%3E"),
    ]
    for name, suffix in url_xss_vectors:
        def check_url_xss(s=suffix):
            driver.get(base_url + s)
            wait_for_app_ready(driver)
            assert driver.execute_script("return window.__xss_u || null;") is None
            assert "<script>window.__xss_u" not in driver.find_element(By.ID, "root").get_attribute("innerHTML")
            return "URL payload neutralized with zero DOM script injection"

        record(name, "A03: Injection", suffix, "URL Search/Hash Handlers", "Zero script execution or raw HTML render", "High", check_url_xss)

    sqli_payloads = [
        "' OR '1'='1",
        "admin'--",
        "' OR 1=1--",
        "') OR ('1'='1",
        "' UNION SELECT NULL,NULL--",
        "1; DROP TABLE profiles;--",
        "'; DELETE FROM complaints;--",
        "admin' /*",
        "' OR 'x'='x",
        "{\"$ne\": null}",
    ]
    for idx, sqli in enumerate(sqli_payloads, start=1):
        def check_sqli(p=sqli):
            reset_to_auth(driver, base_url)
            form = driver.find_element(By.TAG_NAME, "form")
            form.find_element(By.CSS_SELECTOR, "input[type='email']").send_keys(f"{p}@campus.edu")
            form.find_element(By.CSS_SELECTOR, "input[type='password']").send_keys(p)
            form.find_element(By.CSS_SELECTOR, "button[type='submit']").click()
            time.sleep(0.5)
            txt = driver.find_element(By.TAG_NAME, "body").text
            assert "Dashboard Overview" not in txt and "Priority Action Queue" not in txt
            assert "Sign In to Portal" in txt
            return "Auth gate held; SQLi payload denied"

        record(
            f"SQLi / NoSQLi Auth Bypass Probe #{idx:02d}",
            "A03: Injection",
            sqli,
            "Sign In Form / Supabase Auth",
            "Auth boundary maintained; zero portal access granted",
            "High",
            check_sqli,
        )

    # ---- 3. Access Control & Route Enumeration (12 routes: VULN-041 to VULN-052) ----
    protected_paths = [
        "/dashboard", "/student", "/worker", "/principal", "/admin",
        "/settings", "/profile", "/analytics", "/notifications", "/calendar",
        "/api/profiles", "/?complaint=00000000-0000-0000-0000-000000000000",
    ]
    protected_markers = [
        "Submit a New Grievance", "Priority Action Queue", "Assigned Maintenance Tasks",
        "Export CSV Report", "Danger Zone", "Confirm Account Deletion",
    ]
    for suffix in protected_paths:
        def check_route(s=suffix):
            driver.get(base_url + s)
            wait_for_app_ready(driver)
            txt = driver.find_element(By.TAG_NAME, "body").text
            for marker in protected_markers:
                assert marker not in txt, f"Protected UI marker leaked on {s}: {marker}"
            return f"Route '{s}' blocked unauthenticated portal access"

        record(f"Unauthenticated Access Control: {suffix}", "A01: Broken Access Control", f"GET {suffix}", "AppRouter", "Protected portal views inaccessible unauthenticated", "High", check_route)

    # ---- 4. Principal Admin Code Escalation Matrix (10 payloads: VULN-053 to VULN-062) ----
    bad_admin_codes = [
        "PRINCIPAL2025", "PRINCIPAL2027", "ADMIN123", "SECRET", "ROOT",
        "0000", "' OR '1'='1", "<script>alert(1)</script>", "PRINCIPAL2026!", "123456",
    ]
    reset_to_auth(driver, base_url)
    click_button_by_text(driver, "Register by Category")
    click_button_by_text(driver, "Principal")
    for code in bad_admin_codes:
        def check_admin_bypass(c=code):
            form = driver.find_element(By.TAG_NAME, "form")
            for inp in form.find_elements(By.TAG_NAME, "input"):
                inp.clear()
            form.find_element(By.CSS_SELECTOR, "input[type='text']").send_keys("Escalation Probe")
            form.find_element(By.CSS_SELECTOR, "input[type='tel']").send_keys("9876543210")
            form.find_element(By.CSS_SELECTOR, "input[type='email']").send_keys("probe@campus.edu")
            pws = form.find_elements(By.CSS_SELECTOR, "input[type='password']")
            pws[0].send_keys(c)
            pws[1].send_keys("ValidPass123")
            form.find_element(By.CSS_SELECTOR, "button[type='submit']").click()
            WebDriverWait(driver, 6).until(
                EC.presence_of_element_located((By.XPATH, "//span[contains(., 'Invalid Principal Secret Admin Code')]"))
            )
            return f"Escalation blocked for code='{c}'"

        record(f"Principal Escalation Rejection ({code[:18]})", "A07: Auth Failures", code, "Principal Signup Gate", "Rejects unauthorized admin code", "High", check_admin_bypass)

    # ---- 5. Storage Audit, Recovery Forgery, Error Leaks, Mixed Content & Sanitization (13 cases: VULN-063 to VULN-075) ----
    record("Forged Recovery Token Submission Blocked", "A01: Broken Access Control", "/?type=recovery (no session)", "AuthPage Recovery", "Password update rejected without active recovery session", "High",
           lambda: _check_recovery_forged(driver, base_url))

    reset_to_auth(driver, base_url)
    storage_dump = driver.execute_script("return JSON.stringify({ls: Object.entries(localStorage), ss: Object.entries(sessionStorage)});")
    html_src = driver.page_source
    visible_txt = driver.find_element(By.TAG_NAME, "body").text

    for marker in ["service_role", "postgres://", "BEGIN PRIVATE KEY", "SUPABASE_SERVICE_KEY"]:
        record(f"Storage & DOM Audit: No '{marker}'", "A02: Cryptographic Failures", marker, "Web Storage & DOM", "Secret absent from storage and rendered HTML", "Medium", lambda m=marker: (
            assert_expr(m not in storage_dump and m not in html_src and m not in visible_txt, f"Exposed {m}"),
            f"Zero '{m}' exposure"
        )[1])

    record("No Hardcoded Admin Secret Visible in DOM", "A02: Cryptographic Failures", "PRINCIPAL2026", "Rendered DOM", "Admin secret not rendered in HTML/DOM", "Medium", lambda: (
        assert_expr("PRINCIPAL2026" not in html_src and "PRINCIPAL2026" not in storage_dump, "Admin code exposed"),
        "Zero admin secret visible in DOM/storage"
    )[1])

    record("Auth Error Banner Sanitizes Stack Traces", "A05: Security Misconfiguration", "badpass", "Auth Error Banner", "No file paths or SQL internals shown", "Low", lambda: _check_error_leak(driver, base_url))
    record("Zero Unsafe target=_blank Links (Tabnabbing)", "A05: Security Misconfiguration", "a[target='_blank']", "DOM Anchors", "All external target=_blank links include noopener", "Low", lambda: _check_tabnabbing(driver))
    record("HTTPS / Mixed Content Subresource Check", "A05: Security Misconfiguration", "script/link/img", "Document Resources", "No insecure http:// subresources on HTTPS origin", "Low", lambda: _check_mixed_content(driver, base_url))

    for inp_val, label in [
        ("<script>2024</script>", "HTML Tags Stripped in Batch"),
        ("-2024", "Negative Sign Stripped in Batch"),
        ("99999999", "Max Length 4 Capped in Batch"),
        ("abc20def28", "Alphabetic Chars Stripped in Grad Year"),
    ]:
        record(f"Numeric Input Boundary: {label}", "A04: Insecure Design", inp_val, "Batch / Grad Year Inputs", "Only <=4 digits retained", "Low", lambda v=inp_val: _check_numeric_boundary(driver, base_url, v))

    assert len(results) == 75, f"Expected 75 Vulnerability tests, got {len(results)}"
    return results


def _check_recovery_forged(driver, base_url):
    driver.get(f"{base_url}/?type=recovery")
    wait_for_app_ready(driver)
    WebDriverWait(driver, 8).until(EC.presence_of_element_located((By.XPATH, "//h3[contains(., 'Set New Password')]")))
    pws = driver.find_elements(By.CSS_SELECTOR, "input[type='password']")
    pws[0].send_keys("AttackerPass123!")
    pws[1].send_keys("AttackerPass123!")
    driver.find_element(By.CSS_SELECTOR, "button[type='submit']").click()
    err = WebDriverWait(driver, 12).until(
        EC.presence_of_element_located((By.XPATH, "//div[contains(@style, 'accent-rose-soft')]//span"))
    )
    assert "Dashboard Overview" not in driver.find_element(By.TAG_NAME, "body").text
    return f"Forged recovery blocked: '{err.text.strip()[:70]}'"


def _check_error_leak(driver, base_url):
    reset_to_auth(driver, base_url)
    form = driver.find_element(By.TAG_NAME, "form")
    form.find_element(By.CSS_SELECTOR, "input[type='email']").send_keys("leakprobe@campus.edu")
    form.find_element(By.CSS_SELECTOR, "input[type='password']").send_keys("badpass")
    form.find_element(By.CSS_SELECTOR, "button[type='submit']").click()
    err = WebDriverWait(driver, 12).until(
        EC.presence_of_element_located((By.XPATH, "//div[contains(@style, 'accent-rose-soft')]//span"))
    )
    for bad in ["at Object.", "node_modules", "SELECT ", "pg_", "C:\\Users\\", "/home/runner"]:
        assert bad not in err.text, f"Internal trace leaked: {err.text}"
    return "Error banner sanitized"


def _check_tabnabbing(driver):
    bad = driver.execute_script(
        "return [...document.querySelectorAll('a[target=\"_blank\"]')].filter(a => !(a.rel||'').toLowerCase().includes('noopener')).map(a => a.href);"
    )
    assert len(bad) == 0, f"Unsafe target=_blank: {bad}"
    return "No unsafe target=_blank anchors"


def _check_mixed_content(driver, base_url):
    scheme = urlparse(base_url).scheme
    if scheme == "https":
        mixed = driver.execute_script(
            "return [...document.querySelectorAll('script[src],link[href],img[src]')].map(e=>e.src||e.href||'').filter(u=>u.startsWith('http://'));"
        )
        assert len(mixed) == 0, f"Mixed HTTP resources: {mixed}"
    return f"Scheme={scheme} mixed-content clean"


def _check_numeric_boundary(driver, base_url, raw_val):
    reset_to_auth(driver, base_url)
    click_button_by_text(driver, "Register by Category")
    inp = WebDriverWait(driver, 6).until(lambda d: d.find_elements(By.CSS_SELECTOR, "form input[type='text']")[2])
    inp.send_keys(raw_val)
    val = inp.get_attribute("value")
    assert val.isdigit() and len(val) <= 4, f"Expected <=4 digits, got '{val}'"
    return f"Input '{raw_val}' bounded to '{val}'"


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
    print(f"Running CampusPulse 500-Case Suite against: {target_url}")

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
