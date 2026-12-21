import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: 100,
  duration: '1m',
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500', 'avg<250'],
  },
};

const BASE_URL = __ENV.TARGET_URL || 'http://127.0.0.1:4175';

export default function () {
  const routes = ['/', '/favicon.svg', '/?type=recovery', '/?complaint=load-check'];
  const path = routes[__VU % routes.length];
  const res = http.get(`${BASE_URL}${path}`);

  check(res, {
    'status is 200': (r) => r.status === 200,
    'response time < 1500ms': (r) => r.timings.duration < 1500,
  });

  sleep(0.4);
}
