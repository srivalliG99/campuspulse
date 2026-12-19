import json
import os
from datetime import datetime, timezone
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter


HEADER_FILL = PatternFill(start_color="1E3A8A", end_color="1E3A8A", fill_type="solid")
SUBHEADER_FILL = PatternFill(start_color="E2E8F0", end_color="E2E8F0", fill_type="solid")
PASS_FILL = PatternFill(start_color="DCFCE7", end_color="DCFCE7", fill_type="solid")
FAIL_FILL = PatternFill(start_color="FEE2E2", end_color="FEE2E2", fill_type="solid")
SKIP_FILL = PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid")
CARD_FILL = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")

HEADER_FONT = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
TITLE_FONT = Font(name="Calibri", size=15, bold=True, color="1E3A8A")
SUBTITLE_FONT = Font(name="Calibri", size=10, italic=True, color="475569")
BOLD_FONT = Font(name="Calibri", size=10, bold=True, color="0F172A")
BODY_FONT = Font(name="Calibri", size=10, color="1E293B")
PASS_FONT = Font(name="Calibri", size=10, bold=True, color="166534")
FAIL_FONT = Font(name="Calibri", size=10, bold=True, color="991B1B")
SKIP_FONT = Font(name="Calibri", size=10, bold=True, color="92400E")

THIN_BORDER = Border(
    left=Side(style="thin", color="CBD5E1"),
    right=Side(style="thin", color="CBD5E1"),
    top=Side(style="thin", color="CBD5E1"),
    bottom=Side(style="thin", color="CBD5E1"),
)


def style_status_cell(cell, status_val):
    s = str(status_val or "").upper()
    if s == "PASS":
        cell.fill = PASS_FILL
        cell.font = PASS_FONT
    elif s == "FAIL":
        cell.fill = FAIL_FILL
        cell.font = FAIL_FONT
    elif s == "SKIP":
        cell.fill = SKIP_FILL
        cell.font = SKIP_FONT
    cell.alignment = Alignment(horizontal="center", vertical="center")


def auto_fit_columns(ws, min_width=12, max_width=55):
    for col in ws.columns:
        col_idx = col[0].column
        max_len = 0
        for cell in col:
            val = str(cell.value or "")
            longest_line = max((len(line) for line in val.splitlines()), default=0)
            if longest_line > max_len:
                max_len = longest_line
        ws.column_dimensions[get_column_letter(col_idx)].width = max(min_width, min(max_len + 4, max_width))


def write_table_sheet(wb, title, headers, rows, status_col_idx):
    ws = wb.create_sheet(title=title)
    ws.views.sheetView[0].showGridLines = True

    ws.append(headers)
    for col_idx in range(1, len(headers) + 1):
        c = ws.cell(row=1, column=col_idx)
        c.fill = HEADER_FILL
        c.font = HEADER_FONT
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        c.border = THIN_BORDER
    ws.row_dimensions[1].height = 26

    for r_idx, row_vals in enumerate(rows, start=2):
        ws.append(row_vals)
        for c_idx in range(1, len(headers) + 1):
            cell = ws.cell(row=r_idx, column=c_idx)
            cell.border = THIN_BORDER
            if c_idx == status_col_idx:
                style_status_cell(cell, cell.value)
            else:
                cell.font = BOLD_FONT if c_idx == 1 else BODY_FONT
                cell.alignment = Alignment(
                    horizontal="center" if c_idx == 1 else "left",
                    vertical="top",
                    wrap_text=True,
                )
        ws.row_dimensions[r_idx].height = 28

    ws.freeze_panes = "A2"
    ws.auto_filter.ref = f"A1:{get_column_letter(len(headers))}{max(len(rows) + 1, 1)}"
    auto_fit_columns(ws)
    return ws


def compute_stats(items):
    total = len(items)
    passed = sum(1 for x in items if x.get("status") == "PASS")
    failed = sum(1 for x in items if x.get("status") == "FAIL")
    skipped = sum(1 for x in items if x.get("status") == "SKIP")
    executed = total - skipped
    rate = round((passed / executed) * 100, 1) if executed > 0 else 0.0
    return {
        "total": total,
        "passed": passed,
        "failed": failed,
        "skipped": skipped,
        "pass_rate": rate,
    }


def generate_reports(reports_dir, target_url, func_results, vuln_results, unit_results):
    os.makedirs(reports_dir, exist_ok=True)
    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    commit_sha = os.environ.get("GITHUB_SHA", "local-run")[:10]
    branch = os.environ.get("GITHUB_REF_NAME", "local")
    run_number = os.environ.get("GITHUB_RUN_NUMBER", "local")

    func_stats = compute_stats(func_results)
    vuln_stats = compute_stats(vuln_results)
    unit_stats = compute_stats(unit_results)
    all_items = func_results + vuln_results + unit_results
    overall = compute_stats(all_items)

    wb = Workbook()
    summary_ws = wb.active
    summary_ws.title = "Summary"

    summary_ws["A1"] = "CampusPulse — Automated Test Execution Report"
    summary_ws["A1"].font = TITLE_FONT
    summary_ws.merge_cells("A1:F1")
    summary_ws.row_dimensions[1].height = 28

    summary_ws["A2"] = f"Target Web App: {target_url}  |  Generated: {generated_at}"
    summary_ws["A2"].font = SUBTITLE_FONT
    summary_ws.merge_cells("A2:F2")

    meta_rows = [
        ("Repository", os.environ.get("GITHUB_REPOSITORY", "srivalliG99/campuspulse")),
        ("Branch", branch),
        ("Commit SHA", commit_sha),
        ("CI Run #", run_number),
        ("Test Target URL", target_url),
        ("Overall Status", "PASSED" if overall["failed"] == 0 else "FAILED"),
    ]
    start_meta = 4
    for idx, (label, val) in enumerate(meta_rows, start=start_meta):
        c1 = summary_ws.cell(row=idx, column=1, value=label)
        c2 = summary_ws.cell(row=idx, column=2, value=val)
        c1.font = BOLD_FONT
        c1.fill = CARD_FILL
        c2.font = PASS_FONT if val == "PASSED" else (FAIL_FONT if val == "FAILED" else BODY_FONT)
        if val == "PASSED":
            c2.fill = PASS_FILL
        elif val == "FAILED":
            c2.fill = FAIL_FILL
        c1.border = THIN_BORDER
        c2.border = THIN_BORDER

    table_start = start_meta + len(meta_rows) + 2
    headers = ["Test Suite", "Total Cases", "Passed", "Failed", "Skipped", "Pass Rate (%)"]
    for col_idx, h in enumerate(headers, start=1):
        c = summary_ws.cell(row=table_start, column=col_idx, value=h)
        c.fill = HEADER_FILL
        c.font = HEADER_FONT
        c.alignment = Alignment(horizontal="center", vertical="center")
        c.border = THIN_BORDER
    summary_ws.row_dimensions[table_start].height = 24

    suite_rows = [
        ("Functionality E2E (Selenium)", func_stats),
        ("Vulnerability & Security (Selenium)", vuln_stats),
        ("Unit Tests (Vitest/Node)", unit_stats),
        ("TOTAL", overall),
    ]
    for offset, (name, st) in enumerate(suite_rows, start=1):
        r = table_start + offset
        vals = [name, st["total"], st["passed"], st["failed"], st["skipped"], f"{st['pass_rate']}%"]
        is_total = name == "TOTAL"
        for col_idx, val in enumerate(vals, start=1):
            c = summary_ws.cell(row=r, column=col_idx, value=val)
            c.border = THIN_BORDER
            c.font = BOLD_FONT if is_total or col_idx == 1 else BODY_FONT
            c.fill = SUBHEADER_FILL if is_total else CARD_FILL
            c.alignment = Alignment(horizontal="left" if col_idx == 1 else "center", vertical="center")
            if col_idx == 4 and st["failed"] > 0:
                c.fill = FAIL_FILL
                c.font = FAIL_FONT
            elif col_idx == 3 and st["passed"] > 0 and not is_total:
                c.fill = PASS_FILL
                c.font = PASS_FONT

    auto_fit_columns(summary_ws, min_width=16, max_width=52)

    # Sheet 2: Functionality Tests
    write_table_sheet(
        wb,
        "Functionality Tests",
        ["Test ID", "Test Case Name", "Module / Screen", "Steps / Input", "Expected Result", "Actual Result", "Status", "Duration (s)", "Screenshot"],
        [
            [
                r["id"],
                r["name"],
                r["module"],
                r["steps"],
                r["expected"],
                r["actual"],
                r["status"],
                r["duration_s"],
                r.get("screenshot", ""),
            ]
            for r in func_results
        ],
        status_col_idx=7,
    )

    # Sheet 3: Vulnerability Tests
    write_table_sheet(
        wb,
        "Vulnerability Tests",
        ["Test ID", "Security Check", "OWASP Category", "Attack Vector / Payload", "Target Surface", "Expected Defense", "Observed Result", "Severity", "Status"],
        [
            [
                r["id"],
                r["name"],
                r["owasp"],
                r["payload"],
                r["target"],
                r["expected"],
                r["actual"],
                r["severity"],
                r["status"],
            ]
            for r in vuln_results
        ],
        status_col_idx=9,
    )

    # Sheet 4: Unit Tests
    write_table_sheet(
        wb,
        "Unit Tests",
        ["Test ID", "Source Module", "Function / Export", "Test Input", "Expected Output", "Actual Output", "Status", "Duration (ms)"],
        [
            [
                r["id"],
                r["module"],
                r["function"],
                r["input"],
                r["expected"],
                r["actual"],
                r["status"],
                r["duration_ms"],
            ]
            for r in unit_results
        ],
        status_col_idx=7,
    )

    xlsx_path = os.path.join(reports_dir, "CampusPulse_Test_Report.xlsx")
    wb.save(xlsx_path)

    # Build Markdown Summary for GitHub Actions Job Summary & CLI output
    md_lines = [
        "# CampusPulse Automated Test Summary",
        "",
        f"- **Target URL:** `{target_url}`",
        f"- **Commit:** `{commit_sha}` (`{branch}`)  |  **Generated:** `{generated_at}`",
        f"- **Overall Result:** **{'PASSED' if overall['failed'] == 0 else 'FAILED'}** ({overall['passed']}/{overall['total']} passed, {overall['failed']} failed, {overall['skipped']} skipped — **{overall['pass_rate']}%**)",
        "",
        "## Suite Breakdown",
        "",
        "| Suite | Total | Passed | Failed | Skipped | Pass Rate |",
        "| --- | ---: | ---: | ---: | ---: | ---: |",
        f"| Functionality E2E (Selenium) | {func_stats['total']} | {func_stats['passed']} | {func_stats['failed']} | {func_stats['skipped']} | {func_stats['pass_rate']}% |",
        f"| Vulnerability & Security (Selenium) | {vuln_stats['total']} | {vuln_stats['passed']} | {vuln_stats['failed']} | {vuln_stats['skipped']} | {vuln_stats['pass_rate']}% |",
        f"| Unit Tests (Utils & i18n) | {unit_stats['total']} | {unit_stats['passed']} | {unit_stats['failed']} | {unit_stats['skipped']} | {unit_stats['pass_rate']}% |",
        f"| **Total** | **{overall['total']}** | **{overall['passed']}** | **{overall['failed']}** | **{overall['skipped']}** | **{overall['pass_rate']}%** |",
        "",
        "## Functionality Test Cases",
        "",
        "| ID | Test Case | Status | Observed Result |",
        "| --- | --- | :---: | --- |",
    ]
    for r in func_results:
        badge = "PASS" if r["status"] == "PASS" else ("FAIL" if r["status"] == "FAIL" else "SKIP")
        md_lines.append(f"| `{r['id']}` | {r['name']} | **{badge}** | {str(r['actual']).replace('|', '/')} |")

    md_lines.extend([
        "",
        "## Vulnerability & Security Test Cases",
        "",
        "| ID | Security Check | OWASP | Status | Observed Result |",
        "| --- | --- | --- | :---: | --- |",
    ])
    for r in vuln_results:
        badge = "PASS" if r["status"] == "PASS" else "FAIL"
        md_lines.append(f"| `{r['id']}` | {r['name']} | {r['owasp']} | **{badge}** | {str(r['actual']).replace('|', '/')} |")

    md_lines.extend([
        "",
        "## Unit Test Cases",
        "",
        "| ID | Module | Function | Status | Actual |",
        "| --- | --- | --- | :---: | --- |",
    ])
    for r in unit_results:
        badge = "PASS" if r["status"] == "PASS" else "FAIL"
        md_lines.append(f"| `{r['id']}` | `{r['module']}` | `{r['function']}` | **{badge}** | {str(r['actual']).replace('|', '/')} |")

    md_path = os.path.join(reports_dir, "test_summary.md")
    with open(md_path, "w", encoding="utf-8") as f:
        f.write("\n".join(md_lines) + "\n")

    raw_json_path = os.path.join(reports_dir, "all_test_results.json")
    with open(raw_json_path, "w", encoding="utf-8") as f:
        json.dump(
            {
                "generated_at": generated_at,
                "target_url": target_url,
                "overall": overall,
                "functionality": func_results,
                "vulnerability": vuln_results,
                "unit": unit_results,
            },
            f,
            indent=2,
        )

    return xlsx_path, md_path, overall
