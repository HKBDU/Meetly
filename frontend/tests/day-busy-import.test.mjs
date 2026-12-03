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

const VN = 'Asia/Ho_Chi_Minh';
const DAYS = ['2026-12-21', '2026-12-22', '2026-12-23'];
/** Giờ địa phương Việt Nam (+07:00) cho dễ đọc */
const vn = (date, time) => `${date}T${time}:00+07:00`;
const busy = (start, end) => ({ start, end });

test('busyToFreeDays', async (t) => {
  await withServer(async (load) => {
    const { busyToFreeDays } = await load('/src/features/dayMode/busyDays.ts');
    const free = (intervals, timeZone = VN, days = DAYS) => busyToFreeDays({ busy: intervals, days, timeZone });

    await t.test('a full working day is busy', () => {
      assert.deepEqual(free([busy(vn('2026-12-21', '09:00'), vn('2026-12-21', '17:00'))]), ['2026-12-22', '2026-12-23']);
    });

    await t.test('a couple of short meetings keep the day free', () => {
      assert.deepEqual(
        free([busy(vn('2026-12-21', '10:00'), vn('2026-12-21', '11:00')), busy(vn('2026-12-21', '15:00'), vn('2026-12-21', '16:00'))]),
        DAYS,
      );
    });

    await t.test('an all-day busy event blocks only its own day', () => {
      assert.deepEqual(free([busy(vn('2026-12-22', '00:00'), vn('2026-12-23', '00:00'))]), ['2026-12-21', '2026-12-23']);
    });

    await t.test('a multi-day busy block blocks every day it covers', () => {
      assert.deepEqual(free([busy(vn('2026-12-21', '00:00'), vn('2026-12-23', '00:00'))]), ['2026-12-23']);
    });

    await t.test('night hours outside 08:00–22:00 do not count', () => {
      assert.deepEqual(free([busy(vn('2026-12-21', '20:00'), vn('2026-12-22', '06:00'))]), DAYS);
    });

    await t.test('overlapping busy times are counted once', () => {
      // 09–13 và 10–14 gộp lại là 5 tiếng: vẫn rảnh
      assert.deepEqual(free([busy(vn('2026-12-21', '09:00'), vn('2026-12-21', '13:00')), busy(vn('2026-12-21', '10:00'), vn('2026-12-21', '14:00'))]), DAYS);
      // 08–15 và 14–16 gộp lại là 8 tiếng: bận
      assert.deepEqual(
        free([busy(vn('2026-12-21', '08:00'), vn('2026-12-21', '15:00')), busy(vn('2026-12-21', '14:00'), vn('2026-12-21', '16:00'))]),
        ['2026-12-22', '2026-12-23'],
      );
    });

    await t.test('exactly seven hours is busy', () => {
      assert.deepEqual(free([busy(vn('2026-12-21', '08:00'), vn('2026-12-21', '15:00'))]), ['2026-12-22', '2026-12-23']);
      assert.deepEqual(free([busy(vn('2026-12-21', '08:00'), vn('2026-12-21', '14:45'))]), DAYS);
    });

    await t.test('uses the event time zone, not UTC', () => {
      // 14:00–23:00 UTC là 09:00–18:00 ở New York: bận ngày 21 theo giờ New York
      assert.deepEqual(free([busy('2026-12-21T14:00:00Z', '2026-12-21T23:00:00Z')], 'America/New_York'), ['2026-12-22', '2026-12-23']);
    });

    await t.test('ignores busy times outside the event days', () => {
      assert.deepEqual(free([busy(vn('2026-12-25', '00:00'), vn('2026-12-26', '00:00'))]), DAYS);
    });
  });
});
