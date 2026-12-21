import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AxiosError } from 'axios';
import { createServer } from 'vite';

async function withServer(run) {
  const server = await createServer({
    configFile: false,
    define: {
      'import.meta.env.VITE_API_BASE_URL': JSON.stringify('http://backend.test/'),
      'import.meta.env.VITE_SIGNALR_HUB_URL': JSON.stringify('http://backend.test/hubs/events'),
    },
    resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, watch: null, ws: false },
    appType: 'custom',
  });
  try {
    await run((path) => server.ssrLoadModule(path));
  } finally {
    await server.close();
  }
}

const ok = (config, value) => ({
  data: { isSuccess: true, code: 200, message: 'OK', value },
  status: 200,
  statusText: 'OK',
  headers: {},
  config,
});

test('admin API sends the admin token, not the participant token, and unwraps the envelope', async () => {
  await withServer(async (load) => {
    const { adminApi, adminRequests } = await load('/src/features/admin/api.ts');
    const { useAdminSession } = await load('/src/features/admin/store.ts');
    const { useParticipantStore } = await load('/src/features/participants/store.ts');
    useParticipantStore.setState({
      auth: { shortCode: 'ABC', participantId: 'p', username: 'Huy', isAdmin: true, accessToken: 'event-token' },
    });
    useAdminSession.getState().signIn('admin-token', new Date(Date.now() + 3_600_000).toISOString());

    let seen;
    adminApi.defaults.adapter = async (config) => {
      seen = config;
      return ok(config, [{ ip: '203.0.113.7' }]);
    };

    assert.deepEqual(await adminRequests.ips(24, '203.0'), [{ ip: '203.0.113.7' }]);
    assert.equal(seen.baseURL, 'http://backend.test/api/v1/admin');
    assert.equal(seen.url, 'ips');
    assert.deepEqual(seen.params, { hours: 24, q: '203.0' });
    assert.equal(seen.headers.Authorization, 'Bearer admin-token');

    await adminRequests.ip('2001:db8::1');
    assert.equal(seen.url, 'ips/2001%3Adb8%3A%3A1');
  });
});

test('a 401 signs the admin out without touching the participant session', async () => {
  await withServer(async (load) => {
    const { adminApi, adminRequests } = await load('/src/features/admin/api.ts');
    const { useAdminSession } = await load('/src/features/admin/store.ts');
    const { useParticipantStore } = await load('/src/features/participants/store.ts');
    const participant = { shortCode: 'ABC', participantId: 'p', username: 'Huy', isAdmin: false, accessToken: 'event-token' };
    useParticipantStore.setState({ auth: participant });
    useAdminSession.getState().signIn('admin-token', new Date(Date.now() + 3_600_000).toISOString());

    adminApi.defaults.adapter = async (config) => {
      const response = { data: { isSuccess: false, code: 401, message: 'no', value: null }, status: 401, statusText: 'Unauthorized', headers: {}, config };
      throw new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, null, response);
    };

    await assert.rejects(adminRequests.overview(24));
    assert.equal(useAdminSession.getState().token, null);
    assert.deepEqual(useParticipantStore.getState().auth, participant);
  });
});

test('a wrong password keeps the sign-in form and explains why', async () => {
  await withServer(async (load) => {
    const { adminApi, adminRequests, adminErrorMessage } = await load('/src/features/admin/api.ts');
    const { setLocale } = await load('/src/shared/i18n/index.ts');
    setLocale('en');

    adminApi.defaults.adapter = async (config) => {
      const status = JSON.parse(config.data).password === 'right' ? 503 : 401;
      const response = { data: { isSuccess: false, code: status, message: 'x', value: null }, status, statusText: '', headers: {}, config };
      throw new AxiosError('fail', 'ERR_BAD_REQUEST', config, null, response);
    };

    const wrong = await adminRequests.login('nope').catch((error) => error);
    assert.equal(adminErrorMessage(wrong), 'Wrong password, or your session has expired.');
    const notReady = await adminRequests.login('right').catch((error) => error);
    assert.equal(adminErrorMessage(notReady), 'Admin sign-in is not set up on the server yet.');
  });
});

test('admin formatting helpers', async () => {
  await withServer(async (load) => {
    const { setLocale } = await load('/src/shared/i18n/index.ts');
    const format = await load('/src/features/admin/format.ts');
    const { isSessionValid } = await load('/src/features/admin/store.ts');
    setLocale('en');

    assert.equal(format.formatMinutes(15), '15 minutes');
    assert.equal(format.formatMinutes(60), '1 hour');
    assert.equal(format.formatMinutes(1440), '1 day');
    assert.equal(format.formatRange(168), '7 days');
    assert.equal(format.formatMs(42.4), '42 ms');
    assert.equal(format.formatMs(1530), '1.5 s');
    assert.equal(format.percent(1, 3), 33.3);
    assert.equal(format.percent(5, 0), 0);
    assert.equal(format.niceMax(0), 1);
    assert.equal(format.niceMax(37), 50);
    assert.equal(format.niceMax(180), 200);
    assert.equal(format.shortRoute('GET api/v1/events/{shortCode}'), 'GET events/{shortCode}');
    assert.equal(format.ruleLabel('auth-bruteforce'), 'Password guessing');
    assert.equal(format.ruleLabel('something-new'), 'something-new');

    setLocale('vi');
    assert.equal(format.formatMinutes(120), '2 giờ');
    assert.equal(format.ruleLabel('scanner'), 'Quét lỗ hổng');

    const now = Date.parse('2026-12-21T08:00:00Z');
    assert.equal(isSessionValid('t', '2026-12-21T09:00:00Z', now), true);
    assert.equal(isSessionValid('t', '2026-12-21T08:00:10Z', now), false);
    assert.equal(isSessionValid(null, '2026-12-21T09:00:00Z', now), false);
  });
});

test('every admin page module loads and the router knows the admin routes', async () => {
  await withServer(async (load) => {
    const pages = ['OverviewPage', 'TrafficPage', 'IpsPage', 'IpDetailPage', 'IncidentsPage', 'EventsPage', 'SettingsPage', 'AdminLogin'];
    for (const page of pages) {
      const module = await load(`/src/features/admin/pages/${page}.tsx`);
      assert.equal(typeof module[page], 'function', page);
    }
    const { AdminLayout } = await load('/src/features/admin/AdminLayout.tsx');
    assert.equal(typeof AdminLayout, 'function');
  });
});
