import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

async function createTestServer() {
  return createServer({
    configFile: false,
    resolve: {
      alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) },
    },
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, watch: null },
    appType: 'custom',
  });
}

test('time rows stop before the configured end time', async () => {
  const server = await createTestServer();
  try {
    const { buildRows } = await server.ssrLoadModule('/src/shared/grid/model.ts');
    assert.deepEqual(buildRows('08:00', '09:00'), [
      { startTime: '08:00', endTime: '08:15' },
      { startTime: '08:15', endTime: '08:30' },
      { startTime: '08:30', endTime: '08:45' },
      { startTime: '08:45', endTime: '09:00' },
    ]);
  } finally {
    await server.close();
  }
});

test('column pages use stable desktop and mobile page sizes', async () => {
  const server = await createTestServer();
  try {
    const { getColumnPage, getPageCount } = await server.ssrLoadModule('/src/shared/grid/model.ts');
    const { DESKTOP_COLUMNS_PER_PAGE, MOBILE_COLUMNS_PER_PAGE } = await server.ssrLoadModule(
      '/src/features/heatmap/constants.ts',
    );
    const columns = Array.from({ length: 12 }, (_, index) => ({ key: String(index + 1) }));

    assert.equal(DESKTOP_COLUMNS_PER_PAGE, 7);
    assert.equal(MOBILE_COLUMNS_PER_PAGE, 3);
    assert.deepEqual(getColumnPage(columns, 0, 7).map((column) => column.key), ['1', '2', '3', '4', '5', '6', '7']);
    assert.deepEqual(getColumnPage(columns, 1, 7).map((column) => column.key), ['8', '9', '10', '11', '12']);
    assert.deepEqual(getColumnPage(columns, 0, 3).map((column) => column.key), ['1', '2', '3']);
    assert.deepEqual(getColumnPage(columns, 3, 3).map((column) => column.key), ['10', '11', '12']);
    assert.equal(getPageCount(12, 7), 2);
    assert.equal(getPageCount(12, 3), 4);
    assert.equal(getPageCount(0, 7), 1);

    for (const count of [1, 5, 6, 10, 11, 12]) {
      const desktopColumns = columns.slice(0, count);
      const pages = getPageCount(count, DESKTOP_COLUMNS_PER_PAGE);
      for (let page = 0; page < pages; page += 1) {
        assert.ok(getColumnPage(desktopColumns, page, DESKTOP_COLUMNS_PER_PAGE).length <= 7);
      }
    }
    for (const count of [1, 3, 4, 6, 7, 10]) {
      const mobileColumns = columns.slice(0, count);
      const pages = getPageCount(count, MOBILE_COLUMNS_PER_PAGE);
      for (let page = 0; page < pages; page += 1) {
        assert.ok(getColumnPage(mobileColumns, page, MOBILE_COLUMNS_PER_PAGE).length <= 3);
      }
    }
  } finally {
    await server.close();
  }
});

test('shared app background uses the brand glow on the base background', async () => {
  const css = await readFile(fileURLToPath(new URL('../src/styles/global.css', import.meta.url)), 'utf8');
  const rule = /\.app-event-background \{([^}]*)\}/.exec(css)?.[1] ?? '';
  assert.match(rule, /radial-gradient\([^;]*var\(--brand\)/);
  assert.match(rule, /var\(--background\)/);
});

test('historical event dates remain paginated and selectable in the Heatmap', async () => {
  const server = await createTestServer();
  try {
    const { HeatmapCell } = await server.ssrLoadModule(
      '/src/features/heatmap/components/HeatmapCell.tsx',
    );
    const { mockDatesEvent } = await server.ssrLoadModule('/tests/fixtures/heatmapEvent.ts');
    const { buildRows, getColumnPage, getColumns } = await server.ssrLoadModule(
      '/src/shared/grid/model.ts',
    );
    const availableDates = [
      '2026-09-15',
      '2026-09-16',
      '2026-09-17',
      '2026-09-18',
      '2026-09-19',
      '2026-09-20',
    ];
    const historicalCell = {
      specificDate: availableDates[0],
      dayOfWeek: null,
      startTime: '08:00',
      participants: ['Dương'],
      count: 1,
    };
    const event = {
      ...mockDatesEvent,
      availableDates,
      heatmapGrid: [historicalCell],
    };
    const columns = getColumns(event);

    assert.deepEqual(
      getColumnPage(columns, 0, 5).map(({ specificDate }) => specificDate),
      availableDates.slice(0, 5),
    );
    assert.deepEqual(
      getColumnPage(columns, 1, 5).map(({ specificDate }) => specificDate),
      availableDates.slice(5),
    );
    assert.deepEqual(
      getColumnPage(columns, 0, 3).map(({ specificDate }) => specificDate),
      availableDates.slice(0, 3),
    );
    assert.deepEqual(
      getColumnPage(columns, 1, 3).map(({ specificDate }) => specificDate),
      availableDates.slice(3),
    );

    const point = {
      column: columns[0],
      row: buildRows(event.dailyStartTime, event.dailyEndTime)[0],
    };
    const started = [];
    const extended = [];
    // HeatmapCell là memo(): gọi hàm render bên trong để lấy cây phần tử
    const cellElement = HeatmapCell.type({
      point,
      names: historicalCell.participants,
      total: event.participants.length,
      selecting: true,
      selection: null,
      suggestion: null,
      finalized: null,
      handlers: {
        inspect: () => undefined,
        inspectEnd: () => undefined,
        start: (value) => started.push(value),
        extend: (value) => extended.push(value),
        keyboardSelect: () => undefined,
      },
    });
    const button = cellElement.props.children[0];

    assert.equal(button.props.disabled, undefined);
    assert.match(button.props['aria-label'], /1 of 8 participants available/);
    button.props.onPointerDown({
      button: 0,
      pointerId: 1,
      preventDefault: () => undefined,
      currentTarget: {
        hasPointerCapture: () => false,
        releasePointerCapture: () => undefined,
      },
    });
    button.props.onPointerEnter({ pointerType: 'mouse' });
    assert.deepEqual(started, [point]);
    assert.deepEqual(extended, [point]);
  } finally {
    await server.close();
  }
});

test('must-include chips in Best times preserve the API order', async () => {
  const server = await createTestServer();
  try {
    const { BestTimesPanel } = await server.ssrLoadModule(
      '/src/features/heatmap/components/BestTimesPanel.tsx',
    );
    const participants = ['Huy', 'Uyên', 'Bảo', 'Dương'].map((username) => ({ username }));
    const noop = () => undefined;
    const html = renderToStaticMarkup(
      createElement(BestTimesPanel, {
        times: [],
        participants,
        duration: 60,
        mustInclude: ['Bảo'],
        highlightedKey: null,
        disabled: false,
        onDurationChange: noop,
        onMustIncludeChange: noop,
        onHighlight: noop,
        onPick: noop,
        onChooseManually: noop,
      }),
    );

    assert.ok(html.indexOf('Huy') < html.indexOf('Uyên'));
    assert.ok(html.indexOf('Uyên') < html.indexOf('Bảo'));
    assert.ok(html.indexOf('Bảo') < html.indexOf('Dương'));
    assert.match(html, /aria-pressed="true"/);
  } finally {
    await server.close();
  }
});

test('inspected cell details can be shown by hover or tap and dismissed after leaving', async () => {
  const server = await createTestServer();
  try {
    const { HeatmapCell } = await server.ssrLoadModule(
      '/src/features/heatmap/components/HeatmapCell.tsx',
    );
    const { mockDatesEvent } = await server.ssrLoadModule('/tests/fixtures/heatmapEvent.ts');
    const { buildRows, getColumns } = await server.ssrLoadModule(
      '/src/shared/grid/model.ts',
    );
    const point = {
      column: getColumns(mockDatesEvent)[0],
      row: buildRows(mockDatesEvent.dailyStartTime, mockDatesEvent.dailyEndTime)[0],
    };
    const inspected = [];
    let leaveCount = 0;
    const cellElement = HeatmapCell.type({
      point,
      names: mockDatesEvent.heatmapGrid[0].participants,
      total: mockDatesEvent.participants.length,
      selecting: false,
      selection: null,
      suggestion: null,
      finalized: null,
      handlers: {
        inspect: (cellPoint, names, count, mode) => inspected.push({ cellPoint, names, count, mode }),
        inspectEnd: () => { leaveCount += 1; },
        start: () => undefined,
        extend: () => undefined,
        keyboardSelect: () => undefined,
      },
    });
    const button = cellElement.props.children[0];

    button.props.onFocus();
    button.props.onClick({ detail: 1 });
    button.props.onPointerLeave();

    button.props.onPointerEnter({ pointerType: 'mouse' });
    button.props.onPointerEnter({ pointerType: 'touch' });

    // Bàn phím, bấm (ghim) và rê chuột báo kiểu khác nhau; chạm không tính là rê chuột
    assert.deepEqual(inspected.map(({ mode }) => mode), ['focus', 'pin', 'hover']);
    assert.equal(leaveCount, 1);
  } finally {
    await server.close();
  }
});

test('participant details show a hint without an active cell, so the column does not jump', async () => {
  const server = await createTestServer();
  try {
    const { AvailabilityDetails } = await server.ssrLoadModule(
      '/src/features/heatmap/components/AvailabilityDetails.tsx',
    );
    const html = renderToStaticMarkup(
      createElement(AvailabilityDetails, {
        details: null,
        participants: [],
        highlighted: [],
      }),
    );

    assert.match(html, /id="availability-details"/);
    assert.match(html, /Time slot details/);
    assert.match(html, /grid-rows-\[1fr\]/);
    assert.match(html, /duration-400/);
  } finally {
    await server.close();
  }
});

test('participant details summarize the share, list both groups and cap long lists', async () => {
  const server = await createTestServer();
  try {
    const { AvailabilityDetails } = await server.ssrLoadModule(
      '/src/features/heatmap/components/AvailabilityDetails.tsx',
    );
    const participants = Array.from({ length: 40 }, (_, index) => ({
      username: `Participant ${index + 1}`,
    }));
    const html = renderToStaticMarkup(
      createElement(AvailabilityDetails, {
        details: {
          dayLabel: 'Monday',
          startTime: '08:00',
          endTime: '08:15',
          availableNames: participants.slice(0, 20).map(({ username }) => username),
        },
        participants,
        highlighted: ['Participant 1'],
        onClose: () => {},
      }),
    );

    assert.match(html, />20<span[^>]*>\/40<\/span>/);
    assert.match(html, /width:50%/);
    assert.match(html, /data-slot="scroll-area"/);
    assert.match(html, /max-h-\[min\(18rem,35vh\)\]/);
    assert.match(html, /Participant 40/);
    assert.match(html, /aria-label="Close details"/);
    assert.match(html, /aria-label="Must include"/);
    assert.match(html, /grid-rows-\[0fr\].*grid-rows-\[1fr\]/);
  } finally {
    await server.close();
  }
});

test('participant details call out when everyone or nobody is free', async () => {
  const server = await createTestServer();
  try {
    const { AvailabilityDetails } = await server.ssrLoadModule(
      '/src/features/heatmap/components/AvailabilityDetails.tsx',
    );
    const participants = [{ username: 'An' }, { username: 'Binh' }];
    const render = (availableNames) =>
      renderToStaticMarkup(
        createElement(AvailabilityDetails, {
          details: { dayLabel: 'Monday', startTime: '08:00', endTime: '08:15', availableNames },
          participants,
          highlighted: [],
        }),
      );

    assert.match(render(['An', 'Binh']), /Everyone is free/);
    assert.match(render([]), /Nobody is free at this time/);
    assert.doesNotMatch(render(['An']), /Everyone is free|Nobody is free/);
  } finally {
    await server.close();
  }
});

test('finalized overview shows Join Google Meet and keeps the blue range on the Heatmap', async () => {
  const server = await createTestServer();
  try {
    const { HeatmapPage } = await server.ssrLoadModule(
      '/src/features/heatmap/pages/HeatmapPage.tsx',
    );
    const { mockDatesEvent } = await server.ssrLoadModule('/tests/fixtures/heatmapEvent.ts');
    const meetingUrl = 'https://meet.google.com/abc-defg-hij';
    const finalSchedule = {
      specificDate: mockDatesEvent.availableDates[0],
      dayOfWeek: null,
      startTime: '10:00',
      endTime: '11:00',
    };
    const html = renderToStaticMarkup(
      createElement(HeatmapPage, {
        // Link cuộc họp nằm ở cấp event, không lồng trong finalSchedule
        event: { ...mockDatesEvent, status: 2, finalSchedule, meetingUrl },
      }),
    );

    // Một bảng duy nhất (không còn bảng mobile + desktop): 4 ô 15 phút từ 10:00 tới 11:00
    assert.equal((html.match(/border-finalized\/60/g) ?? []).length, 4);
    assert.equal((html.match(/border-suggestion/g) ?? []).length, 0);
    assert.ok(html.includes('href="' + meetingUrl + '"'));
  } finally {
    await server.close();
  }
});
