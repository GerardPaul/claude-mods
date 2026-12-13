export type Call = {
  id: string
  tool: string
  summary: string
  say: string
  agentId?: string
  startedAt: number
  ms?: number
  status: 'running' | 'ok' | 'error' | 'denied'
}

export type StepStatus = 'pending' | 'in_progress' | 'completed'
export type Step = { content: string; status: StepStatus }

export type Quest = { text: string; steps: Step[]; startedAt: number; isActive: boolean }

export type Member = {
  name: string
  type: string
  startedAt: number
  endedAt?: number
  status: 'working' | 'done' | 'failed'
  report?: string
}

export type ContextFill = { tokens?: number; window: number; percent?: number }

export type Limit = { kind: string; percentUsed: number; resetsAt?: string }

export type PastQuest = {
  text: string
  steps: Step[]
  startedAt: number
  actions: number
  members: { name: string; type: string; status: Member['status']; report?: string; actions: number }[]
}

declare module 'claude-code' {
  interface PluginState {
    activity: {
      calls: Shaped<Call[]>
      quest: Shaped<Quest>
      party: Shaped<Record<string, Member>>
      history: Shaped<PastQuest[]>
      limits: Shaped<Limit[]>
      context: Shaped<ContextFill>
      open: string[]
      scrollTop: number
    }
  }
}
