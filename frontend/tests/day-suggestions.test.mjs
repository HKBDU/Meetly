import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

async function withServer(run) {
  const server = await createServer({
    configFile: false,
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

const people = [{ username: 'An' }, { username: 'Binh' }, { username: 'Chi' }];
const cell = (date, participants) => ({ date, participants, count: participants.length });

test('rankDayRanges', async (t) => {
  await withServer(async (load) => {
    const { rankDayRanges, longestRun } = await load('/src/features/dayMode/daySuggestions.ts');
    const dates = (ranges) => ranges.map((range) => `${range.startDate}..${range.endDate}`);

    await t.test('ranks single days by who is free', () => {
      const cells = [cell('2026-12-20', ['An']), cell('2026-12-21', ['An', 'Binh', 'Chi']), cell('2026-12-22', ['An', 'Binh'])];
      const ranked = rankDayRanges(cells, people, { length: 1 });
      assert.deepEqual(dates(ranked), ['2026-12-21..2026-12-21', '2026-12-22..2026-12-22', '2026-12-20..2026-12-20']);
      assert.deepEqual(ranked[1].missing, ['Chi']);
    });

    await t.test('counts only people free on every day of the range', () => {
      const cells = [cell('2026-12-20', ['An', 'Binh']), cell('2026-12-21', ['An', 'Chi']), cell('2026-12-22', ['An', 'Chi'])];
      const [best] = rankDayRanges(cells, people, { length: 2 });
      assert.equal(`${best.startDate}..${best.endDate}`, '2026-12-21..2026-12-22');
      assert.deepEqual(best.available, ['An', 'Chi']);
      assert.deepEqual(best.days, ['2026-12-21', '2026-12-22']);
    });

    await t.test('skips ranges broken by a day outside the event', () => {
      const cells = [cell('2026-12-20', ['An']), cell('2026-12-22', ['An'])];
      assert.deepEqual(rankDayRanges(cells, people, { length: 2 }), []);
    });

    await t.test('keeps ranges across a month boundary', () => {
      const cells = [cell('2026-12-31', ['An']), cell('2027-01-01', ['An'])];
      assert.deepEqual(dates(rankDayRanges(cells, people, { length: 2 })), ['2026-12-31..2027-01-01']);
    });

    await t.test('does not return overlapping ranges', () => {
      const cells = ['20', '21', '22', '23'].map((day) => cell(`2026-12-${day}`, ['An', 'Binh']));
      assert.deepEqual(dates(rankDayRanges(cells, people, { length: 2 })), ['2026-12-20..2026-12-21', '2026-12-22..2026-12-23']);
    });

    await t.test('requires must-include people, ignoring case', () => {
      const cells = [cell('2026-12-20', ['An', 'Binh']), cell('2026-12-21', ['Chi'])];
      assert.deepEqual(dates(rankDayRanges(cells, people, { length: 1, mustInclude: ['chi'] })), ['2026-12-21..2026-12-21']);
    });

    await t.test('stops when nobody is free', () => {
      assert.deepEqual(rankDayRanges([cell('2026-12-20', [])], people, { length: 1 }), []);
    });

    await t.test('groupConsecutiveDays splits at calendar gaps', async () => {
      const { groupConsecutiveDays, daysInRange } = await load('/src/features/dayMode/dates.ts');
      assert.deepEqual(groupConsecutiveDays(['2026-12-24', '2026-12-21', '2026-12-22', '2026-12-25', '2026-12-22']), [
        { startDate: '2026-12-21', endDate: '2026-12-22' },
        { startDate: '2026-12-24', endDate: '2026-12-25' },
      ]);
      assert.deepEqual(groupConsecutiveDays(['2026-12-31', '2027-01-01']), [{ startDate: '2026-12-31', endDate: '2027-01-01' }]);
      assert.deepEqual(groupConsecutiveDays([]), []);
      assert.deepEqual(daysInRange({ startDate: '2026-12-30', endDate: '2027-01-01' }), ['2026-12-30', '2026-12-31', '2027-01-01']);
    });

    await t.test('builds an all-day Google Calendar link with an exclusive end date', async () => {
      const { buildGoogleCalendarUrl } = await load('/src/shared/lib/calendar.ts');
      const event = { title: 'Đi Đà Lạt', url: 'https://meetly.test/e/ABC123', timezone: 'Asia/Ho_Chi_Minh', meetingUrl: null };
      const slot = (startDate, endDate) => ({ id: 's', order: 1, role: 'main', startDate, endDate, dayOfWeek: null, startTime: null, endTime: null });
      const url = new URL(buildGoogleCalendarUrl(event, slot('2026-12-30', '2026-12-31')));
      assert.equal(url.searchParams.get('dates'), '20261230/20270101');
      assert.equal(url.searchParams.get('text'), 'Đi Đà Lạt');
      assert.equal(url.searchParams.get('recur'), null);
      assert.equal(url.searchParams.get('location'), null);
      const withRoom = new URL(buildGoogleCalendarUrl({ ...event, meetingUrl: 'https://meet.jit.si/x' }, slot('2026-12-21', '2026-12-21')));
      assert.equal(withRoom.searchParams.get('dates'), '20261221/20261222');
      assert.equal(withRoom.searchParams.get('location'), 'https://meet.jit.si/x');
    });

    await t.test('longestRun measures unbroken calendar runs', () => {
      assert.equal(longestRun([]), 0);
      assert.equal(longestRun(['2026-12-22', '2026-12-20', '2026-12-21', '2026-12-25']), 3);
    });
  });
});
