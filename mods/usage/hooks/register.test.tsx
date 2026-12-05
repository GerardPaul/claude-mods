import { expect, test } from 'claude-code/testing'

import { resetText, tone } from './register'

const NOW = Date.parse('2026-12-06T10:00:00Z')

const BAND = {
  plugin: 'usage',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 20,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 20 },
  },
} as const

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const day = (iso: string) => new Date(iso).toLocaleDateString([], { weekday: 'short' })

test('reset text and tone', () => {
  const soon = '2026-12-06T12:14:00Z'
  const later = '2026-12-09T14:00:00Z'
  expect(resetText(soon, NOW)).toBe(`Resets at ${time(soon)}`)
  expect(resetText(later, NOW)).toBe(`Resets ${day(later)} ${time(later)}`)
  expect(resetText('2026-12-06T09:00:00Z', NOW)).toBe('Resetting now')
  expect(resetText(undefined, NOW)).toBe('')
  expect(tone(10)).toBe('normal')
  expect(tone(75)).toBe('warning')
  expect(tone(95)).toBe('error')
})

test('the band shows both windows and hides on toggle, on every surface', async ($, on) => {
  const stored: Record<string, unknown> = {}
  on('clock.now', () => ({ value: NOW }))
  on('store.set', (_, e) => ((stored[e.key] = e.value), { value: undefined }))
  on('session.measure', (_, e) => ({ changed: e.changed }))

  await $.session.measure({
    context: { window: 200000 } as never,
    rateLimits: [
      { kind: 'five_hour', percentUsed: 42.5, resetsAt: '2026-12-06T12:14:00Z' },
      { kind: 'seven_day', percentUsed: 91, resetsAt: '2026-12-09T14:00:00Z' },
    ],
    changed: ['rateLimits'],
  })

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /43%/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /91%/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Resets at / })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Resets (?!at )\w+ / })).toBeDefined()
    if (surface !== 'terminal') expect(await ui.find({ type: 'Svg' })).toBeDefined()

    await ui.press({ key: 'toggle' })
    expect(stored.isHidden).toBe(true)
    expect(await ui.find({ type: 'Text', text: /43%/ })).toBeUndefined()
    expect(await ui.find({ type: 'Button', text: /Show usage/ })).toBeDefined()

    await ui.press({ key: 'toggle' })
    expect(stored.isHidden).toBe(false)
    expect(await ui.find({ type: 'Text', text: /43%/ })).toBeDefined()
    await ui.unmount()
  }
})

test('the band says so when there is no reading', async ($, on) => {
  on('clock.now', () => ({ value: NOW }))
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Limits appear/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', text: /Hide/ })).toBeDefined()
  await ui.unmount()
})
