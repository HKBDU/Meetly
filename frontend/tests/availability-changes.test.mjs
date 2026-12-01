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

const DAY = '2026-12-15';
/** Lưới 09:00–10:10 của một ngày: ô cuối 10:00–10:10 ngắn hơn 15 phút */
function grid(namesByTime = {}) {
  return ['09:00', '09:15', '09:30', '09:45', '10:00'].map((startTime) => {
    const participants = namesByTime[startTime] ?? [];
    return { specificDate: DAY, dayOfWeek: null, startTime, participants, count: participants.length };
  });
}
const slot = (startTime, endTime, specificDate = DAY) => ({ specificDate, dayOfWeek: null, startTime, endTime });
const names = (cells) => Object.fromEntries(cells.map((cell) => [cell.startTime, cell.participants]));

test('a change replaces only that person and keeps names sorted', async () => {
  await withServer(async (load) => {
    const { applyAvailabilityChanges } = await load('/src/shared/lib/availabilityChanges.ts');
    const before = grid({ '09:00': ['An', 'Minh'], '09:15': ['Minh'] });

    const after = applyAvailabilityChanges(before, [{ username: 'An', revision: 5, timeSlots: [slot('09:15', '09:45')] }], '10:10');

    assert.deepEqual(names(after), { '09:00': ['Minh'], '09:15': ['An', 'Minh'], '09:30': ['An'], '09:45': [], '10:00': [] });
    assert.deepEqual(after.map((cell) => cell.count), [1, 2, 1, 0, 0]);
    // Ô không đổi giữ nguyên object
    assert.equal(after[3], before[3]);
  });
});

test('a slot must cover the whole cell, and the short last cell ends at the day end', async () => {
  await withServer(async (load) => {
    const { applyAvailabilityChanges } = await load('/src/shared/lib/availabilityChanges.ts');

    const after = applyAvailabilityChanges(
      grid(),
      [
        { username: 'Half', revision: 2, timeSlots: [slot('09:05', '09:30')] },
        { username: 'Late', revision: 3, timeSlots: [slot('10:00', '10:10')] },
        { username: 'OtherDay', revision: 4, timeSlots: [slot('09:00', '10:10', '2026-12-16')] },
      ],
      '10:10',
    );

    assert.deepEqual(names(after), { '09:00': [], '09:15': ['Half'], '09:30': [], '09:45': [], '10:00': ['Late'] });
  });
});

test('an empty schedule removes the person everywhere (a new participant adds nothing)', async () => {
  await withServer(async (load) => {
    const { applyAvailabilityChanges } = await load('/src/shared/lib/availabilityChanges.ts');
    const before = grid({ '09:00': ['An'], '09:15': ['An', 'Binh'] });

    const after = applyAvailabilityChanges(before, [{ username: 'An', revision: 7, timeSlots: [] }], '10:10');

    assert.deepEqual(names(after), { '09:00': [], '09:15': ['Binh'], '09:30': [], '09:45': [], '10:00': [] });
  });
});

test('names are sorted like the server: by letter, not by character code', async () => {
  await withServer(async (load) => {
    const { applyAvailabilityChanges } = await load('/src/shared/lib/availabilityChanges.ts');
    const before = grid({ '09:00': ['Người 1', 'Ánh'] });

    const after = applyAvailabilityChanges(before, [{ username: 'host', revision: 2, timeSlots: [slot('09:00', '09:15')] }], '10:10');

    assert.deepEqual(after[0].participants, ['Ánh', 'host', 'Người 1']);
  });
});

test('weekday events match cells by day of week', async () => {
  await withServer(async (load) => {
    const { applyAvailabilityChanges } = await load('/src/shared/lib/availabilityChanges.ts');
    const monday = [{ specificDate: null, dayOfWeek: 1, startTime: '09:00', participants: [], count: 0 }];
    const tuesday = [{ specificDate: null, dayOfWeek: 2, startTime: '09:00', participants: [], count: 0 }];
    const change = { username: 'An', revision: 2, timeSlots: [{ specificDate: null, dayOfWeek: 1, startTime: '09:00', endTime: '09:15' }] };

    assert.deepEqual(applyAvailabilityChanges([...monday, ...tuesday], [change], '10:00').map((cell) => cell.count), [1, 0]);
  });
});

test('only changes newer than what the grid already has are applied, per person', async () => {
  await withServer(async (load) => {
    const { freshChanges } = await load('/src/shared/lib/availabilityChanges.ts');
    const change = (username, revision) => ({ username, revision, timeSlots: [] });

    // Vừa tải event ở revision 10: mọi thay đổi tới revision 10 đã có trong lưới
    const fetched = { revision: 10 };
    assert.deepEqual(freshChanges(fetched, [change('An', 9), change('Binh', 11)]).map((c) => c.username), ['Binh']);

    // Đã áp An@14 (revision chung lên 14), rồi bản tin trễ của Binh@12 tới: vẫn phải áp
    const live = { revision: 14, snapshotRevision: 10, liveRevisions: { An: 14 } };
    assert.deepEqual(freshChanges(live, [change('An', 13), change('Binh', 12)]).map((c) => c.username), ['Binh']);
  });
});
