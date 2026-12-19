import json
import os
from datetime import datetime, timezone
from openpyxl import Workbook
from openpyxl.chart import BarChart, PieChart, Reference
from openpyxl.chart.label import DataLabelList
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter


HEADER_FILL = PatternFill(start_color="1E3A8A", end_color="1E3A8A", fill_type="solid")
SUBHEADER_FILL = PatternFill(start_color="E2E8F0", end_color="E2E8F0", fill_type="solid")
PASS_FILL = PatternFill(start_color="DCFCE7", end_color="DCFCE7", fill_type="solid")
FAIL_FILL = PatternFill(start_color="FEE2E2", end_color="FEE2E2", fill_type="solid")
SKIP_FILL = PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid")
CARD_FILL = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")

HEADER_FONT = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
TITLE_FONT = Font(name="Calibri", size=16, bold=True, color="1E3A8A")
SUBTITLE_FONT = Font(name="Calibri", size=10, italic=True, color="475569")
SECTION_FONT = Font(name="Calibri", size=12, bold=True, color="0F172A")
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


def auto_fit_columns(ws, min_width=12, max_width=56):
    for col in ws.columns:
        col_idx = col[0].column
        max_len = 0
        for cell in col:
            val = str(cell.value or "")
            longest_line = max((len(line) for line in val.splitlines()), default=0)
            if longest_line > max_len:
                max_len = longest_line
        ws.column_dimensions[get_column_letter(col_idx)].width = max(
            min_width, min(max_len + 4, max_width)
        )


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
        ws.row_dimensions[r_idx].height = 26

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


def generate_reports(reports_dir, target_meta, func_results, vuln_results, unit_results):
    os.makedirs(reports_dir, exist_ok=True)
    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")

    func_stats = compute_stats(func_results)
    vuln_stats = compute_stats(vuln_results)
    unit_stats = compute_stats(unit_results)
    all_items = func_results + vuln_results + unit_results
    overall = compute_stats(all_items)

    avg_duration_s = (
        round(
            sum(float(x.get("duration_s", x.get("duration_ms", 0) / 1000.0)) for x in all_items)
            / len(all_items),
            3,
        )
        if all_items
        else 0.0
    )

    wb = Workbook()
    summary_ws = wb.active
    summary_ws.title = "Excel Analysis Summary"

    summary_ws["A1"] = "CampusPulse Android App — Appium E2E & Excel Analysis Report"
    summary_ws["A1"].font = TITLE_FONT
    summary_ws.merge_cells("A1:G1")
    summary_ws.row_dimensions[1].height = 30

    device_label = target_meta.get("device_name", "Android Device")
    pkg_label = target_meta.get("app_package", "com.campuspulse.app")
    summary_ws["A2"] = (
        f"Package: {pkg_label}  |  Device: {device_label}  |  "
        f"Appium Server: {target_meta.get('appium_url', 'http://127.0.0.1:4723')}  |  Generated: {generated_at}"
    )
    summary_ws["A2"].font = SUBTITLE_FONT
    summary_ws.merge_cells("A2:G2")

    overall_label = (
        "PASSED"
        if overall["failed"] == 0 and overall["skipped"] == 0 and overall["total"] > 0
        else ("PARTIAL / SKIPPED" if overall["failed"] == 0 and overall["skipped"] > 0 else "FAILED")
    )

    meta_rows = [
        ("Application Package", pkg_label),
        ("APK Path", target_meta.get("apk_path", "android/app/build/outputs/apk/debug/app-debug.apk")),
        ("Target Device / UDID", f"{device_label} ({target_meta.get('udid', 'N/A')})"),
        ("Android OS Version", target_meta.get("platform_version", "N/A")),
        ("Automation Engine", target_meta.get("automation_name", "UiAutomator2 + Hybrid WebView")),
        ("Total Executed Cases", f"{overall['total'] - overall['skipped']} / {overall['total']}"),
        ("Average Case Duration (s)", avg_duration_s),
        ("Overall Result", overall_label),
    ]
    start_meta = 4
    for idx, (label, val) in enumerate(meta_rows, start=start_meta):
        c1 = summary_ws.cell(row=idx, column=1, value=label)
        c2 = summary_ws.cell(row=idx, column=2, value=val)
        summary_ws.merge_cells(start_row=idx, start_column=2, end_row=idx, end_column=4)
        c1.font = BOLD_FONT
        c1.fill = CARD_FILL
        if val == "PASSED":
            c2.font = PASS_FONT
            c2.fill = PASS_FILL
        elif val in ("FAILED", "PARTIAL / SKIPPED"):
            c2.font = FAIL_FONT if val == "FAILED" else SKIP_FONT
            c2.fill = FAIL_FILL if val == "FAILED" else SKIP_FILL
        else:
            c2.font = BODY_FONT
        c1.border = THIN_BORDER
        for col_m in range(2, 5):
            summary_ws.cell(row=idx, column=col_m).border = THIN_BORDER

    # Suite Breakdown Table
    table_start = start_meta + len(meta_rows) + 2
    summary_ws.cell(row=table_start - 1, column=1, value="Suite-Level Execution Breakdown").font = SECTION_FONT

    headers = ["Test Suite", "Total Cases", "Passed", "Failed", "Skipped", "Pass Rate (%)"]
    for col_idx, h in enumerate(headers, start=1):
        c = summary_ws.cell(row=table_start, column=col_idx, value=h)
        c.fill = HEADER_FILL
        c.font = HEADER_FONT
        c.alignment = Alignment(horizontal="center", vertical="center")
        c.border = THIN_BORDER
    summary_ws.row_dimensions[table_start].height = 24

    suite_rows = [
        ("Appium Functionality E2E (Native + WebView)", func_stats),
        ("Appium Mobile Security & OWASP", vuln_stats),
        ("Android Unit, APK, Manifest & i18n", unit_stats),
        ("TOTAL", overall),
    ]
    for offset, (name, st) in enumerate(suite_rows, start=1):
        r = table_start + offset
        vals = [name, st["total"], st["passed"], st["failed"], st["skipped"], st["pass_rate"]]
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

    # Module Breakdown Table for Analytics
    module_counts = {}
    for item in all_items:
        mod = item.get("module") or item.get("owasp") or "General"
        bucket = module_counts.setdefault(mod, {"total": 0, "passed": 0, "failed": 0, "skipped": 0})
        bucket["total"] += 1
        st = item.get("status", "")
        if st == "PASS":
            bucket["passed"] += 1
        elif st == "FAIL":
            bucket["failed"] += 1
        elif st == "SKIP":
            bucket["skipped"] += 1

    mod_start = table_start + len(suite_rows) + 3
    summary_ws.cell(row=mod_start - 1, column=1, value="Module & OWASP Category Coverage Analysis").font = SECTION_FONT
    mod_headers = ["Module / Domain", "Total", "Passed", "Failed", "Skipped", "Pass Rate (%)"]
    for col_idx, h in enumerate(mod_headers, start=1):
        c = summary_ws.cell(row=mod_start, column=col_idx, value=h)
        c.fill = HEADER_FILL
        c.font = HEADER_FONT
        c.alignment = Alignment(horizontal="center", vertical="center")
        c.border = THIN_BORDER
    summary_ws.row_dimensions[mod_start].height = 24

    for idx, (mod_name, st) in enumerate(sorted(module_counts.items()), start=1):
        r = mod_start + idx
        executed = st["total"] - st["skipped"]
        rate = round((st["passed"] / executed) * 100, 1) if executed > 0 else 0.0
        vals = [mod_name, st["total"], st["passed"], st["failed"], st["skipped"], rate]
        for col_idx, val in enumerate(vals, start=1):
            c = summary_ws.cell(row=r, column=col_idx, value=val)
            c.border = THIN_BORDER
            c.font = BOLD_FONT if col_idx == 1 else BODY_FONT
            c.fill = CARD_FILL
            c.alignment = Alignment(horizontal="left" if col_idx == 1 else "center", vertical="center")

    # Charts placed cleanly to the right of metadata / tables
    bar_chart = BarChart()
    bar_chart.type = "col"
    bar_chart.grouping = "stacked"
    bar_chart.title = "Test Cases by Suite (Pass / Fail / Skip)"
    bar_chart.y_axis.title = "Case Count"
    bar_chart.x_axis.title = "Suite"
    data_ref = Reference(
        summary_ws,
        min_col=3,
        max_col=5,
        min_row=table_start,
        max_row=table_start + 3,
    )
    cats_ref = Reference(summary_ws, min_col=1, min_row=table_start + 1, max_row=table_start + 3)
    bar_chart.add_data(data_ref, titles_from_data=True)
    bar_chart.set_categories(cats_ref)
    bar_chart.width = 16
    bar_chart.height = 10
    summary_ws.add_chart(bar_chart, "H4")

    # Pie chart summary cells in hidden/compact helper range or direct overall totals
    pie_start = mod_start
    summary_ws.cell(row=pie_start, column=8, value="Outcome").font = HEADER_FONT
    summary_ws.cell(row=pie_start, column=8).fill = HEADER_FILL
    summary_ws.cell(row=pie_start, column=9, value="Count").font = HEADER_FONT
    summary_ws.cell(row=pie_start, column=9).fill = HEADER_FILL
    for offset, (lbl, cnt) in enumerate(
        [("Passed", overall["passed"]), ("Failed", overall["failed"]), ("Skipped", overall["skipped"])],
        start=1,
    ):
        summary_ws.cell(row=pie_start + offset, column=8, value=lbl).border = THIN_BORDER
        summary_ws.cell(row=pie_start + offset, column=9, value=cnt).border = THIN_BORDER

    pie = PieChart()
    pie.title = f"Overall Outcome ({overall['total']} Total Cases)"
    pie_data = Reference(summary_ws, min_col=9, min_row=pie_start, max_row=pie_start + 3)
    pie_cats = Reference(summary_ws, min_col=8, min_row=pie_start + 1, max_row=pie_start + 3)
    pie.add_data(pie_data, titles_from_data=True)
    pie.set_categories(pie_cats)
    pie.dataLabels = DataLabelList()
    pie.dataLabels.showPercent = True
    pie.width = 14
    pie.height = 9
    summary_ws.add_chart(pie, "H20")

    auto_fit_columns(summary_ws, min_width=14, max_width=48)

    # Sheet 2: Appium Functionality E2E
    write_table_sheet(
        wb,
        "Appium Functionality E2E",
        [
            "Test ID",
            "Test Case Name",
            "Module / Screen",
            "Context (Native/WebView)",
            "Steps / Input",
            "Expected Result",
            "Actual Result",
            "Status",
            "Duration (s)",
            "Screenshot",
        ],
        [
            [
                r["id"],
                r["name"],
                r["module"],
                r.get("context", "HYBRID"),
                r["steps"],
                r["expected"],
                r["actual"],
                r["status"],
                r["duration_s"],
                r.get("screenshot", ""),
            ]
            for r in func_results
        ],
        status_col_idx=8,
    )

    # Sheet 3: Appium Vulnerability & Security Tests
    write_table_sheet(
        wb,
        "Appium Security Tests",
        [
            "Test ID",
            "Security Check",
            "OWASP Category",
            "Attack Vector / Payload",
            "Target Surface",
            "Expected Defense",
            "Observed Result",
            "Severity",
            "Status",
        ],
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

    # Sheet 4: Android Unit, APK & i18n Tests
    write_table_sheet(
        wb,
        "Android Unit & APK Checks",
        [
            "Test ID",
            "Source Module",
            "Function / Target",
            "Test Input",
            "Expected Output",
            "Actual Output",
            "Status",
            "Duration (ms)",
        ],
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

    xlsx_path = os.path.join(reports_dir, "CampusPulse_Android_Appium_Report.xlsx")
    wb.save(xlsx_path)

    md_lines = [
        "# CampusPulse Android Appium & E2E Test Summary",
        "",
        f"- **Package:** `{pkg_label}` | **Device:** `{device_label}`",
        f"- **Generated:** `{generated_at}`",
        f"- **Overall Result:** **{overall_label}** ({overall['passed']}/{overall['total']} passed, {overall['failed']} failed, {overall['skipped']} skipped — **{overall['pass_rate']}%**)",
        "",
        "## Suite Breakdown",
        "",
        "| Suite | Total | Passed | Failed | Skipped | Pass Rate |",
        "| --- | ---: | ---: | ---: | ---: | ---: |",
        f"| Appium Functionality E2E | {func_stats['total']} | {func_stats['passed']} | {func_stats['failed']} | {func_stats['skipped']} | {func_stats['pass_rate']}% |",
        f"| Appium Security & OWASP | {vuln_stats['total']} | {vuln_stats['passed']} | {vuln_stats['failed']} | {vuln_stats['skipped']} | {vuln_stats['pass_rate']}% |",
        f"| Android Unit, APK & i18n | {unit_stats['total']} | {unit_stats['passed']} | {unit_stats['failed']} | {unit_stats['skipped']} | {unit_stats['pass_rate']}% |",
        f"| **Total** | **{overall['total']}** | **{overall['passed']}** | **{overall['failed']}** | **{overall['skipped']}** | **{overall['pass_rate']}%** |",
    ]

    md_path = os.path.join(reports_dir, "android_test_summary.md")
    with open(md_path, "w", encoding="utf-8") as f:
        f.write("\n".join(md_lines) + "\n")

    raw_json_path = os.path.join(reports_dir, "all_test_results.json")
    with open(raw_json_path, "w", encoding="utf-8") as f:
        json.dump(
            {
                "generated_at": generated_at,
                "target": target_meta,
                "overall": overall,
                "suites": {
                    "functionality": func_stats,
                    "vulnerability": vuln_stats,
                    "unit": unit_stats,
                },
                "functionality": func_results,
                "vulnerability": vuln_results,
                "unit": unit_results,
            },
            f,
            indent=2,
        )

    return xlsx_path, md_path, overall
