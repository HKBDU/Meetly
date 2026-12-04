import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('Admin suggestions have no manual trigger button', async () => {
  const server = await createServer({
    configFile: false,
    define: {
      'import.meta.env.VITE_API_BASE_URL': JSON.stringify('http://backend.test/'),
      'import.meta.env.VITE_SIGNALR_HUB_URL': JSON.stringify('http://backend.test/hubs/events'),
    },
    resolve: {
      alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) },
    },
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, watch: null },
    appType: 'custom',
  });

  try {
    const { HeatmapPage } = await server.ssrLoadModule('/src/features/heatmap/pages/HeatmapPage.tsx');
    const { getSuggestionParams } = await server.ssrLoadModule(
      '/src/features/heatmap/suggestions.ts',
    );
    const { DEFAULT_MEETING_DURATION } = await server.ssrLoadModule(
      '/src/features/heatmap/constants.ts',
    );
    const { mockDatesEvent } = await server.ssrLoadModule('/tests/fixtures/heatmapEvent.ts');
    const html = renderToStaticMarkup(
      createElement(HeatmapPage, {
        event: mockDatesEvent,
        isAdmin: true,
      }),
    );

    // Admin thấy accordion Chốt giờ cho cả nhóm đóng gọn như nút bấm, bên trong vẫn đủ công cụ khi mở
    assert.doesNotMatch(html, /Find Suggested Times/);
    assert.equal(DEFAULT_MEETING_DURATION, 60);
    assert.match(html, /Finalize time for the group/);
    assert.match(html, /aria-expanded="false"/);
    assert.match(html, /grid-rows-\[0fr\]/);
    assert.doesNotMatch(html, /class="truncate">Finalize time for the group/);
    // 3 bước: chọn khung → đã chọn → chốt
    assert.match(html, /Pick time slots/);
    assert.match(html, /Tick a suggestion or drag on the grid\. Up to 10 slots\./);
    assert.match(html, /Selected \(0\)/);
    assert.match(html, />Drag on grid</);
    assert.match(html, /Quick pick top 3/);
    assert.match(html, /aria-label="Ranked times"/);
    assert.doesNotMatch(html, />Pick</);
    assert.match(html, /<button[^>]*aria-pressed="false"/);
    assert.match(html, /<button[^>]*disabled=""[^>]*>Confirm &amp; finalize<\/button>/);
    // Gợi ý trên lưới dùng màu thương hiệu, không còn viền đỏ
    assert.doesNotMatch(html, /border-suggestion/);

    assert.equal(getSuggestionParams(undefined, null), null);
    assert.deepEqual(getSuggestionParams(60, null), { minDuration: 60 });
    assert.deepEqual(getSuggestionParams(undefined, 'Huy'), { keyParticipant: 'Huy' });
    assert.deepEqual(getSuggestionParams(60, 'Huy'), {
      minDuration: 60,
      keyParticipant: 'Huy',
    });
  } finally {
    await server.close();
  }
});
