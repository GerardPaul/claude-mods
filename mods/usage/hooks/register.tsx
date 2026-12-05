import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Limit } from '../types'

const COMMAND = 'usage-toggle'
const HIDDEN_KEY = 'isHidden'

// Change the tag when Limit's fields change: it declines what an earlier version stored.
const limits = atom({ plugin: 'usage', key: 'limits' } as const, [], { shape: 'limits-1' })
const isHidden = atom({ plugin: 'usage', key: 'isHidden' } as const, false)

const WINDOWS = [
  { kind: 'five_hour', label: '5-hour Limit' },
  { kind: 'seven_day', label: 'Weekly Limit' },
] as const

// Theme keys for terminal text, hex for the SVG bars elsewhere.
const TONES = {
  normal: { key: 'suggestion', hex: '#3b82f6' },
  warning: { key: 'warning', hex: '#f59e0b' },
  error: { key: 'error', hex: '#ef4444' },
} as const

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

function barSvg(percent: number, hex: string) {
  const p = Math.min(100, Math.max(0, percent))
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="4" viewBox="0 0 100 4" preserveAspectRatio="none">' +
    '<rect width="100" height="4" rx="2" fill="#8882"/>' +
    `<rect width="${p}" height="4" rx="2" fill="${hex}"/>` +
    '</svg>'
  )
}

async function toggle($: EngineInterface) {
  let hidden = false
  await update($, isHidden, v => (hidden = !v))
  await $.store.set(HIDDEN_KEY, hidden)
  return hidden
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const ran = await next(e)
    await $.command.register({ name: COMMAND, description: 'Show or hide plan usage above the prompt' })
    const usage = await $.session.usage()
    const stored = await $.store.get(HIDDEN_KEY)
    await update($, limits, () => usage.rateLimits)
    await update($, isHidden, () => stored === true)

    return ran
  })

  on('command.run', { command: COMMAND }, async $ => {
    const hidden = await toggle($)

    return { text: hidden ? 'Plan usage hidden.' : 'Plan usage shown.' }
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) {
      await update($, limits, () => e.rateLimits)
    }

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)

    const els = $.ui.resolve(e)
    const { Box, Text, Button } = els
    const onToggle = () => toggle($)

    if (await read($, isHidden)) {
      return (
        <Box flexDirection="row" justifyContent="flex-end">
          <Button key="toggle" label="Show usage" variant="secondary" onPress={onToggle} />
        </Box>
      )
    }

    const list = await read($, limits)
    const nowMs = await $.clock.now()
    const isTerminal = e.surface === 'terminal'
    const rows = WINDOWS.flatMap(w => {
      const limit = list.find(l => l.kind === w.kind)
      return limit ? [{ ...w, limit }] : []
    })

    const header = (
      <Box flexDirection="row" justifyContent="space-between" alignItems="center">
        <Text dimColor>Plan usage limits</Text>
        <Button key="toggle" label="Hide" variant="secondary" onPress={onToggle} />
      </Box>
    )

    if (rows.length === 0) {
      return (
        <Box flexDirection="column">
          {header}
          <Text dimColor>Limits appear after the next reply on a Claude subscription plan.</Text>
        </Box>
      )
    }

    if (isTerminal) {
      const barCells = Math.max(6, Math.min(20, Math.floor((e.props.bodyColumns - 100) / 2)))
      return (
        <Box flexDirection="column">
          {header}
          <Box flexDirection="row" flexWrap="wrap" columnGap={4}>
          {rows.map(({ kind, label, limit }) => {
            const p = Math.min(100, Math.max(0, limit.percentUsed))
            const filled = Math.round((p / 100) * barCells)
            const color = TONES[tone(limit.percentUsed)].key
            return (
              <Text key={kind}>
                <Text>{`${label} `}</Text>
                <Text color={color}>{'━'.repeat(filled)}</Text>
                <Text dimColor>{'─'.repeat(barCells - filled)}</Text>
                <Text dimColor>{` ${String(Math.round(limit.percentUsed)).padStart(3)}%  ${resetText(limit.resetsAt, nowMs)}`}</Text>
              </Text>
            )
          })}
          </Box>
        </Box>
      )
    }

    return (
      <Box flexDirection="column" gap={1} borderStyle="round" borderColor="subtle" paddingX={1}>
        {header}
        <Box flexDirection="row" columnGap={3}>
        {rows.map(({ kind, label, limit }) => {
          const t = tone(limit.percentUsed)
          return (
            <Box key={kind} flexDirection="column" width="50%" flexGrow={1} flexShrink={1}>
              <Box flexDirection="row" justifyContent="space-between">
                <Text>{label}</Text>
                <Text dimColor>
                  {`${resetText(limit.resetsAt, nowMs)}   `}
                  <Text color={t === 'normal' ? undefined : TONES[t].key} dimColor={t === 'normal'}>
                    {`${Math.round(limit.percentUsed)}%`}
                  </Text>
                </Text>
              </Box>
              {'Svg' in els && (
                <els.Svg alt={`${label}: ${Math.round(limit.percentUsed)}% used`} height={4} source={barSvg(limit.percentUsed, TONES[t].hex)} />
              )}
            </Box>
          )
        })}
        </Box>
      </Box>
    )
  })
}
