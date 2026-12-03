import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

async function loadSuggestions() {
  const server = await createServer({
    configFile: false,
    resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, watch: null, ws: false },
    appType: 'custom',
  })
  const mod = await server.ssrLoadModule('/src/features/heatmap/suggestions.ts')
  return { ...mod, close: () => server.close() }
}

const dateCell = (specificDate, startTime, participants) => ({
  specificDate,
  dayOfWeek: null,
  startTime,
  participants,
  count: participants.length,
})

const weekdayCell = (dayOfWeek, startTime, participants) => ({
  specificDate: null,
  dayOfWeek,
  startTime,
  participants,
  count: participants.length,
})

const everyone = ['An', 'Binh', 'Chi', 'Dung', 'Em']

function buildDatesEvent(heatmapGrid, overrides = {}) {
  return {
    title: 'Suggestions Test',
    shortCode: 'SUGG1',
    url: 'https://meetly.example/SUGG1',
    eventType: 1,
    timezone: 'Asia/Ho_Chi_Minh',
    availableDates: ['2026-09-10', '2026-09-11', '2026-09-12'],
    availableWeekdays: [],
    dailyStartTime: '08:00',
    dailyEndTime: '18:00',
    status: 1,
    revision: 1,
    participants: everyone.map((username) => ({ username })),
    heatmapGrid,
    finalSchedule: null,
    meetingUrl: null,
    ...overrides,
  }
}

test('suggestMultipleSlots returns N=1 and up to N=10 non-overlapping slots, capped at remaining capacity', async () => {
  const { suggestMultipleSlots, close } = await loadSuggestions()
  try {
    const times = []
    for (let hour = 8; hour < 18; hour++) {
      for (const min of ['00', '15', '30', '45']) {
        const hh = String(hour).padStart(2, '0')
        times.push(`${hh}:${min}`)
      }
    }
    const grid = ['2026-09-10', '2026-09-11'].flatMap((date) =>
      times.map((startTime) => dateCell(date, startTime, everyone)),
    )
    const event = buildDatesEvent(grid)

    const one = suggestMultipleSlots(event, { count: 1, duration: 60 })
    assert.equal(one.length, 1)
    assert.deepEqual(
      { date: one[0].specificDate, start: one[0].startTime, end: one[0].endTime },
      { date: '2026-09-10', start: '08:00', end: '09:00' },
    )

    const ten = suggestMultipleSlots(event, { count: 10, duration: 60 })
    assert.equal(ten.length, 10)
    // Verify zero pairwise overlap across all 10 results
    for (let i = 0; i < ten.length; i++) {
      for (let j = i + 1; j < ten.length; j++) {
        if (ten[i].specificDate === ten[j].specificDate) {
          assert.ok(ten[i].endTime <= ten[j].startTime || ten[j].endTime <= ten[i].startTime)
        }
      }
    }

    // With 8 already selected, requesting 5 caps at 2 remaining
    const existing = ten.slice(0, 8)
    const capped = suggestMultipleSlots(event, { count: 5, duration: 60, existing })
    assert.equal(capped.length, 2)
    for (const picked of capped) {
      for (const prev of existing) {
        if (picked.specificDate === prev.specificDate) {
          assert.ok(picked.endTime <= prev.startTime || prev.endTime <= picked.startTime)
        }
      }
    }
  } finally {
    await close()
  }
})

test('suggestMultipleSlots excludes existing overlaps before picking top N and returns fewer when candidates run out', async () => {
  const { suggestMultipleSlots, close } = await loadSuggestions()
  try {
    const event = buildDatesEvent([
      dateCell('2026-09-10', '08:00', ['An', 'Binh', 'Chi', 'Dung', 'Em']),
      dateCell('2026-09-10', '08:15', ['An', 'Binh', 'Chi', 'Dung', 'Em']),
      dateCell('2026-09-10', '08:30', ['An', 'Binh', 'Chi', 'Dung', 'Em']),
      dateCell('2026-09-10', '08:45', ['An', 'Binh', 'Chi', 'Dung', 'Em']),
      dateCell('2026-09-11', '09:00', ['An', 'Binh', 'Chi']),
      dateCell('2026-09-11', '09:15', ['An', 'Binh', 'Chi']),
      dateCell('2026-09-11', '09:30', ['An', 'Binh', 'Chi']),
      dateCell('2026-09-11', '09:45', ['An', 'Binh', 'Chi']),
      dateCell('2026-09-12', '10:00', ['An']),
      dateCell('2026-09-12', '10:15', ['An']),
      dateCell('2026-09-12', '10:30', ['An']),
      dateCell('2026-09-12', '10:45', ['An']),
      // 11:00 has 0 people -> must NOT be returned even if N=5
      dateCell('2026-09-12', '11:00', []),
      dateCell('2026-09-12', '11:15', []),
      dateCell('2026-09-12', '11:30', []),
      dateCell('2026-09-12', '11:45', []),
    ])

    // Top slot (08:00-09:00 on 2026-09-10) overlaps existing 08:30-09:30 -> must skip it and still pick 2 others!
    const results = suggestMultipleSlots(event, {
      count: 5,
      duration: 60,
      existing: [{ specificDate: '2026-09-10', dayOfWeek: null, startTime: '08:30', endTime: '09:30' }],
    })
    assert.deepEqual(
      results.map((slot) => [slot.specificDate, slot.startTime, slot.endTime, slot.available.length]),
      [
        ['2026-09-11', '09:00', '10:00', 3],
        ['2026-09-12', '10:00', '11:00', 1],
      ],
    )
  } finally {
    await close()
  }
})

test('suggestMultipleSlots rejects gaps, out-of-bounds times, invalid counts, and supports weekdays + mustInclude', async () => {
  const { suggestMultipleSlots, close } = await loadSuggestions()
  try {
    const weekdaysEvent = buildDatesEvent(
      [
        // Weekday 1 has a gap at 09:30 so 90-min 09:00-10:30 is invalid
        weekdayCell(1, '09:00', everyone),
        weekdayCell(1, '09:15', everyone),
        weekdayCell(1, '09:45', everyone),
        weekdayCell(1, '10:00', everyone),
        weekdayCell(1, '10:15', everyone),
        // Weekday 3 has full 90-min block 10:00-11:30 but only 4/5 (missing Em)
        weekdayCell(3, '10:00', ['An', 'Binh', 'Chi', 'Dung']),
        weekdayCell(3, '10:15', ['An', 'Binh', 'Chi', 'Dung']),
        weekdayCell(3, '10:30', ['An', 'Binh', 'Chi', 'Dung']),
        weekdayCell(3, '10:45', ['An', 'Binh', 'Chi', 'Dung']),
        weekdayCell(3, '11:00', ['An', 'Binh', 'Chi', 'Dung']),
        weekdayCell(3, '11:15', ['An', 'Binh', 'Chi', 'Dung']),
        // Weekday 5 overflows dailyEndTime (11:30) if 90-min starts at 10:30
        weekdayCell(5, '10:30', everyone),
        weekdayCell(5, '10:45', everyone),
        weekdayCell(5, '11:00', everyone),
        weekdayCell(5, '11:15', everyone),
        weekdayCell(5, '11:30', everyone),
        weekdayCell(5, '11:45', everyone),
      ],
      {
        eventType: 2,
        availableDates: [],
        availableWeekdays: [1, 3, 5],
        dailyStartTime: '09:00',
        dailyEndTime: '11:30',
      },
    )

    const results = suggestMultipleSlots(weekdaysEvent, { count: 3, duration: 90 })
    assert.deepEqual(
      results.map((slot) => [slot.dayOfWeek, slot.startTime, slot.endTime]),
      [[3, '10:00', '11:30']],
    )

    // With mustInclude: ['Em'], weekday 3 doesn't qualify -> empty
    assert.deepEqual(
      suggestMultipleSlots(weekdaysEvent, { count: 3, duration: 90, mustInclude: ['em'] }),
      [],
    )

    // Invalid counts
    assert.deepEqual(suggestMultipleSlots(weekdaysEvent, { count: 0, duration: 60 }), [])
    assert.deepEqual(suggestMultipleSlots(weekdaysEvent, { count: 1.5, duration: 60 }), [])
    assert.deepEqual(suggestMultipleSlots(weekdaysEvent, { count: -2, duration: 60 }), [])
  } finally {
    await close()
  }
})

test('suggestMultipleSlots breaks ties by total density then chronological day/time and supports Sunday (dayOfWeek=0)', async () => {
  const { suggestMultipleSlots, close } = await loadSuggestions()
  try {
    // Both slots have 2 full-duration attendees (An, Binh), but 10:00-10:30 has extra partial attendee Chi -> higher density
    const event = buildDatesEvent(
      [
        weekdayCell(0, '08:00', ['An', 'Binh']),
        weekdayCell(0, '08:15', ['An', 'Binh']),
        weekdayCell(0, '10:00', ['An', 'Binh', 'Chi']),
        weekdayCell(0, '10:15', ['An', 'Binh']),
        weekdayCell(2, '08:00', ['An', 'Binh']),
        weekdayCell(2, '08:15', ['An', 'Binh']),
      ],
      {
        eventType: 2,
        availableDates: [],
        availableWeekdays: [0, 2],
        dailyStartTime: '08:00',
        dailyEndTime: '12:00',
      },
    )

    const ranked = suggestMultipleSlots(event, { count: 3, duration: 30 })
    assert.deepEqual(
      ranked.map((s) => [s.dayOfWeek, s.startTime, s.endTime, s.available.length]),
      [
        [0, '10:00', '10:30', 2],
        [0, '08:00', '08:30', 2],
        [2, '08:00', '08:30', 2],
      ],
    )
  } finally {
    await close()
  }
})
