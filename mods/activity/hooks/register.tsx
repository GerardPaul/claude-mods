import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Call, ContextFill, Limit, Member, PastQuest, Quest, Step, StepStatus } from '../types'
import { BOARD, clampPercent, gauge, ICON_GLYPHS, ICONS, SIGN, TONE } from './icons'
import type { IconName } from './icons'
import { BUBBLE, GLYPHS, roleOf, sprite, TAIL, TITLES } from './sprites'
import type { Pose } from './sprites'

const PANE = 'activity'
const TITLE = 'Activity'
const MAX_CALLS = 300
const LOG_ROWS = 8
const MAIN = 'main'
const HISTORY = 'history'
// In the open list this one means hidden: the usage row shows until the person hides it.
const USAGE_HIDDEN = 'usage-hidden'
const MAX_HISTORY = 10
// Prompt origins a person typed; notifications, peers and schedules continue the quest.
const PERSON = new Set(['composer', 'bridge', 'sdk'])
// Input keys that best describe a call, in order of preference.
const SUMMARY_KEYS = ['command', 'file_path', 'notebook_path', 'path', 'pattern', 'url', 'query', 'skill', 'description', 'prompt']

// Change a tag when its type's fields change: it declines what an earlier version stored.
const calls = atom({ plugin: 'activity', key: 'calls' } as const, [], { shape: 'calls-1' })
const quest = atom(
  { plugin: 'activity', key: 'quest' } as const,
  { text: '', steps: [], startedAt: 0, isActive: false },
  { shape: 'quest-1' },
)
const party = atom({ plugin: 'activity', key: 'party' } as const, {}, { shape: 'party-1' })
const history = atom({ plugin: 'activity', key: 'history' } as const, [], { shape: 'history-1' })
const limits = atom({ plugin: 'activity', key: 'limits' } as const, [], { shape: 'limits-1' })
const context = atom({ plugin: 'activity', key: 'context' } as const, { window: 0 }, { shape: 'context-1' })
const open = atom({ plugin: 'activity', key: 'open' } as const, [])
// The first board block shown. The mod scrolls the pane itself, a block at a time, and keeps the
// app's own window at the top: the app's row-based offset fought the redraws and jittered.
const scrollTop = atom({ plugin: 'activity', key: 'scrollTop' } as const, 0)

const WINDOWS = [
  { kind: 'five_hour', label: '5-hour limit' },
  { kind: 'seven_day', label: 'Weekly limit' },
] as const

const CALL_ICON = { running: 'run', ok: 'ok', error: 'fail', denied: 'deny' } as const
const STEP_ICON = { completed: 'ok', in_progress: 'next', pending: 'todo' } as const

let nextId = 0
// How many blocks the last drawing had, so a scroll can stop at the last one.
let blockCount = 1
// A prompt the person typed; the next main turn starts a quest with it. Other turns (a subagent's
// report, a notification) continue the current quest.
let nextQuest: string | undefined

export function oneLine(text: string, max = 80) {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

export function summarize(input: Record<string, unknown>) {
  for (const key of SUMMARY_KEYS) {
    const value = input[key]
    if (typeof value === 'string' && value.trim()) return oneLine(value)
  }
  return ''
}

export function tone(percent: number) {
  if (percent >= 90) return 'error'
  if (percent >= 70) return 'warning'
  return 'normal'
}

export function resetText(resetsAt: string | undefined, nowMs: number) {
  const at = resetsAt ? Date.parse(resetsAt) : NaN
  if (!Number.isFinite(at)) return ''
  if (at <= nowMs) return 'Resetting now'
  const d = new Date(at)
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  if (at - nowMs < 86_400_000) return `Resets at ${time}`
  return `Resets ${d.toLocaleDateString([], { weekday: 'short' })} ${time}`
}

export function tokens(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1000) return `${Math.round(n / 1000)}k`
  return String(n)
}

const fill = (c: ContextFill): ContextFill => ({ tokens: c.tokens, window: c.window, percent: c.percent })

export function duration(ms: number) {
  if (ms < 1000) return `${Math.round(ms)}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`
}

// What a character says it is doing, in plain words.
export function phrase(tool: string, input: Record<string, unknown>) {
  const text = (key: string) => (typeof input[key] === 'string' ? (input[key] as string) : '')
  const file = (key: string) => text(key).split(/[\\/]/).filter(Boolean).at(-1) ?? ''
  const short = (key: string) => oneLine(text(key), 50)
  switch (tool) {
    case 'Read': return `Reading ${file('file_path')}`
    case 'Edit': case 'MultiEdit': return `Editing ${file('file_path')}`
    case 'Write': return `Writing ${file('file_path')}`
    case 'NotebookEdit': return `Editing ${file('notebook_path')}`
    case 'Bash': case 'PowerShell': return `Running ${short('command')}`
    case 'Grep': return `Searching for "${short('pattern')}"`
    case 'Glob': return `Looking for ${short('pattern')}`
    case 'WebSearch': return `Searching the web for "${short('query')}"`
    case 'WebFetch': {
      try {
        return `Reading ${new URL(text('url')).host}`
      } catch {
        return 'Reading a web page'
      }
    }
    case 'Agent': case 'Task': return `Sending out a party member: ${short('description')}`
    case 'Skill': return `Studying the ${short('skill')} skill`
  }
  const mcp = tool.match(/^mcp__.+__(.+)$/)
  return `Using ${mcp?.[1] ? mcp[1].replace(/_/g, ' ') : tool}`
}

export const isPlanTool = (tool: string) => tool === 'TodoWrite' || tool.endsWith('__update_plan')

// Mirrors the task list tools: a full list, or advance / done / start on the current one.
export function applyPlan(steps: Step[], input: Record<string, unknown>): Step[] {
  const given = Array.isArray(input.items) ? input.items : Array.isArray(input.todos) ? input.todos : undefined
  const next: Step[] = given
    ? given.map(item => ({ content: oneLine(String(item?.content ?? '')), status: asStatus(item?.status) }))
    : steps.map(step => ({ ...step }))
  if (input.advance === true) {
    const current = next.findIndex(step => step.status === 'in_progress')
    if (current >= 0) (next[current] as Step).status = 'completed'
    const pending = next.findIndex(step => step.status === 'pending')
    if (pending >= 0) (next[pending] as Step).status = 'in_progress'
  }
  if (Array.isArray(input.done)) {
    for (const n of input.done) if (typeof n === 'number' && next[n - 1]) (next[n - 1] as Step).status = 'completed'
  }
  if (typeof input.start === 'number' && next[input.start - 1]) (next[input.start - 1] as Step).status = 'in_progress'
  return next
}

function asStatus(value: unknown): StepStatus {
  return value === 'completed' || value === 'in_progress' ? value : 'pending'
}

async function nameOf($: EngineInterface, agentId: string | undefined) {
  if (agentId === undefined) return 'Claude'
  return (await read($, party))[agentId]?.name ?? 'Party member'
}

async function showStatus($: EngineInterface) {
  const running = (await read($, calls)).filter(c => c.status === 'running')
  const last = running.at(-1)
  if (!last) return $.ui.status(undefined)
  const more = running.length > 1 ? ` (+${running.length - 1})` : ''
  $.ui.status(oneLine(`${await nameOf($, last.agentId)}: ${last.say}${more}`, 60))
}

type Actor = { id: string; name: string; type: string; pose: Pose; bubble: string; mine: Call[]; ms?: number }

function actors(list: Call[], q: Quest, members: Record<string, Member>): Actor[] {
  const mainCalls = list.filter(c => c.agentId === undefined && c.startedAt >= q.startedAt)
  const lead = mainCalls.findLast(c => c.status === 'running')
  const main: Actor = {
    id: MAIN,
    name: 'Claude',
    type: 'main',
    pose: q.isActive ? 'working' : q.text ? 'done' : 'idle',
    bubble: lead
      ? `${lead.say}…`
      : q.isActive
        ? 'Thinking…'
        : q.text
          ? 'Quest done. Waiting for orders.'
          : 'Waiting for orders.',
    mine: mainCalls,
  }
  const rest = Object.entries(members).map(([id, m]): Actor => {
    const mine = list.filter(c => c.agentId === id)
    const running = mine.findLast(c => c.status === 'running')
    const pose: Pose = m.status === 'working' ? 'working' : m.status
    const bubble = running
      ? `${running.say}…`
      : m.status === 'working'
        ? 'Thinking…'
        : m.report || (m.status === 'done' ? 'Task done.' : 'Could not finish.')
    // A running member shows no time: a clock read while drawing changes the tree on every scroll step.
    return { id, name: m.name, type: m.type, pose, bubble, mine, ms: m.endedAt === undefined ? undefined : m.endedAt - m.startedAt }
  })
  return [main, ...rest]
}

export function archive(q: Quest, members: Record<string, Member>, list: Call[]): PastQuest {
  return {
    text: q.text,
    steps: q.steps,
    startedAt: q.startedAt,
    actions: list.filter(c => c.agentId === undefined && c.startedAt >= q.startedAt).length,
    members: Object.entries(members).map(([id, m]) => ({
      name: m.name,
      type: m.type,
      status: m.status,
      report: m.report,
      actions: list.filter(c => c.agentId === id).length,
    })),
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const ran = await next(e)
    await $.command.register({ name: PANE, description: 'Show the live party and activity pane' })
    void $.ui.open({ id: PANE, title: TITLE, backgroundColor: BOARD.wood })
    const usage = await $.session.usage()
    await update($, limits, () => usage.rateLimits)
    await update($, context, () => fill(usage.context))

    return ran
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) await update($, limits, () => e.rateLimits)
    if (e.changed.includes('context')) await update($, context, () => fill(e.context))

    return next(e)
  })

  on('command.run', { command: PANE }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE, backgroundColor: BOARD.wood })

    return { text: 'Activity pane opened.' }
  })

  on('prompt.submit', ($, e, next) => {
    if (PERSON.has(e.origin.kind) && !e.command && !e.isMeta && e.text.trim()) nextQuest = oneLine(e.text, 120)

    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      const now = await $.clock.now()
      const text = nextQuest
      nextQuest = undefined
      if (text !== undefined) {
        const [old, members, list] = await Promise.all([read($, quest), read($, party), read($, calls)])
        if (old.text) await update($, history, past => [archive(old, members, list), ...past].slice(0, MAX_HISTORY))
        await update($, quest, () => ({ text, steps: [], startedAt: now, isActive: true }))
        await update($, party, members =>
          Object.fromEntries(Object.entries(members).filter(([, m]) => m.status === 'working')),
        )
      } else {
        await update($, quest, q => ({ ...q, isActive: true }))
      }
    }

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const now = await $.clock.now()
    if (e.agentId === undefined) {
      await update($, quest, q => ({
        ...q,
        isActive: false,
        steps: e.reason === 'answer' ? q.steps.map((s): Step => (s.status === 'in_progress' ? { ...s, status: 'completed' } : s)) : q.steps,
      }))
    } else {
      const id = e.agentId
      const failed = e.isAborted || e.reason !== 'answer'
      const report = oneLine(e.answer.split('\n').find(line => line.trim()) ?? '', 140)
      await update($, party, members => {
        const m = members[id]
        const status: Member['status'] = failed ? 'failed' : 'done'
        return m ? { ...members, [id]: { ...m, status, endedAt: now, report } } : members
      })
    }

    return next(e)
  })

  on('agent.spawn', async ($, e, next) => {
    const ran = await next(e)
    if (ran.deny === undefined && ran.agentId) {
      const id = ran.agentId
      const member: Member = {
        name: oneLine(e.description || e.subagentType, 40),
        type: e.subagentType,
        startedAt: await $.clock.now(),
        status: 'working',
      }
      await update($, party, members => ({ ...members, [id]: member }))
    }

    return ran
  })

  on('tool.call', async ($, e, next) => {
    const input = e as Record<string, unknown>
    if (isPlanTool(e.tool)) {
      const ran = await next(e)
      if (ran.deny === undefined && !ran.isError && e.agentId === undefined) {
        await update($, quest, q => ({ ...q, steps: applyPlan(q.steps, input) }))
      }
      return ran
    }

    const id = e.tool_use_id ?? `local-${nextId++}`
    const startedAt = await $.clock.now()
    const call: Call = {
      id,
      tool: e.tool,
      summary: summarize(input),
      say: phrase(e.tool, input),
      agentId: e.agentId,
      startedAt,
      status: 'running',
    }
    await update($, calls, list => [...list, call].slice(-MAX_CALLS))
    await showStatus($)

    const finish = async (status: 'ok' | 'error' | 'denied') => {
      const ms = (await $.clock.now()) - startedAt
      await update($, calls, list => list.map(one => (one.id === id ? { ...one, status, ms } : one)))
      await showStatus($)
    }

    try {
      const ran = await next(e)
      await finish(ran.deny !== undefined ? 'denied' : ran.isError ? 'error' : 'ok')
      return ran
    } catch (err) {
      await finish('error')
      throw err
    }
  })


  // Answered without next: the app's window stays put and the drawing moves instead.
  on('ui.scroll', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const by = Number.isFinite(e.by) ? e.by : 0
    const steps = Math.sign(by) * Math.max(1, Math.round(Math.abs(by) / 3))
    if (by !== 0) await update($, scrollTop, top => Math.min(Math.max(0, top + steps), blockCount - 1))

    return {}
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const els = $.ui.resolve(e)
    const { Box, Text, Button } = els
    const isTerminal = e.surface === 'terminal'
    const [list, q, members, past, usage, ctx, opened, top, nowMs] = await Promise.all([
      read($, calls),
      read($, quest),
      read($, party),
      read($, history),
      read($, limits),
      read($, context),
      read($, open),
      read($, scrollTop),
      $.clock.now(),
    ])
    // Whole minutes only, so the tree stays the same between scroll steps.
    const now = Math.floor(nowMs / 60_000) * 60_000
    const cast = actors(list, q, members)
    const toggle = (id: string) => () =>
      update($, open, ids => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]))

    // Parchment needs fixed ink; the terminal keeps its own background, so its theme colours.
    const C = isTerminal
      ? { ink: undefined, faded: 'subtle', title: 'claude', gold: 'warning' }
      : { ink: BOARD.ink, faded: BOARD.faded, title: BOARD.title, gold: BOARD.gold }
    const toneColor = (percent: number) => (isTerminal ? { normal: 'success', warning: 'warning', error: 'error' } : TONE)[tone(percent)]
    const POSE_TINT = { working: 'suggestion', done: 'success', failed: 'error', idle: 'subtle' } as const
    const GLYPH_TINT: Partial<Record<IconName, string>> = { ok: 'success', fail: 'error', deny: 'warning', run: 'suggestion', next: 'suggestion' }

    const icon = (name: IconName, size = 14) =>
      'Svg' in els ? (
        <els.Svg alt="" width={size} height={size} source={ICONS[name]} />
      ) : (
        <Text color={isTerminal ? (GLYPH_TINT[name] ?? 'subtle') : C.faded}>{ICON_GLYPHS[name]}</Text>
      )

    // A wooden chip: a plain Button draws no chrome, so the Text's own fill is the chip.
    const chip = (key: string, label: string, onPress: () => unknown) =>
      isTerminal ? (
        <Button key={key} label={label} variant="secondary" onPress={onPress} />
      ) : (
        <Button key={key} plain label={label} onPress={onPress}>
          <Text backgroundColor={BOARD.chip} color={BOARD.chipText} bold>{`    ${label}    `}</Text>
        </Button>
      )

    const heading = (key: string, name: IconName, label: string, color: string | undefined, right?: JSX.Element) => (
      <Box key={key} flexDirection="row" justifyContent="space-between" alignItems="center">
        <Box flexDirection="row" gap={1} alignItems="center">
          {icon(name, 18)}
          <Text color={color} bold>{label}</Text>
        </Box>
        {right ?? null}
      </Box>
    )

    const note = (key: string, ...body: (JSX.Element | false)[]) =>
      isTerminal ? (
        <Box key={key} flexDirection="column" gap={1}>{body}</Box>
      ) : (
        <Box key={key} flexDirection="column" backgroundColor={BOARD.paper} paddingX={2} paddingBottom={1} gap={1}>
          <Box flexDirection="row" justifyContent="center" paddingTop={1}>{icon('pin', 16)}</Box>
          {body}
        </Box>
      )

    // One ledger line: badge, what, detail cut to the line, and a figure on the right. `minWidth={0}`
    // lets the middle shrink below its text's width, so the cut happens instead of an overflow.
    const entry = (key: string, lead: JSX.Element, main: string, detail: string, right: string) => (
      <Box key={key} flexDirection="row" gap={1} alignItems="center">
        <Box flexShrink={0}>{lead}</Box>
        <Box flexGrow={1} flexShrink={1} minWidth={0}>
          <Text wrap="truncate-end">
            <Text color={C.ink} bold>{main}</Text>
            <Text color={C.faded}>{detail ? ` ${detail}` : ''}</Text>
          </Text>
        </Box>
        {right ? (
          <Box flexShrink={0}>
            <Text color={C.faded} wrap="truncate-end">{right}</Text>
          </Box>
        ) : null}
      </Box>
    )

    const ledger = (key: string, title: string, rows: (JSX.Element | false)[]) => (
      <Box key={key} flexDirection="column" backgroundColor={isTerminal ? undefined : BOARD.ledger} paddingX={1} paddingY={isTerminal ? 0 : 1}>
        <Text color={C.title} bold>{title}</Text>
        {rows}
      </Box>
    )

    const sign = (
      <Box key="sign" flexDirection="row" justifyContent="center">
        {'Svg' in els ? (
          <els.Svg alt="Quest board" width={240} height={40} source={SIGN} />
        ) : (
          <Text color={C.gold} bold>{'⚔ QUEST BOARD ⚔'}</Text>
        )}
      </Box>
    )

    const usageRows = WINDOWS.flatMap(w => {
      const limit = usage.find(l => l.kind === w.kind)
      return limit ? [{ ...w, limit }] : []
    })
    const ctxPercent = Math.round(clampPercent(ctx.percent ?? 0))
    const ctxFilled = Math.round((ctxPercent / 100) * 40)
    // Twice the notches of a usage gauge, which takes half the row, so the divisions match in width.
    const contextRow = (
      <Box key="context" flexDirection="column">
        <Box flexDirection="row" justifyContent="space-between" gap={1}>
          <Text color={C.ink} bold>Context</Text>
          <Text color={C.faded} wrap="truncate-end">
            {ctx.window > 0 ? `${tokens(ctx.tokens ?? 0)} / ${tokens(ctx.window)} tokens  ` : ''}
            <Text color={toneColor(ctxPercent)} bold>{ctx.percent === undefined ? '—' : `${ctxPercent}%`}</Text>
          </Text>
        </Box>
        {'Svg' in els ? (
          <els.Svg alt={`Context: ${ctxPercent}% used`} height={10} source={gauge(ctxPercent, TONE[tone(ctxPercent)], 40)} />
        ) : (
          <Text>
            <Text color={toneColor(ctxPercent)}>{'━'.repeat(ctxFilled)}</Text>
            <Text color={C.faded}>{'─'.repeat(40 - ctxFilled)}</Text>
          </Text>
        )}
      </Box>
    )
    const usageHidden = opened.includes(USAGE_HIDDEN)
    const usageChip = chip('usage', usageHidden ? 'Show' : 'Hide', toggle(USAGE_HIDDEN))
    const usageNote = usageHidden
      ? heading('usage-title', 'potion', 'PLAN USAGE', C.gold, usageChip)
      : note(
          'usage',
          heading('usage-title', 'potion', 'PLAN USAGE', C.title, usageChip),
          usageRows.length === 0 ? (
            <Text color={C.faded}>Limits appear after the next reply on a Claude subscription plan.</Text>
          ) : (
            <Box flexDirection="row" flexWrap="wrap" columnGap={4} rowGap={1}>
              {usageRows.map(({ kind, label, limit }) => {
                const percent = Math.round(clampPercent(limit.percentUsed))
                const filled = Math.round((percent / 100) * 20)
                return (
                  <Box key={kind} flexDirection="column" flexGrow={1} flexShrink={1} width="45%" minWidth={20}>
                    <Box flexDirection="row" justifyContent="space-between" gap={1}>
                      <Text color={C.ink} bold>{label}</Text>
                      <Text color={C.faded} wrap="truncate-end">
                        {`${resetText(limit.resetsAt, now)}  `}
                        <Text color={toneColor(percent)} bold>{`${percent}%`}</Text>
                      </Text>
                    </Box>
                    {'Svg' in els ? (
                      <els.Svg alt={`${label}: ${percent}% used`} height={10} source={gauge(percent, TONE[tone(percent)])} />
                    ) : (
                      <Text>
                        <Text color={toneColor(percent)}>{'━'.repeat(filled)}</Text>
                        <Text color={C.faded}>{'─'.repeat(20 - filled)}</Text>
                      </Text>
                    )}
                  </Box>
                )
              })}
            </Box>
          ),
          contextRow,
        )

    const questNote = note(
      'quest',
      heading('quest-title', 'quest', 'QUEST', C.title),
      ledger('quest-ledger', 'QUEST DETAILS', [
        <Text color={C.ink} bold>{q.text || 'No quest yet. Send a prompt.'}</Text>,
        q.steps.length > 0 && (
          <Box key="steps" flexDirection="column" paddingTop={1}>
            {q.steps.map((step, i) => (
              <Box key={`step-${i}`} flexDirection="row" gap={1} alignItems="center">
                <Box flexShrink={0}>{icon(STEP_ICON[step.status], 12)}</Box>
                <Text color={step.status === 'completed' ? C.faded : C.ink}>{step.content}</Text>
              </Box>
            ))}
          </Box>
        ),
      ]),
    )

    const logLedger = (a: Actor) => {
      const shown = a.mine.slice(-LOG_ROWS)
      const earlier = a.mine.length - shown.length
      return ledger(`log-${a.id}`, 'ACTION LOG', [
        ...(a.mine.length === 0 ? [<Text color={C.faded}>No actions yet.</Text>] : []),
        ...(earlier > 0 ? [<Text color={C.faded}>{`${earlier} earlier actions`}</Text>] : []),
        ...shown.map(c =>
          entry(c.id, icon(CALL_ICON[c.status], 12), c.tool, c.summary, c.ms === undefined ? '' : duration(c.ms)),
        ),
      ])
    }

    const card = (a: Actor) => {
      const role = roleOf(a.type)
      const isOpen = opened.includes(a.id)
      const stat = (name: IconName, text: string) => (
        <Box flexDirection="row" gap={1} alignItems="center">
          {icon(name, 12)}
          <Text color={C.faded}>{text}</Text>
        </Box>
      )
      const speech = isTerminal ? (
        <Text color={a.pose === 'failed' ? 'error' : undefined}>{`  “${a.bubble}”`}</Text>
      ) : (
        <Box flexDirection="row" alignItems="center">
          {'Svg' in els && <els.Svg alt="" width={10} height={14} source={TAIL} />}
          <Box flexShrink={1} minWidth={0} borderStyle="round" borderColor={BUBBLE.fill} backgroundColor={BUBBLE.fill} paddingX={1}>
            <Text color={a.pose === 'failed' ? BUBBLE.error : BUBBLE.text}>{a.bubble}</Text>
          </Box>
        </Box>
      )

      return note(
        `card-${a.id}`,
        <Box flexDirection="row" gap={1} alignItems="center">
          <Box flexDirection="column" alignItems="center" width={10} flexShrink={0}>
            {'Svg' in els ? (
              <els.Svg alt={`${TITLES[role]} ${a.name}, ${a.pose}`} width={51} height={54} source={sprite(role, a.pose)} />
            ) : (
              <Text color={POSE_TINT[a.pose]}>{GLYPHS[role]}</Text>
            )}
            <Text color={C.ink} bold>{a.name}</Text>
            <Text color={C.title} bold>{TITLES[role].toUpperCase()}</Text>
          </Box>
          <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0} gap={1}>
            {speech}
            <Box flexDirection="row" gap={2} alignItems="center">
              {stat('actions', `${a.mine.length} actions`)}
              {a.ms !== undefined && stat('time', duration(a.ms))}
            </Box>
          </Box>
        </Box>,
        isOpen && logLedger(a),
        <Box flexDirection="row" justifyContent="flex-end">
          {chip(`log-${a.id}`, isOpen ? 'Hide log' : 'Show log', toggle(a.id))}
        </Box>,
      )
    }

    const pastLedger = ledger(
      'past-ledger',
      'QUEST LOG',
      past.map((p, i) => {
        const stepsDone = p.steps.filter(s => s.status === 'completed').length
        const figure = `${p.steps.length ? `${stepsDone}/${p.steps.length} steps · ` : ''}${p.actions} actions`
        return (
          <Box key={`past-${i}`} flexDirection="column" paddingTop={i === 0 ? 0 : 1}>
            {entry(`past-${i}-quest`, icon('ok', 12), p.text, '', figure)}
            {p.members.map((m, j) => {
              const role = roleOf(m.type)
              const pose: Pose = m.status === 'working' ? 'idle' : m.status
              const lead =
                'Svg' in els ? (
                  <els.Svg alt={`${TITLES[role]} ${m.name}`} width={17} height={18} source={sprite(role, pose)} />
                ) : (
                  <Text color={POSE_TINT[pose]}>{GLYPHS[role]}</Text>
                )
              return (
                <Box key={`past-${i}-${j}`} paddingLeft={2}>
                  {entry(`past-${i}-${j}-row`, lead, m.name, m.report ?? '', `${m.actions} actions`)}
                </Box>
              )
            })}
          </Box>
        )
      }),
    )

    const historyOpen = opened.includes(HISTORY)
    const board = [
      sign,
      usageNote,
      questNote,
      heading('party-title', 'party', 'PARTY', C.gold),
      ...cast.map(card),
      ...(past.length > 0
        ? [
            heading(
              'past-title',
              'quest',
              `PAST QUESTS (${past.length})`,
              C.gold,
              chip(HISTORY, historyOpen ? 'Hide' : 'Show', toggle(HISTORY)),
            ),
            ...(historyOpen ? [note('past', pastLedger)] : []),
          ]
        : []),
    ]

    blockCount = board.length
    const start = Math.min(top, board.length - 1)
    const shown = board.slice(start)

    return (
      <Box flexDirection="column" gap={1} padding={1} backgroundColor={isTerminal ? undefined : BOARD.wood}>
        {start > 0 && (
          <Box key="above" flexDirection="row" justifyContent="center">
            <Text color={C.gold} bold>{`▲ ${start} more above`}</Text>
          </Box>
        )}
        {shown}
      </Box>
    )
  })
}
