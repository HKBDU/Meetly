import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

test('maintenance banner phase follows the announced window in Vietnam time', async () => {
  const server = await createServer({
    configFile: false,
    resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, watch: null, ws: false },
    appType: 'custom',
  });
  try {
    const { maintenancePhase, msUntilNextPhase, MAINTENANCE_START, MAINTENANCE_END } = await server.ssrLoadModule(
      '/src/shared/lib/maintenance.ts',
    );

    assert.equal(MAINTENANCE_START.toISOString(), '2026-12-03T17:00:00.000Z');
    assert.equal(MAINTENANCE_END.toISOString(), '2026-12-04T00:00:00.000Z');

    const phases = [
      '2026-12-03T23:59:00+07:00',
      '2026-12-04T00:00:00+07:00',
      '2026-12-04T06:59:59+07:00',
      '2026-12-04T07:00:00+07:00',
    ].map((iso) => maintenancePhase(new Date(iso)));
    assert.deepEqual(phases, ['upcoming', 'ongoing', 'ongoing', 'over']);

    assert.equal(msUntilNextPhase(new Date('2026-12-03T23:00:00+07:00')), 60 * 60 * 1000);
    assert.equal(msUntilNextPhase(new Date('2026-12-04T06:00:00+07:00')), 60 * 60 * 1000);
    assert.equal(msUntilNextPhase(new Date('2026-12-04T07:00:00+07:00')), null);
  } finally {
    await server.close();
  }
});
