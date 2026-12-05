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
    await run(server);
  } finally {
    await server.close();
  }
}

test('Tết Đinh Mùi 2027 days are labelled on the grid', () =>
  withServer(async (server) => {
    const { holidayOf } = await server.ssrLoadModule('/src/shared/grid/holidays.ts');
    const kinds = ['2027-01-29', '2027-01-30', '2027-02-05', '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09'].map(
      (date) => holidayOf(date)?.kind ?? null,
    );
    assert.deepEqual(kinds, [null, 'kitchenGods', 'lunarNewYearsEve', 'tet1', 'tet2', 'tet3', null]);
    // Lịch Việt Nam: Tết 2028 rơi vào 26/01, giao thừa 25/01 (không có 30 Tết)
    assert.equal(holidayOf('2028-01-26')?.kind, 'tet1');
    assert.equal(holidayOf('2028-01-25')?.kind, 'lunarNewYearsEve');
    // Ngày lễ dương lịch vẫn giữ nguyên
    assert.equal(holidayOf('2027-01-01')?.kind, 'newYear');
  }));

test('Tết countdown switches from days left to the eve and then new year wishes', () =>
  withServer(async (server) => {
    const { tetCountdownMessage } = await server.ssrLoadModule('/src/shared/lib/tet.ts');
    assert.deepEqual(tetCountdownMessage('2027-01-18'), { key: 'tet.countdown', count: 19 });
    assert.deepEqual(tetCountdownMessage('2027-02-04'), { key: 'tet.countdown', count: 2 });
    assert.deepEqual(tetCountdownMessage('2027-02-05'), { key: 'tet.eve' });
    assert.deepEqual(tetCountdownMessage('2027-02-06'), { key: 'tet.happy' });
    assert.deepEqual(tetCountdownMessage('2027-02-08'), { key: 'tet.happy' });
    // Qua mùng 3 thì đếm tới Tết năm sau
    assert.equal(tetCountdownMessage('2027-02-09').key, 'tet.countdown');
  }));

test('season windows: Christmas until 25/12, Tết from 18/01 to the 15th of the first lunar month', () =>
  withServer(async (server) => {
    const { seasonAt } = await server.ssrLoadModule('/src/shared/lib/season.ts');
    const at = (y, m, d) => seasonAt(new Date(y, m - 1, d, 12));
    assert.equal(at(2026, 12, 25), 'christmas');
    assert.equal(at(2026, 12, 26), null);
    assert.equal(at(2027, 1, 17), null);
    assert.equal(at(2027, 1, 18), 'tet');
    assert.equal(at(2027, 2, 20), 'tet');
    assert.equal(at(2027, 2, 21), null);
  }));
