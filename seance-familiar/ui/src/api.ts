import type { AppApi } from '@kirocrew/app-sdk'

/** The gateway reverse-proxies this prefix to the app's backend (forwarded as /api/<route>). */
export const BACKEND = '/apps/seance-familiar/api'

export type CallStatus = 'THINKING' | 'PENDING' | 'NEEDS_YOU' | 'SENDING' | 'SENT' | 'DENIED' | 'EXPIRED'

export interface Call {
  callId: string
  caller: string
  topic: string
  question: string
  allowedAnswers: string[]
  askFirst: boolean
  bitsLeft: string
  queuedAt: number | null
  expiresAt: number | null
  status: CallStatus
  draft: string | null
  confidence: 'high' | 'medium' | 'low' | null
  model: string | null
  value: string | null
  decision: string | null
  reason: string | null
  handledAt: number | null
  /** What the exchange charged for the answer sent. */
  bitsCharged: string | null
  seenAt: number
}

export interface Status {
  connected: boolean
  lastPoll: number | null
  lastError: string | null
  paused: boolean
  jack: string
  exchangeUrl: string
  tokenSet: boolean
  model: string
  fallbackModel: string
  ollamaHost: string
  ollamaReachable: boolean
}

export interface Settings {
  exchangeUrl: string
  jack: string
  notesDir: string
  ollamaHost: string
  ollamaModel: string
  pollSeconds: number
  tokenSet: boolean
  fallbackModel: string
}

export type SettingsUpdate = Partial<Omit<Settings, 'tokenSet' | 'fallbackModel'>> & { familiarToken?: string }

export interface TestModelResult {
  ok: boolean
  model: string | null
  answer?: string
  reason?: string
  ms: number
}

export function backend(api: AppApi) {
  return {
    status: () => api.get<Status>(`${BACKEND}/status`),
    calls: () => api.get<{ pending: Call[]; recent: Call[] }>(`${BACKEND}/calls`),
    approve: (id: string, value: string) => api.post<{ call: Call }>(`${BACKEND}/calls/${encodeURIComponent(id)}/approve`, { value }),
    deny: (id: string) => api.post<{ call: Call }>(`${BACKEND}/calls/${encodeURIComponent(id)}/deny`, {}),
    pullPlugs: () => api.post<{ paused: boolean; closed: string[] }>(`${BACKEND}/pull-plugs`, {}),
    resume: () => api.post<{ paused: boolean }>(`${BACKEND}/resume`, {}),
    config: () => api.get<Settings>(`${BACKEND}/config`),
    saveConfig: (update: SettingsUpdate) => api.put<Settings>(`${BACKEND}/config`, update),
    testModel: () => api.post<TestModelResult>(`${BACKEND}/test-model`, {}),
  }
}

export type Backend = ReturnType<typeof backend>

/** A short, plain sentence for a failed request. */
export function describeError(err: unknown): string {
  const e = err as { name?: string; status?: number; body?: string; message?: string }
  if (e?.name === 'AppApiPermissionError' || /not permitted to access/.test(e?.message ?? '')) {
    return `Crew blocked this page from reaching its backend. Add "${BACKEND}" to permissions.api in app.json.`
  }
  if (typeof e?.body === 'string') {
    try {
      const parsed = JSON.parse(e.body) as { message?: string }
      if (parsed.message) return parsed.message
    } catch {
      /* not JSON */
    }
  }
  if (e?.status === 502 || e?.status === 503) return 'The familiar backend is not running.'
  return e?.message || 'Something went wrong.'
}
