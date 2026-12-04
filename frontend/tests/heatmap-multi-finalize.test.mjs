import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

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
  })
  try {
    await run((path) => server.ssrLoadModule(path))
  } finally {
    await server.close()
  }
}

const cell = (specificDate, dayOfWeek, startTime, participants) => ({
  specificDate,
  dayOfWeek,
  startTime,
  participants,
  count: participants.length,
})

function makeDatesEvent(overrides = {}) {
  return {
    title: 'Multi-session Sync',
    shortCode: 'MULTI1',
    url: 'https://meetly.example/MULTI1',
    eventType: 1,
    timezone: 'Asia/Ho_Chi_Minh',
    availableDates: ['2026-09-10', '2026-09-11', '2026-09-12'],
    availableWeekdays: [],
    dailyStartTime: '08:00',
    dailyEndTime: '18:00',
    status: 1,
    revision: 1,
    participants: ['An', 'Binh', 'Chi', 'Dung', 'Em', 'Giang', 'Hoa', 'Khanh', 'Linh'].map((username) => ({
      username,
    })),
    heatmapGrid: [],
    finalSchedule: null,
    meetingUrl: null,
    ...overrides,
  }
}

function makeWeekdaysEvent(overrides = {}) {
  return {
    ...makeDatesEvent(),
    eventType: 2,
    availableDates: [],
    availableWeekdays: [1, 3, 5],
    ...overrides,
  }
}

test('selection validation enforces 1-10 slots, non-overlap, bounds, and 15-minute boundaries', async () => {
  await withServer(async (load) => {
    const {
      normalizeSelection,
      isValidSchedule,
      slotsOverlap,
      validateSlotAddition,
      validateSelectedSlots,
    } = await load('/src/features/heatmap/selection.ts')
    const { MAX_FINAL_SLOTS } = await load('/src/features/heatmap/constants.ts')

    const datesEvent = makeDatesEvent()
    const weekdaysEvent = makeWeekdaysEvent()

    assert.equal(MAX_FINAL_SLOTS, 10)

    // Reverse drag in same column normalizes cleanly; cross-column returns null
    const colA = { key: 'date:2026-09-10', specificDate: '2026-09-10', dayOfWeek: null }
    const colB = { key: 'date:2026-09-11', specificDate: '2026-09-11', dayOfWeek: null }
    const row1 = { startTime: '09:00', endTime: '09:15' }
    const row2 = { startTime: '09:45', endTime: '10:00' }
    assert.deepEqual(
      normalizeSelection({ column: colA, row: row2 }, { column: colA, row: row1 }),
      { specificDate: '2026-09-10', dayOfWeek: null, startTime: '09:00', endTime: '10:00' },
    )
    assert.equal(normalizeSelection({ column: colA, row: row1 }, { column: colB, row: row2 }), null)

    // Adjacent slots are valid; overlapping/contained/identical slots overlap
    const base = { specificDate: '2026-09-10', dayOfWeek: null, startTime: '09:00', endTime: '10:00' }
    const adjacent = { specificDate: '2026-09-10', dayOfWeek: null, startTime: '10:00', endTime: '11:00' }
    const partial = { specificDate: '2026-09-10', dayOfWeek: null, startTime: '09:30', endTime: '10:30' }
    const contained = { specificDate: '2026-09-10', dayOfWeek: null, startTime: '09:15', endTime: '09:45' }
    const otherDate = { specificDate: '2026-09-11', dayOfWeek: null, startTime: '09:00', endTime: '10:00' }

    assert.equal(slotsOverlap(base, adjacent), false)
    assert.equal(slotsOverlap(base, otherDate), false)
    assert.equal(slotsOverlap(base, base), true)
    assert.equal(slotsOverlap(base, partial), true)
    assert.equal(slotsOverlap(base, contained), true)

    // Odd dailyEnd boundary is rejected (matches BE IsOnSlotBoundary)
    const oddEndEvent = makeDatesEvent({ dailyEndTime: '17:05' })
    assert.equal(
      isValidSchedule(oddEndEvent, {
        specificDate: '2026-09-10',
        dayOfWeek: null,
        startTime: '16:45',
        endTime: '17:05',
      }),
      false,
    )
    assert.equal(
      isValidSchedule(datesEvent, { specificDate: '2026-09-10', dayOfWeek: null, startTime: '07:45', endTime: '08:30' }),
      false,
    )
    assert.equal(
      isValidSchedule(datesEvent, { specificDate: '2026-09-13', dayOfWeek: null, startTime: '09:00', endTime: '10:00' }),
      false,
    )
    assert.equal(
      isValidSchedule(weekdaysEvent, { specificDate: null, dayOfWeek: 1, startTime: '09:00', endTime: '10:00' }),
      true,
    )
    assert.equal(
      isValidSchedule(weekdaysEvent, { specificDate: null, dayOfWeek: 2, startTime: '09:00', endTime: '10:00' }),
      false,
    )

    // 1..10 slots valid; 11th rejected
    const tenSlots = Array.from({ length: 10 }, (_, index) => ({
      specificDate: '2026-09-10',
      dayOfWeek: null,
      startTime: `${String(8 + index).padStart(2, '0')}:00`,
      endTime: `${String(9 + index).padStart(2, '0')}:00`,
    }))
    assert.equal(validateSelectedSlots(datesEvent, []), 'empty')
    assert.equal(validateSelectedSlots(datesEvent, [base]), null)
    assert.equal(validateSelectedSlots(datesEvent, tenSlots), null)
    assert.equal(
      validateSlotAddition(datesEvent, tenSlots, {
        specificDate: '2026-09-11',
        dayOfWeek: null,
        startTime: '08:00',
        endTime: '09:00',
      }),
      'limitReached',
    )
    assert.equal(
      validateSelectedSlots(datesEvent, [
        ...tenSlots,
        { specificDate: '2026-09-11', dayOfWeek: null, startTime: '08:00', endTime: '09:00' },
      ]),
      'limitReached',
    )
    assert.equal(validateSlotAddition(datesEvent, [base], partial), 'overlap')
    assert.equal(validateSlotAddition(datesEvent, [base], adjacent), null)

    // Sunday (dayOfWeek = 0) must not be treated as falsy
    const sundayEvent = makeWeekdaysEvent({ availableWeekdays: [0, 1] })
    const sunSlot = { specificDate: null, dayOfWeek: 0, startTime: '09:00', endTime: '10:00' }
    const monSlot = { specificDate: null, dayOfWeek: 1, startTime: '09:00', endTime: '10:00' }
    assert.equal(isValidSchedule(sundayEvent, sunSlot), true)
    assert.equal(slotsOverlap(sunSlot, monSlot), false)
    assert.equal(slotsOverlap(sunSlot, { ...sunSlot, startTime: '09:30', endTime: '10:30' }), true)
  })
})

test('slot availability uses full-slot participant intersection and warns strictly below 50%', async () => {
  await withServer(async (load) => {
    const { getSlotAvailability } = await load('/src/features/heatmap/selection.ts')

    // Cells have identical count=4, but different sets of people -> intersection is only 2 people!
    const event9 = makeDatesEvent({
      heatmapGrid: [
        cell('2026-09-10', null, '09:00', ['An', 'Binh', 'Chi', 'Dung']),
        cell('2026-09-10', null, '09:15', ['An', 'Binh', 'Em', 'Giang']),
        cell('2026-09-10', null, '10:00', ['An', 'Binh', 'Chi', 'Dung']),
        cell('2026-09-10', null, '10:15', ['An', 'Binh', 'Chi', 'Dung']),
      ],
    })

    const mismatched = getSlotAvailability(event9, {
      specificDate: '2026-09-10',
      dayOfWeek: null,
      startTime: '09:00',
      endTime: '09:30',
    })
    assert.deepEqual(mismatched.available, ['An', 'Binh'])
    assert.equal(mismatched.availableCount, 2)
    assert.equal(mismatched.total, 9)
    assert.equal(mismatched.isLowAttendance, true)

    // 4/9 -> warning (< 50%)
    const fourOfNine = getSlotAvailability(event9, {
      specificDate: '2026-09-10',
      dayOfWeek: null,
      startTime: '10:00',
      endTime: '10:30',
    })
    assert.equal(fourOfNine.availableCount, 4)
    assert.equal(fourOfNine.total, 9)
    assert.equal(fourOfNine.isLowAttendance, true)

    // 5/10 -> exact 50%, NO warning
    const event10 = makeDatesEvent({
      participants: Array.from({ length: 10 }, (_, index) => ({ username: `P${index + 1}` })),
      heatmapGrid: [
        cell('2026-09-10', null, '09:00', ['P1', 'P2', 'P3', 'P4', 'P5']),
        cell('2026-09-10', null, '09:15', ['P1', 'P2', 'P3', 'P4', 'P5']),
      ],
    })
    const fiveOfTen = getSlotAvailability(event10, {
      specificDate: '2026-09-10',
      dayOfWeek: null,
      startTime: '09:00',
      endTime: '09:30',
    })
    assert.equal(fiveOfTen.availableCount, 5)
    assert.equal(fiveOfTen.total, 10)
    assert.equal(fiveOfTen.isLowAttendance, false)

    // 0 participants -> 0/0, no NaN/division error, no <50% warning
    const emptyEvent = makeDatesEvent({ participants: [], heatmapGrid: [] })
    const zeroOfZero = getSlotAvailability(emptyEvent, {
      specificDate: '2026-09-10',
      dayOfWeek: null,
      startTime: '09:00',
      endTime: '09:30',
    })
    assert.equal(zeroOfZero.availableCount, 0)
    assert.equal(zeroOfZero.total, 0)
    assert.equal(zeroOfZero.isLowAttendance, false)
  })
})

test('finalize request builder and API support multi-slot Dates, Weekdays, and day-mode payloads without legacy fields', async () => {
  await withServer(async (load) => {
    const { buildFinalizeRequest } = await load('/src/features/heatmap/selection.ts')
    const { api } = await load('/src/lib/axios.ts')
    const { finalizeEvent } = await load('/src/shared/api/events.ts')

    const datesPayload = buildFinalizeRequest(
      [
        { id: 'local-2', specificDate: '2026-09-12', dayOfWeek: null, startTime: '14:00', endTime: '15:30' },
        { id: 'local-1', specificDate: '2026-09-10', dayOfWeek: null, startTime: '09:00', endTime: '10:00' },
      ],
      'backup',
      null,
    )
    assert.deepEqual(datesPayload, {
      mode: 'backup',
      slots: [
        { startDate: '2026-09-12', endDate: '2026-09-12', dayOfWeek: null, startTime: '14:00', endTime: '15:30' },
        { startDate: '2026-09-10', endDate: '2026-09-10', dayOfWeek: null, startTime: '09:00', endTime: '10:00' },
      ],
      meetingUrl: null,
    })
    assert.equal('id' in datesPayload.slots[0], false)
    assert.equal('specificDate' in datesPayload, false)

    const weekdaysPayload = buildFinalizeRequest(
      [
        { specificDate: null, dayOfWeek: 3, startTime: '10:00', endTime: '11:00' },
        { specificDate: null, dayOfWeek: 1, startTime: '08:00', endTime: '09:00' },
      ],
      'series',
      null,
    )
    assert.deepEqual(weekdaysPayload, {
      mode: 'series',
      slots: [
        { startDate: null, endDate: null, dayOfWeek: 3, startTime: '10:00', endTime: '11:00' },
        { startDate: null, endDate: null, dayOfWeek: 1, startTime: '08:00', endTime: '09:00' },
      ],
      meetingUrl: null,
    })

    // Shared finalizeEvent also accepts Uyen's all-day payload (startTime/endTime null)
    const sent = []
    api.defaults.adapter = async (config) => {
      sent.push(JSON.parse(config.data))
      return {
        data: {
          isSuccess: true,
          code: 200,
          message: 'OK',
          value: { status: 2, finalSlots: [], finalSchedule: null, meetingUrl: null, revision: 20 },
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      }
    }

    await finalizeEvent('MULTI1', weekdaysPayload)
    const dayModePayload = {
      mode: 'series',
      slots: [{ startDate: '2026-12-20', endDate: '2026-12-22', dayOfWeek: null, startTime: null, endTime: null }],
      meetingUrl: null,
    }
    await finalizeEvent('DAY01', dayModePayload)
    assert.deepEqual(sent, [weekdaysPayload, dayModePayload])
  })
})

test('ScheduleControls, Heatmap, and FinalizeDialog render multi-slot controls, attendance warnings, and backup roles', async () => {
  await withServer(async (load) => {
    const { ScheduleControls } = await load('/src/features/heatmap/components/ScheduleControls.tsx')
    const { Heatmap } = await load('/src/features/heatmap/components/Heatmap.tsx')
    const { FinalizeDialogPanel } = await load('/src/features/heatmap/components/FinalizeDialog.tsx')

    const event = makeDatesEvent({
      heatmapGrid: [
        cell('2026-09-10', null, '09:00', ['An', 'Binh', 'Chi', 'Dung']),
        cell('2026-09-10', null, '09:15', ['An', 'Binh', 'Chi', 'Dung']),
        cell('2026-09-11', null, '10:00', ['An', 'Binh', 'Chi', 'Dung', 'Em', 'Giang']),
        cell('2026-09-11', null, '10:15', ['An', 'Binh', 'Chi', 'Dung', 'Em', 'Giang']),
      ],
    })
    const slots = [
      { id: 's1', specificDate: '2026-09-10', dayOfWeek: null, startTime: '09:00', endTime: '09:30' },
      { id: 's2', specificDate: '2026-09-11', dayOfWeek: null, startTime: '10:00', endTime: '10:30' },
    ]
    const noop = () => undefined

    const controlsHtml = renderToStaticMarkup(
      createElement(ScheduleControls, {
        event,
        draft: { specificDate: '2026-09-12', dayOfWeek: null, startTime: '11:00', endTime: '11:30' },
        selectedSlots: slots,
        selecting: true,
        disabled: false,
        slotError: 'overlap',
        suggestStatus: { kind: 'partial', requested: 4, found: 2 },
        onBegin: noop,
        onCancel: noop,
        onAddDraft: noop,
        onRemoveSlot: noop,
        onSuggest: noop,
        onConfirm: noop,
      }),
    )
    assert.match(controlsHtml, /2\/10 slots/)
    assert.match(controlsHtml, /Add slot/)
    assert.match(controlsHtml, /4\/9 available/)
    assert.match(controlsHtml, /Under 50% available/)
    assert.match(controlsHtml, /6\/9 available/)
    assert.match(controlsHtml, /Review &amp; finalize \(2\)/)
    assert.match(controlsHtml, /overlaps with an already selected slot/)
    assert.match(controlsHtml, /Only found 2 of 4/)

    const heatmapHtml = renderToStaticMarkup(
      createElement(Heatmap, {
        event,
        bestTimes: [],
        highlightedKey: null,
        selectedSlots: slots,
        draftSelected: { specificDate: '2026-09-12', dayOfWeek: null, startTime: '11:00', endTime: '11:30' },
        selecting: true,
        handlers: {
          inspect: noop,
          inspectEnd: noop,
          start: noop,
          extend: noop,
          keyboardSelect: noop,
        },
      }),
    )
    assert.match(heatmapHtml, /selected time/)
    assert.match(heatmapHtml, /border-selection/)
    assert.match(heatmapHtml, /border-dashed border-selection/)

    // Verify FinalizeDialogPanel for backup mode, series mode, empty state, and 0/0 no-participants
    const backupHtml = renderToStaticMarkup(
      createElement(FinalizeDialogPanel, {
        event,
        slots,
        mode: 'backup',
        pending: false,
        onModeChange: noop,
        onRemoveSlot: noop,
        onClose: noop,
        onConfirm: noop,
      }),
    )
    assert.match(backupHtml, /2\/10 slots/)
    assert.match(backupHtml, /role="radio" aria-checked="false" tabindex="-1"[^>]*>[\s\S]*Session series/)
    assert.match(backupHtml, /role="radio" aria-checked="true" tabindex="0"[^>]*>[\s\S]*Main \+ backup/)
    assert.match(backupHtml, />Main</)
    assert.match(backupHtml, />Backup 1</)
    assert.match(backupHtml, /4\/9 available/)
    assert.match(backupHtml, /Under 50% available/)
    assert.match(backupHtml, /Confirm Final Time/)
    assert.doesNotMatch(backupHtml, /Confirm Final Time<\/button>.*disabled/)
    assert.match(backupHtml, /border-2 border-primary/)
    assert.match(backupHtml, /data-main="true"/)

    // Selecting slot #2 as Main in Main + backup mode keeps row order, renumbers roles, and slides green border
    const backupSecondMainHtml = renderToStaticMarkup(
      createElement(FinalizeDialogPanel, {
        event,
        slots,
        mode: 'backup',
        mainSlotId: slots[1].id,
        pending: false,
        onModeChange: noop,
        onSelectMainSlot: noop,
        onRemoveSlot: noop,
        onClose: noop,
        onConfirm: noop,
      }),
    )
    assert.match(backupSecondMainHtml, /Click any slot below to set it as the Main time\./)
    assert.match(backupSecondMainHtml, /aria-pressed="false"[\s\S]*?>Backup 1<[\s\S]*data-main="true"[\s\S]*aria-pressed="true"[\s\S]*?>Main</)
    assert.match(backupSecondMainHtml, /transition-\[transform,height,width,opacity\]/)

    const seriesHtml = renderToStaticMarkup(
      createElement(FinalizeDialogPanel, {
        event: makeDatesEvent({ participants: [], heatmapGrid: [] }),
        slots,
        mode: 'series',
        pending: false,
        onModeChange: noop,
        onRemoveSlot: noop,
        onClose: noop,
        onConfirm: noop,
      }),
    )
    assert.match(seriesHtml, />Session 1</)
    assert.match(seriesHtml, />Session 2</)
    assert.match(seriesHtml, /0\/0 · No participant availability yet/)
    assert.doesNotMatch(seriesHtml, /Under 50% available/)

    const emptyDialogHtml = renderToStaticMarkup(
      createElement(FinalizeDialogPanel, {
        event,
        slots: [],
        mode: 'series',
        pending: false,
        onModeChange: noop,
        onRemoveSlot: noop,
        onClose: noop,
        onConfirm: noop,
      }),
    )
    assert.match(emptyDialogHtml, /No time slots selected yet/)
    assert.match(emptyDialogHtml, /<button[^>]*disabled=""[^>]*>Confirm Final Time<\/button>/)

    // Viewer timezone formatting shifts displayed day/time while buildFinalizeRequest preserves source event slots
    const { TimeViewContext } = await load('/src/shared/grid/time-view.ts')
    const { buildViewerGrid, getReferenceWeekStart, resolveScheduleDisplay } = await load(
      '/src/shared/grid/viewer-grid.ts',
    )
    const viewerZone = 'America/Los_Angeles'
    const weekStart = getReferenceWeekStart(event.timezone)
    const projected = buildViewerGrid(event, viewerZone, weekStart)
    const lateSlot = { id: 's-late', specificDate: '2026-09-10', dayOfWeek: null, startTime: '08:00', endTime: '09:00' }
    const timeViewValue = {
      mode: 'viewer',
      setMode: noop,
      viewerZone,
      eventZone: event.timezone,
      weekStart,
      projected,
      canSwitch: true,
      formatRange: (range) => {
        const resolved = resolveScheduleDisplay(range, event.timezone, viewerZone, Date.now(), weekStart)
        return resolved
          ? { day: resolved.date, time: `${resolved.startTime} – ${resolved.endTime}`, zone: viewerZone }
          : { day: range.specificDate ?? '', time: `${range.startTime} – ${range.endTime}`, zone: event.timezone }
      },
    }
    const viewerHtml = renderToStaticMarkup(
      createElement(
        TimeViewContext.Provider,
        { value: timeViewValue },
        createElement(FinalizeDialogPanel, {
          event,
          slots: [lateSlot],
          mode: 'series',
          pending: false,
          onModeChange: noop,
          onRemoveSlot: noop,
          onClose: noop,
          onConfirm: noop,
        }),
      ),
    )
    // 08:00 Asia/Ho_Chi_Minh (UTC+7) on 2026-09-10 = 18:00 America/Los_Angeles (PDT UTC-7) on 2026-09-09
    assert.match(viewerHtml, /2026-09-09/)
    assert.match(viewerHtml, /18:00 – 19:00/)
    assert.match(viewerHtml, /America\/Los_Angeles/)

    const { buildFinalizeRequest } = await load('/src/features/heatmap/selection.ts')
    assert.deepEqual(buildFinalizeRequest([lateSlot], 'series', null).slots, [
      { startDate: '2026-09-10', endDate: '2026-09-10', dayOfWeek: null, startTime: '08:00', endTime: '09:00' },
    ])

    // 10/10 slots disables Add slot and Suggest button in ScheduleControls
    const tenSlots = Array.from({ length: 10 }, (_, index) => ({
      id: `ten-${index}`,
      specificDate: '2026-09-10',
      dayOfWeek: null,
      startTime: `${String(8 + index).padStart(2, '0')}:00`,
      endTime: `${String(9 + index).padStart(2, '0')}:00`,
    }))
    const fullHtml = renderToStaticMarkup(
      createElement(ScheduleControls, {
        event,
        draft: { specificDate: '2026-09-11', dayOfWeek: null, startTime: '08:00', endTime: '09:00' },
        selectedSlots: tenSlots,
        selecting: true,
        disabled: false,
        slotError: null,
        suggestStatus: null,
        onBegin: noop,
        onCancel: noop,
        onAddDraft: noop,
        onRemoveSlot: noop,
        onSuggest: noop,
        onConfirm: noop,
      }),
    )
    assert.match(fullHtml, /10\/10 slots/)
    assert.match(fullHtml, /<button[^>]*disabled=""[^>]*>[\s\S]*Add slot<\/button>/)

    // Integration check with HeatmapPage displaying finalized multi-slot response
    const { HeatmapPage } = await load('/src/features/heatmap/pages/HeatmapPage.tsx')
    const finalizedHtml = renderToStaticMarkup(
      createElement(HeatmapPage, {
        event: {
          ...event,
          status: 2,
          meetingUrl: 'https://meet.google.com/xyz-1234-abc',
          finalSlots: [
            {
              id: 'f1',
              order: 1,
              role: 'main',
              startDate: '2026-09-10',
              endDate: '2026-09-10',
              dayOfWeek: null,
              startTime: '09:00',
              endTime: '09:30',
            },
            {
              id: 'f2',
              order: 2,
              role: 'backup',
              startDate: '2026-09-11',
              endDate: '2026-09-11',
              dayOfWeek: null,
              startTime: '10:00',
              endTime: '10:30',
            },
          ],
        },
      }),
    )
    assert.match(finalizedHtml, /Main/)
    assert.match(finalizedHtml, /Backup 1/)
    assert.match(finalizedHtml, /https:\/\/meet\.google\.com\/xyz-1234-abc/)

    // When 8/10 slots are selected (remaining = 2), initial suggest button reflects 2 (matching submit value)
    const eightSlots = tenSlots.slice(0, 8)
    const eightHtml = renderToStaticMarkup(
      createElement(ScheduleControls, {
        event,
        draft: null,
        selectedSlots: eightSlots,
        selecting: true,
        disabled: false,
        slotError: null,
        suggestStatus: { kind: 'invalidCount', requested: 5, found: 0 },
        onBegin: noop,
        onCancel: noop,
        onAddDraft: noop,
        onRemoveSlot: noop,
        onSuggest: noop,
        onConfirm: noop,
      }),
    )
    assert.match(eightHtml, /8\/10 slots/)
    assert.match(eightHtml, /Suggest 2 sessions/)
    assert.match(eightHtml, /Enter a whole number between 1 and 2/)

    // Unified BestTimesPanel integrates multi-slot selection, 0/10 -> >0/10 Confirm lighting, interactive grid toggle, and vi/en copy
    const { BestTimesPanel } = await load('/src/features/heatmap/components/BestTimesPanel.tsx')
    const { rankBestTimes } = await load('/src/features/heatmap/suggestions.ts')
    const { setLocale } = await load('/src/shared/i18n/index.ts')
    const ranked = rankBestTimes(event, { duration: 30 })

    const unifiedCollapsedHtml = renderToStaticMarkup(
      createElement(BestTimesPanel, {
        event,
        times: ranked,
        participants: event.participants,
        duration: 30,
        mustInclude: [],
        highlightedKey: null,
        disabled: false,
        selectedSlots: [],
        draft: null,
        selectingGrid: false,
        slotError: null,
        suggestStatus: null,
        onDurationChange: noop,
        onMustIncludeChange: noop,
        onHighlight: noop,
        onToggleSlot: noop,
        onToggleGridSelect: noop,
        onAddDraft: noop,
        onRemoveSlot: noop,
        onSuggest: noop,
        onCancel: noop,
        onConfirm: noop,
      }),
    )
    assert.match(unifiedCollapsedHtml, /Finalize time for the group/)
    assert.match(unifiedCollapsedHtml, /aria-expanded="false"/)
    assert.match(unifiedCollapsedHtml, /grid-rows-\[0fr\]/)
    assert.match(unifiedCollapsedHtml, /duration-500/)
    assert.doesNotMatch(unifiedCollapsedHtml, /class="truncate">Finalize time for the group/)
    assert.doesNotMatch(unifiedCollapsedHtml, /aria-expanded="false"[^>]*>[\s\S]*?<\/button>[\s\S]*?class="truncate"/)

    const unifiedEmptyHtml = renderToStaticMarkup(
      createElement(BestTimesPanel, {
        event,
        times: ranked,
        participants: event.participants,
        duration: 30,
        mustInclude: [],
        highlightedKey: null,
        disabled: false,
        selectedSlots: [],
        draft: null,
        selectingGrid: false,
        slotError: null,
        suggestStatus: null,
        defaultExpanded: true,
        onDurationChange: noop,
        onMustIncludeChange: noop,
        onHighlight: noop,
        onToggleSlot: noop,
        onToggleGridSelect: noop,
        onAddDraft: noop,
        onRemoveSlot: noop,
        onSuggest: noop,
        onCancel: noop,
        onConfirm: noop,
      }),
    )
    assert.match(unifiedEmptyHtml, /Finalize time for the group/)
    assert.match(unifiedEmptyHtml, /aria-expanded="true"/)
    assert.match(unifiedEmptyHtml, /grid-rows-\[1fr\]/)
    assert.match(unifiedEmptyHtml, /Tick a suggestion or drag on the grid\. Up to 10 slots\./)
    assert.match(unifiedEmptyHtml, /0\/10 slots/)
    assert.match(unifiedEmptyHtml, />Drag on grid</)
    assert.doesNotMatch(unifiedEmptyHtml, />Pick</)
    assert.match(unifiedEmptyHtml, /Nothing selected yet\./)
    assert.match(unifiedEmptyHtml, /<button[^>]*disabled=""[^>]*>Confirm &amp; finalize<\/button>/)
    // Thứ tự 3 bước: gợi ý + công cụ chọn → đã chọn → chốt
    const emptyOrder = ['Pick time slots', '</ol>', 'Quick pick top 3', 'Drag on grid', 'Selected (0)', 'Confirm &amp; finalize']
    emptyOrder.slice(1).forEach((text, index) =>
      assert.ok(unifiedEmptyHtml.indexOf(emptyOrder[index]) < unifiedEmptyHtml.indexOf(text), `${emptyOrder[index]} before ${text}`),
    )

    const unifiedSelectedHtml = renderToStaticMarkup(
      createElement(BestTimesPanel, {
        event,
        times: ranked,
        participants: event.participants,
        duration: 30,
        mustInclude: [],
        highlightedKey: null,
        disabled: false,
        selectedSlots: slots,
        draft: { specificDate: '2026-09-12', dayOfWeek: null, startTime: '11:00', endTime: '11:30' },
        selectingGrid: true,
        slotError: 'overlap',
        suggestStatus: { kind: 'partial', requested: 4, found: 2 },
        defaultExpanded: true,
        onDurationChange: noop,
        onMustIncludeChange: noop,
        onHighlight: noop,
        onToggleSlot: noop,
        onToggleGridSelect: noop,
        onAddDraft: noop,
        onRemoveSlot: noop,
        onSuggest: noop,
        onCancel: noop,
        onConfirm: noop,
      }),
    )
    assert.match(unifiedSelectedHtml, /2\/10 slots/)
    assert.match(unifiedSelectedHtml, /Grid selection active/)
    // Kéo xong xem lại vùng đang chọn rồi mới bấm "Add slot"
    assert.match(unifiedSelectedHtml, /Current selection/)
    assert.match(unifiedSelectedHtml, /Add slot/)
    assert.match(unifiedSelectedHtml, /aria-label="Selected"/)
    assert.match(unifiedSelectedHtml, /Under 50% available/)
    assert.match(unifiedSelectedHtml, />Confirm &amp; finalize \(2\)<\/button>/)
    assert.match(unifiedSelectedHtml, />Stop dragging on grid</)
    assert.match(unifiedSelectedHtml, /Only found 2 of 4/)
    assert.ok(unifiedSelectedHtml.indexOf('</ol>') < unifiedSelectedHtml.indexOf('Grid selection active'))
    assert.ok(unifiedSelectedHtml.indexOf('Grid selection active') < unifiedSelectedHtml.indexOf('Selected (2)'))
    assert.match(unifiedSelectedHtml, /lg:overscroll-auto/)
    assert.match(unifiedSelectedHtml, /overscroll-auto/)
    assert.doesNotMatch(unifiedSelectedHtml, /overscroll-contain/)
    assert.doesNotMatch(unifiedSelectedHtml, /<button[^>]*disabled=""[^>]*>Confirm &amp; finalize \(2\)/)

    setLocale('vi')
    try {
      const unifiedViHtml = renderToStaticMarkup(
        createElement(BestTimesPanel, {
          event,
          times: ranked,
          participants: event.participants,
          duration: 30,
          mustInclude: [],
          highlightedKey: null,
          disabled: false,
          selectedSlots: [slots[0]],
          draft: null,
          selectingGrid: false,
          slotError: null,
          suggestStatus: null,
          defaultExpanded: true,
          onDurationChange: noop,
          onMustIncludeChange: noop,
          onHighlight: noop,
          onToggleSlot: noop,
          onToggleGridSelect: noop,
          onAddDraft: noop,
          onRemoveSlot: noop,
          onSuggest: noop,
          onCancel: noop,
          onConfirm: noop,
        }),
      )
      assert.match(unifiedViHtml, /Chốt giờ cho cả nhóm/)
      assert.match(unifiedViHtml, /Tick khung gợi ý hoặc kéo trên lưới\./)
      assert.match(unifiedViHtml, /1\/10 khung/)
      assert.match(unifiedViHtml, /Đã chọn \(1\)/)
      assert.match(unifiedViHtml, />Kéo trên lưới</)
      assert.match(unifiedViHtml, /Chọn nhanh top 3/)
      assert.match(unifiedViHtml, /Xác nhận &amp; chốt \(1\)/)
    } finally {
      setLocale('en')
    }

    // Pending state disables mode radios, remove buttons, Cancel, and Confirm
    const pendingDialogHtml = renderToStaticMarkup(
      createElement(FinalizeDialogPanel, {
        event,
        slots,
        mode: 'backup',
        pending: true,
        onModeChange: noop,
        onRemoveSlot: noop,
        onClose: noop,
        onConfirm: noop,
      }),
    )
    assert.match(pendingDialogHtml, /Confirming/)
    assert.match(pendingDialogHtml, /<button[^>]*disabled=""[^>]*>Confirming/)

    // HeatmapCell keyboard and pointer selection handlers in selecting mode
    const { HeatmapCell } = await load('/src/features/heatmap/components/HeatmapCell.tsx')
    const { buildRows, getColumns } = await load('/src/shared/grid/model.ts')
    const point = {
      column: getColumns(event)[0],
      row: buildRows(event.dailyStartTime, event.dailyEndTime)[0],
    }
    const kbCalls = []
    const ptrStarts = []
    const cellEl = HeatmapCell.type({
      point,
      names: ['An'],
      total: 9,
      selecting: true,
      selection: 'top',
      selectionOrder: 1,
      draftSelection: null,
      suggestion: null,
      finalized: null,
      handlers: {
        inspect: noop,
        inspectEnd: noop,
        start: (p) => ptrStarts.push(p),
        extend: noop,
        keyboardSelect: (p, extendRange) => kbCalls.push({ p, extendRange: Boolean(extendRange) }),
      },
    })
    const cellBtn = cellEl.props.children[0]
    cellBtn.props.onClick({ detail: 0 })
    let prevented = false
    cellBtn.props.onKeyDown({ shiftKey: true, key: ' ', preventDefault: () => { prevented = true } })
    cellBtn.props.onPointerDown({
      button: 0,
      pointerId: 1,
      preventDefault: noop,
      currentTarget: { hasPointerCapture: () => false, releasePointerCapture: noop },
    })
    assert.equal(prevented, true)
    assert.deepEqual(kbCalls, [{ p: point, extendRange: false }, { p: point, extendRange: true }])
    assert.deepEqual(ptrStarts, [point])
  })
})

test('finalize rejects missing or incomplete finalSlots before updating cache while preserving legacy read fallback', async () => {
  await withServer(async (load) => {
    const { QueryClient } = await load('@tanstack/react-query')
    const {
      buildFinalizeRequest,
      finalizeEventWithCache,
      isValidFinalizeResponse,
      runFinalizeSubmission,
    } = await load('/src/features/heatmap/selection.ts')
    const { getFinalSlots } = await load('/src/features/heatmap/finalSlots.ts')
    const { eventQueryKey, patchEventCache } = await load('/src/shared/hooks/useEventQuery.ts')

    const event = makeDatesEvent()
    const slot1 = { specificDate: '2026-09-10', dayOfWeek: null, startTime: '09:00', endTime: '10:00' }
    const slot2 = { specificDate: '2026-09-11', dayOfWeek: null, startTime: '14:00', endTime: '15:00' }
    const selectedSlots = [slot1, slot2]
    const payload = buildFinalizeRequest(selectedSlots, 'backup', null)

    // Legacy READ flow on already-finalized old events still falls back to finalSchedule
    const legacyReadSlots = getFinalSlots({ status: 2, finalSchedule: slot1, finalSlots: undefined })
    assert.equal(legacyReadSlots.length, 1)
    assert.equal(legacyReadSlots[0].startDate, '2026-09-10')
    assert.equal(legacyReadSlots[0].startTime, '09:00')

    // New finalize response without finalSlots (only legacy finalSchedule) must be rejected
    const legacyOnlyResponse = {
      status: 2,
      finalSchedule: slot1,
      meetingUrl: null,
      revision: 2,
    }
    assert.equal(isValidFinalizeResponse(event, payload, legacyOnlyResponse), false)

    // Partial finalSlots (only 1 of 2 sent slots) must be rejected
    const partialResponse = {
      status: 2,
      finalSchedule: slot1,
      finalSlots: [
        {
          id: 'f1',
          order: 1,
          role: 'main',
          startDate: '2026-09-10',
          endDate: '2026-09-10',
          dayOfWeek: null,
          startTime: '09:00',
          endTime: '10:00',
        },
      ],
      meetingUrl: null,
      revision: 2,
    }
    assert.equal(isValidFinalizeResponse(event, payload, partialResponse), false)

    // Wrong role in backup mode or mismatched slot data must be rejected
    const wrongRoleResponse = {
      status: 2,
      finalSchedule: slot1,
      finalSlots: [
        {
          id: 'f1',
          order: 1,
          role: 'main',
          startDate: '2026-09-10',
          endDate: '2026-09-10',
          dayOfWeek: null,
          startTime: '09:00',
          endTime: '10:00',
        },
        {
          id: 'f2',
          order: 2,
          role: 'main',
          startDate: '2026-09-11',
          endDate: '2026-09-11',
          dayOfWeek: null,
          startTime: '14:00',
          endTime: '15:00',
        },
      ],
      meetingUrl: null,
      revision: 2,
    }
    assert.equal(isValidFinalizeResponse(event, payload, wrongRoleResponse), false)

    // Valid response (even returned out of array order, sorted by order 1..2) passes
    const validResponse = {
      status: 2,
      finalSchedule: slot1,
      finalSlots: [
        {
          id: 'f2',
          order: 2,
          role: 'backup',
          startDate: '2026-09-11',
          endDate: '2026-09-11',
          dayOfWeek: null,
          startTime: '14:00:00',
          endTime: '15:00:00',
        },
        {
          id: 'f1',
          order: 1,
          role: 'main',
          startDate: '2026-09-10',
          endDate: '2026-09-10',
          dayOfWeek: null,
          startTime: '09:00',
          endTime: '10:00',
        },
      ],
      meetingUrl: null,
      revision: 2,
    }
    assert.equal(isValidFinalizeResponse(event, payload, validResponse), true)

    // Full submission + cache protection: invalid responses keep draft/selection and leave cache open
    const queryClient = new QueryClient()
    queryClient.setQueryData(eventQueryKey(event.shortCode), event)

    let draftSlots = [...selectedSlots]
    let dialogOpen = true
    const errors = []
    let successCount = 0

    for (const badResponse of [legacyOnlyResponse, partialResponse]) {
      const ok = await runFinalizeSubmission({
        event,
        slots: draftSlots,
        mode: 'backup',
        onFinalize: (req) =>
          finalizeEventWithCache(
            event,
            req,
            async () => badResponse,
            (res) => {
              patchEventCache(queryClient, event.shortCode, (current) => ({ ...current, ...res }))
            },
          ),
        onSuccess: () => {
          successCount += 1
          dialogOpen = false
          draftSlots = []
        },
        onError: (message) => errors.push(message),
      })
      assert.equal(ok, false)
      assert.equal(successCount, 0)
      assert.equal(dialogOpen, true)
      assert.equal(draftSlots.length, 2)
      assert.equal(queryClient.getQueryData(eventQueryKey(event.shortCode)).status, 1)
      assert.equal(queryClient.getQueryData(eventQueryKey(event.shortCode)).finalSlots, undefined)
    }
    assert.deepEqual(errors, [
      'The final schedule response is invalid.',
      'The final schedule response is invalid.',
    ])

    // Valid response updates cache and clears draft/selection via onSuccess
    const ok = await runFinalizeSubmission({
      event,
      slots: draftSlots,
      mode: 'backup',
      onFinalize: (req) =>
        finalizeEventWithCache(
          event,
          req,
          async () => validResponse,
          (res) => {
            patchEventCache(queryClient, event.shortCode, (current) => ({ ...current, ...res }))
          },
        ),
      onSuccess: () => {
        successCount += 1
        dialogOpen = false
        draftSlots = []
      },
      onError: (message) => errors.push(message),
    })
    assert.equal(ok, true)
    assert.equal(successCount, 1)
    assert.equal(dialogOpen, false)
    assert.equal(draftSlots.length, 0)
    assert.equal(queryClient.getQueryData(eventQueryKey(event.shortCode)).status, 2)
    assert.equal(queryClient.getQueryData(eventQueryKey(event.shortCode)).finalSlots.length, 2)
  })
})

test('FinalizeModeRadioGroup supports single tab-stop and keyboard arrow/home/end switching between series and backup', async () => {
  await withServer(async (load) => {
    const { FinalizeModeRadioGroup } = await load('/src/features/heatmap/components/FinalizeDialog.tsx')

    const makeGroup = (mode, disabled = false) => {
      const changes = []
      const focused = []
      const radioStubs = [
        { focus: () => focused.push('series') },
        { focus: () => focused.push('backup') },
      ]
      const group = FinalizeModeRadioGroup({
        labelId: 'finalize-mode-label',
        mode,
        disabled,
        seriesLabel: 'Series of sessions',
        seriesHint: 'All selected slots take place.',
        backupLabel: 'Main + backup',
        backupHint: 'First slot is primary; the rest are backup.',
        onModeChange: (next) => changes.push(next),
      })
      const [seriesBtn, backupBtn] = group.props.children
      const mockCurrentTarget = {
        closest: (selector) =>
          selector === '[role="radiogroup"]'
            ? { querySelectorAll: (q) => (q === '[role="radio"]' ? radioStubs : []) }
            : null,
      }
      return { seriesBtn, backupBtn, changes, focused, mockCurrentTarget }
    }

    // Series active -> only Series is tab-stop; ArrowRight/ArrowDown/End switch to backup and move focus
    const fromSeries = makeGroup('series')
    assert.equal(fromSeries.seriesBtn.props.tabIndex, 0)
    assert.equal(fromSeries.backupBtn.props.tabIndex, -1)

    let prevented = 0
    fromSeries.seriesBtn.props.onKeyDown({
      key: 'ArrowRight',
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      preventDefault: () => { prevented += 1 },
      currentTarget: fromSeries.mockCurrentTarget,
    })
    fromSeries.seriesBtn.props.onKeyDown({
      key: 'ArrowDown',
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      preventDefault: () => { prevented += 1 },
      currentTarget: fromSeries.mockCurrentTarget,
    })
    fromSeries.seriesBtn.props.onKeyDown({
      key: 'End',
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      preventDefault: () => { prevented += 1 },
      currentTarget: fromSeries.mockCurrentTarget,
    })
    assert.equal(prevented, 3)
    assert.deepEqual(fromSeries.changes, ['backup', 'backup', 'backup'])
    assert.deepEqual(fromSeries.focused, ['backup', 'backup', 'backup'])

    // Backup active -> only Backup is tab-stop; ArrowLeft/ArrowUp/Home switch to series and move focus
    const fromBackup = makeGroup('backup')
    assert.equal(fromBackup.seriesBtn.props.tabIndex, -1)
    assert.equal(fromBackup.backupBtn.props.tabIndex, 0)

    let backupPrevented = 0
    fromBackup.backupBtn.props.onKeyDown({
      key: 'ArrowLeft',
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      preventDefault: () => { backupPrevented += 1 },
      currentTarget: fromBackup.mockCurrentTarget,
    })
    fromBackup.backupBtn.props.onKeyDown({
      key: 'ArrowUp',
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      preventDefault: () => { backupPrevented += 1 },
      currentTarget: fromBackup.mockCurrentTarget,
    })
    fromBackup.backupBtn.props.onKeyDown({
      key: 'Home',
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      preventDefault: () => { backupPrevented += 1 },
      currentTarget: fromBackup.mockCurrentTarget,
    })
    assert.equal(backupPrevented, 3)
    assert.deepEqual(fromBackup.changes, ['series', 'series', 'series'])
    assert.deepEqual(fromBackup.focused, ['series', 'series', 'series'])

    // Disabled (pending) or modified keys (Alt+ArrowRight) must not change mode
    const disabledGroup = makeGroup('series', true)
    let ignoredPrevented = 0
    disabledGroup.seriesBtn.props.onKeyDown({
      key: 'ArrowRight',
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      preventDefault: () => { ignoredPrevented += 1 },
      currentTarget: disabledGroup.mockCurrentTarget,
    })
    fromSeries.seriesBtn.props.onKeyDown({
      key: 'ArrowRight',
      altKey: true,
      ctrlKey: false,
      metaKey: false,
      preventDefault: () => { ignoredPrevented += 1 },
      currentTarget: fromSeries.mockCurrentTarget,
    })
    assert.equal(ignoredPrevented, 0)
    assert.deepEqual(disabledGroup.changes, [])
  })
})
