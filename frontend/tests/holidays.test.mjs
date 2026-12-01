import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

test('year-end holidays are recognised from the column date', async () => {
  const server = await createServer({
    configFile: false,
    resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, watch: null, ws: false },
    appType: 'custom',
  });
  try {
    const { holidayOf } = await server.ssrLoadModule('/src/shared/grid/holidays.ts');
    const kinds = ['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-31', '2027-01-01', null].map(
      (date) => holidayOf(date)?.kind ?? null,
    );

    assert.deepEqual(kinds, [null, 'christmasEve', 'christmas', null, 'newYearsEve', 'newYear', null]);
  } finally {
    await server.close();
  }
});
