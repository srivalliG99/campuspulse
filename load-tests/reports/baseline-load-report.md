# Baseline / Load Test Report

**Target URL:** `http://127.0.0.1:4175`  
**Executed:** 2026-12-19T11:47:44.535Z  
**Virtual Users (Concurrency):** 100 concurrent virtual users  
**Duration:** 60.34s (target: 60s)  
**Think Time per VU:** 400ms

---

## Key Results

- **Total Requests Sent:** 14,302
- **Requests per Second (RPS):** **237.02 req/sec**
- **Successful Requests (HTTP 2xx/3xx):** 14,302 (100%)
- **Failed Requests:** 0
- **Total Data Transferred:** 2706.53 MB (44.85 MB/sec)

### Response Time Breakdown

| Metric | Latency (ms) |
| --- | ---: |
| **Min (Fastest)** | 1.59 ms |
| **Average** | **15.27 ms** |
| **Median (p50)** | 9.73 ms |
| **p90** | 35.23 ms |
| **p95** | 51.95 ms |
| **p99** | 90.16 ms |
| **Max (Slowest)** | 179.38 ms |

## Per-Endpoint Load Breakdown

| Endpoint | Requests | RPS | Avg (ms) | Min (ms) | p95 (ms) | Max (ms) | Success | Failed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `/` | 2392 | 39.64 | 10.09 | 1.59 | 22.31 | 119.42 | 2392 | 0 |
| `/favicon.svg` | 2384 | 39.51 | 11.72 | 1.66 | 22.05 | 128.77 | 2384 | 0 |
| `/?type=recovery` | 2373 | 39.33 | 10.71 | 1.64 | 19.48 | 119.77 | 2373 | 0 |
| `/?complaint=baseline` | 2385 | 39.53 | 10.45 | 1.61 | 20.38 | 120.53 | 2385 | 0 |
| `/assets/index-DhWHcO7v.js` | 2381 | 39.46 | 39.79 | 3.52 | 77.4 | 179.38 | 2381 | 0 |
| `/assets/index-DK9QfFCm.css` | 2387 | 39.56 | 8.87 | 1.68 | 20.42 | 128.68 | 2387 | 0 |

## 10-Second Interval Timeline

| Window | Requests | RPS | Avg (ms) | Min (ms) | p95 (ms) | Max (ms) | Failed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0s - 10s | 2400 | 240 | 21.21 | 1.77 | 73.93 | 179.38 | 0 |
| 10s - 20s | 2395 | 239.5 | 11.49 | 1.66 | 41.77 | 68.19 | 0 |
| 20s - 30s | 2388 | 238.8 | 14.49 | 1.69 | 49.82 | 73.45 | 0 |
| 30s - 40s | 2348 | 234.8 | 16.08 | 1.64 | 55.63 | 121.21 | 0 |
| 40s - 50s | 2400 | 240 | 13.77 | 1.59 | 47.9 | 94.11 | 0 |
| 50s - 60s | 2371 | 237.1 | 14.56 | 1.63 | 50.67 | 81.6 | 0 |
