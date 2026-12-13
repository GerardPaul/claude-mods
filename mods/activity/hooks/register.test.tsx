import type { AgentSpawnInput, PromptSubmitInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { applyPlan, duration, oneLine, phrase, summarize, tokens } from './register'
import { gauge } from './icons'
import { grid, roleOf, sprite } from './sprites'

const typed = (text: string): PromptSubmitInput => ({ text, wait: false, origin: { kind: 'composer' } })

const PANE = {
  plugin: 'activity',
  component: 'Pane',
  requestId: 'activity',
  props: {
    title: 'Activity',
    isFocused: false,
    bodyColumns: 80,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

test('text helpers', () => {
  expect(summarize({ command: 'npm   test\n--watch' })).toBe('npm test --watch')
  expect(summarize({ other: 1 })).toBe('')
  expect(oneLine('abcdef', 4)).toBe('abc…')
  expect(duration(320)).toBe('320ms')
  expect(tokens(950)).toBe('950')
  expect(tokens(50_000)).toBe('50k')
  expect(tokens(1_000_000)).toBe('1.0M')
  expect(duration(65_000)).toBe('1m 5s')
  expect(phrase('Read', { file_path: 'C:\\a\\b\\register.tsx' })).toBe('Reading register.tsx')
  expect(phrase('Grep', { pattern: 'TODO' })).toBe('Searching for "TODO"')
  expect(phrase('WebFetch', { url: 'https://example.com/x' })).toBe('Reading example.com')
  expect(phrase('mcp__github__create_issue', {})).toBe('Using create issue')
})

test('a gauge given no number draws empty, not NaN', () => {
  expect(gauge(Number.NaN, '#000')).toContain('width="0%"')
  expect(gauge(Number.NaN, '#000')).not.toContain('NaN')
  expect(gauge(150, '#000')).toContain('width="100%" height="10" fill="#000"')
})

test('plan steps follow items, advance, done and start', () => {
  const items = [
    { content: 'a', status: 'in_progress' },
    { content: 'b', status: 'pending' },
    { content: 'c', status: 'pending' },
  ]
  const first = applyPlan([], { items })
  expect(first.map(s => s.status)).toEqual(['in_progress', 'pending', 'pending'])
  const advanced = applyPlan(first, { advance: true })
  expect(advanced.map(s => s.status)).toEqual(['completed', 'in_progress', 'pending'])
  const jumped = applyPlan(advanced, { done: [2], start: 3 })
  expect(jumped.map(s => s.status)).toEqual(['completed', 'completed', 'in_progress'])
  expect(applyPlan([], { todos: [{ content: 'x', status: 'completed' }] })[0]?.status).toBe('completed')
})

test('sprites are 16x16 and every role draws', () => {
  for (const type of ['main', 'Explore', 'Plan', 'general-purpose', 'code-reviewer']) {
    const rows = grid(roleOf(type))
    expect(rows.length).toBe(16)
    for (const row of rows) expect(row.length).toBe(16)
    expect(sprite(roleOf(type), 'working')).toContain('animateTransform')
  }
  expect(roleOf('Explore')).toBe('scout')
  expect(roleOf('code-reviewer')).toBe('knight')
})

test('the pane shows the quest, steps and party bubbles, on every surface', async ($, on) => {
  let now = 1000
  on('clock.now', () => ({ value: (now += 500) }))
  on('command.register', () => ({ value: { command: 'activity' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.status', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { rateLimits: [{ kind: 'five_hour', percentUsed: 42 }], context: { window: 200_000, tokens: 50_000, percent: 25 } } as never }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('agent.spawn', () => ({ model: 'haiku', agentId: 'a1' }))
  on('tool.call', (_, e) => (e.tool === 'Read' ? { result: {}, isError: true } : { result: {} }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.prompt.submit(typed('fix the bug'))
  await $.turn.start({ text: 'fix the bug', turnId: 't1' })
  await $.tool.call({ tool: 'TodoWrite', todos: [{ content: 'Find the cause', status: 'in_progress', activeForm: 'Finding' }] })
  await $.tool.call({ tool: 'Bash', command: 'ls -la' })
  await $.agent.spawn({ prompt: 'look', description: 'Map the repo', subagentType: 'Explore' } as AgentSpawnInput)
  await $.tool.call({ tool: 'Read', file_path: '/src/x.ts', agentId: 'a1' })

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /fix the bug/ }))?.text).toBe('fix the bug')
    expect((await ui.find({ type: 'Text', text: /Find the cause/ }))?.text).toBe('Find the cause')
    expect((await ui.find({ type: 'Text', text: /Map the repo/ }))?.text).toContain('Map the repo')
    expect((await ui.find({ type: 'Text', text: /^SCOUT$/ }))).toBeTruthy()
    expect((await ui.find({ type: 'Text', text: /^1 actions$/ }))).toBeTruthy()
    expect((await ui.find({ type: 'Text', text: /TodoWrite/ }))).toBeFalsy()
    expect((await ui.find({ type: 'Text', text: /^42%$/ }))).toBeTruthy()
    expect((await ui.find({ type: 'Text', text: /^5-hour limit$/ }))).toBeTruthy()
    expect((await ui.find({ type: 'Text', text: /50k \/ 200k tokens/ }))?.text).toBe('50k / 200k tokens  25%')
    await ui.press({ key: 'usage' })
    expect((await ui.find({ type: 'Text', text: /^5-hour limit$/ }))).toBeFalsy()
    await ui.press({ key: 'usage' })
    expect((await ui.find({ type: 'Text', text: /^5-hour limit$/ }))).toBeTruthy()

    await ui.press({ key: 'log-a1' })
    expect((await ui.find({ type: 'Text', text: /x\.ts/ }))?.text).toBe('Read /src/x.ts')
    await ui.press({ key: 'log-a1' })
    await ui.unmount()
  }
})

test('an earlier stored shape is declined', async ($, on) => {
  on('clock.now', () => ({ value: 0 }))
  on('state.get', () => ({ value: { value: [{ tool: 'Bash' }], version: 1 } }))

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /Waiting for orders/ }))?.text).toBe('Waiting for orders.')
  await ui.unmount()
})

test('a notification turn keeps the quest; a typed prompt archives it', async ($, on) => {
  let now = 1000
  on('clock.now', () => ({ value: (now += 500) }))
  on('ui.status', () => ({ value: undefined }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('agent.spawn', () => ({ model: 'haiku', agentId: 'a1' }))
  on('tool.call', () => ({ result: {} }))

  await $.prompt.submit(typed('first quest'))
  await $.turn.start({ text: 'first quest', turnId: 't1' })
  await $.agent.spawn({ prompt: 'look', description: 'Map the repo', subagentType: 'Explore' } as AgentSpawnInput)
  await $.tool.call({ tool: 'Grep', pattern: 'x', agentId: 'a1' })
  await $.turn.complete({ answer: 'Found it.\nmore', durationMs: 1, isAborted: false, turnId: 'a', agentId: 'a1', reason: 'answer' })
  await $.prompt.submit({ text: '<task-notification>done</task-notification>', wait: false, origin: { kind: 'task-notification' } } as PromptSubmitInput)
  await $.turn.start({ text: '<task-notification>done</task-notification>', turnId: 't2' })

  const kept = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await kept.find({ type: 'Text', text: /first quest/ }))?.text).toBe('first quest')
  expect((await kept.find({ type: 'Text', text: /Found it/ }))?.text).toBe('Found it.')
  await kept.unmount()

  await $.prompt.submit(typed('second quest'))
  await $.turn.start({ text: 'second quest', turnId: 't3' })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /second quest/ }))?.text).toBe('second quest')
  await ui.press({ key: 'history' })
  expect((await ui.find({ type: 'Text', text: /first quest/ }))?.text).toBe('first quest')
  expect((await ui.find({ type: 'Text', text: /^0 actions$/ }))).toBeTruthy()
  expect((await ui.find({ type: 'Text', text: /Map the repo/ }))?.text).toBe('Map the repo Found it.')
  await ui.unmount()
})

test('a working member card shows no running time, so the tree is the same between scroll steps', async ($, on) => {
  let now = 1000
  on('clock.now', () => ({ value: (now += 1234) }))
  on('ui.status', () => ({ value: undefined }))
  on('agent.spawn', () => ({ model: 'haiku', agentId: 'a1' }))
  on('tool.call', () => ({ result: {} }))

  await $.agent.spawn({ prompt: 'look', description: 'Map the repo', subagentType: 'Explore' } as AgentSpawnInput)
  await $.tool.call({ tool: 'Grep', pattern: 'x', agentId: 'a1' })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Text', text: /^\d+(\.\d)?s$|^\d+ms$|^\d+m \d+s$/ })).toBeFalsy()
    await ui.unmount()
  }
})

test('the board scrolls a block at a time and keeps its place when a log opens', async ($, on) => {
  on('clock.now', () => ({ value: 0 }))
  on('ui.status', () => ({ value: undefined }))
  on('agent.spawn', () => ({ model: 'haiku', agentId: 'a1' }))
  on('tool.call', () => ({ result: {} }))
  await $.agent.spawn({ prompt: 'look', description: 'Map the repo', subagentType: 'Explore' } as AgentSpawnInput)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /more above/ })).toBeFalsy()

  const wheel = (by: number) =>
    $.ui.scroll({ component: 'Pane', requestId: 'activity', offset: 0, by, bodyRows: 20, contentRows: 80, origin: { kind: 'person' } })
  await wheel(3)
  await wheel(3)
  const above = (await ui.find({ type: 'Text', text: /more above/ }))?.text
  expect(above).toBe('▲ 2 more above')

  await ui.press({ key: 'log-a1' })
  expect((await ui.find({ type: 'Text', text: /more above/ }))?.text).toBe(above)
  await wheel(-100)
  expect(await ui.find({ type: 'Text', text: /more above/ })).toBeFalsy()
  await ui.unmount()
})
