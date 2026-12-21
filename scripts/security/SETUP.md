# CampusPulse Security Review Tooling Setup & Usage

## 1. Prerequisites
- Node.js 20+
- Optional for full CI-equivalent local scanning: `semgrep`, `trivy`, `gitleaks`

## 2. Install Security Report Generator Dependencies
```bash
cd scripts/security
npm install
```

## 3. Run Local Security Assessment & Generate Reports
```bash
cd scripts/security
npm run all
```

### Optional Non-Destructive Live Header/CORS Check
To perform read-only `GET` security header checks against a staging API URL:
```bash
API_BASE_URL=https://your-staging-endpoint.example.com npm run all
```

## 4. Generated Outputs
All outputs are written to `Vulnerability Test Results/`:
- `security-review.md` — Full Phase 1–7 Security Assessment
- `executive-summary.md` — Concise Executive Summary & Security Score
- `dependency-report.md` — Package Manifest & Vulnerability Breakdown
- `endpoint-inventory.xlsx` — 4-Sheet Workbook (`Security Findings`, `Endpoint Inventory`, `Dependency Vulnerabilities`, `Risk Summary`)
- `findings.xlsx` — 4-Sheet Workbook (`Security Findings`, `Endpoint Inventory`, `Dependency Vulnerabilities`, `Risk Summary`)
