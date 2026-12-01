import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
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

/** Kết nối giả: `failStarts` lần start đầu tiên bị lỗi; ghi lại mọi lời gọi */
function fakeConnection(failStarts = 0) {
  const fake = {
    state: 'Disconnected',
    starts: 0,
    invoked: [],
    reconnected: [],
    closed: [],
    async start() {
      fake.starts += 1;
      if (fake.starts <= failStarts) throw new Error('server asleep');
      fake.state = 'Connected';
    },
    async invoke(method, ...args) {
      fake.invoked.push([method, ...args]);
    },
    reconnecting: [],
    onreconnecting(callback) {
      fake.reconnecting.push(callback);
    },
    onreconnected(callback) {
      fake.reconnected.push(callback);
    },
    onclose(callback) {
      fake.closed.push(callback);
    },
  };
  return fake;
}

/** Hẹn giờ giả: không chờ thật, chạy tay bằng `runNext` */
function fakeTimers() {
  const pending = new Map();
  let id = 0;
  return {
    delays: [],
    set(callback, delay) {
      id += 1;
      pending.set(id, callback);
      this.delays.push(delay);
      return id;
    },
    clear(handle) {
      pending.delete(handle);
    },
    get count() {
      return pending.size;
    },
    runNext() {
      const [handle, callback] = pending.entries().next().value;
      pending.delete(handle);
      callback();
    },
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

test('retry delay grows and then stays at 30 seconds', async () => {
  await withServer(async (load) => {
    const { retryDelayMs } = await load('/src/lib/signalr.ts');
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 50].map(retryDelayMs), [0, 2000, 5000, 10000, 20000, 30000, 30000, 30000]);
  });
});

test('a failed first start is retried, then the event group is joined', async () => {
  await withServer(async (load) => {
    const { keepConnected } = await load('/src/lib/signalr.ts');
    const connection = fakeConnection(2);
    const timers = fakeTimers();
    let resyncs = 0;
    keepConnected(connection, 'ABC123', () => (resyncs += 1), timers);

    await flush();
    timers.runNext();
    await flush();
    timers.runNext();
    await flush();

    assert.equal(connection.starts, 3);
    assert.deepEqual(timers.delays, [0, 2000]);
    assert.deepEqual(connection.invoked, [['JoinEvent', 'ABC123']]);
    assert.equal(resyncs, 0, 'the first successful connect has nothing to catch up on');
  });
});

test('after an automatic reconnect the group is rejoined and data is resynced', async () => {
  await withServer(async (load) => {
    const { keepConnected } = await load('/src/lib/signalr.ts');
    const connection = fakeConnection();
    let resyncs = 0;
    keepConnected(connection, 'ABC123', () => (resyncs += 1), fakeTimers());
    await flush();

    await connection.reconnected[0]();

    assert.deepEqual(connection.invoked, [['JoinEvent', 'ABC123'], ['JoinEvent', 'ABC123']]);
    assert.equal(resyncs, 1);
  });
});

test('a closed connection is reopened and resynced, but not after dispose', async () => {
  await withServer(async (load) => {
    const { keepConnected } = await load('/src/lib/signalr.ts');
    const connection = fakeConnection();
    const timers = fakeTimers();
    let resyncs = 0;
    const keeper = keepConnected(connection, 'ABC123', () => (resyncs += 1), timers);
    await flush();

    connection.state = 'Disconnected';
    connection.closed[0](new Error('gone'));
    assert.equal(timers.count, 1);
    timers.runNext();
    await flush();
    assert.equal(connection.starts, 2);
    assert.equal(resyncs, 1);

    keeper.dispose();
    connection.state = 'Disconnected';
    connection.closed[0]();
    assert.equal(timers.count, 0);
  });
});

test('wake skips the remaining wait and connects at once', async () => {
  await withServer(async (load) => {
    const { keepConnected } = await load('/src/lib/signalr.ts');
    const connection = fakeConnection(1);
    const timers = fakeTimers();
    const keeper = keepConnected(connection, 'ABC123', () => {}, timers);
    await flush();
    assert.equal(timers.count, 1);

    keeper.wake();
    await flush();

    assert.equal(timers.count, 0);
    assert.equal(connection.starts, 2);
    assert.equal(connection.state, 'Connected');
  });
});

test('token expiry is read from the JWT exp claim', async () => {
  await withServer(async (load) => {
    const { tokenExpiresAtMs, isTokenExpired } = await load('/src/lib/signalr.ts');
    const jwt = (claims) => `header.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.signature`;
    const exp = 1_800_000_000;

    assert.equal(tokenExpiresAtMs(jwt({ exp })), exp * 1000);
    assert.equal(isTokenExpired(jwt({ exp }), exp * 1000 - 1), false);
    assert.equal(isTokenExpired(jwt({ exp }), exp * 1000), true);
    // Không đọc được hạn thì để server quyết định, không tự đá phiên
    assert.equal(tokenExpiresAtMs('not-a-jwt'), null);
    assert.equal(isTokenExpired('not-a-jwt'), false);
    assert.equal(isTokenExpired(jwt({ sub: 'x' })), false);
  });
});

test('live status follows connect, drop and reconnect', async () => {
  await withServer(async (load) => {
    const { keepConnected } = await load('/src/lib/signalr.ts');
    const connection = fakeConnection(1);
    const timers = fakeTimers();
    const statuses = [];
    keepConnected(connection, 'ABC123', () => {}, timers, (live) => statuses.push(live));
    await flush();
    assert.deepEqual(statuses, [], 'a failed first start reports nothing new: the page starts as not live');

    timers.runNext();
    await flush();
    connection.reconnecting[0]();
    await connection.reconnected[0]();
    connection.state = 'Disconnected';
    connection.closed[0]();

    assert.deepEqual(statuses, [true, false, true, false]);
  });
});
