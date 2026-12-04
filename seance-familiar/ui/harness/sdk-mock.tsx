// Stand-in for @kirocrew/app-sdk, for the local harness only: an in-memory familiar backend,
// a toast list for useNotify and a sidebar badge for useNavBadge. No network.
import * as React from 'react'
import type { Call, Settings, Status } from '../src/api'

const MIN = 60_000
const now = Date.now()

const call = (c: Partial<Call>): Call => ({
  callId: 'call',
  caller: '',
  topic: '',
  question: '',
  allowedAnswers: [],
  askFirst: true,
  bitsLeft: '',
  queuedAt: now,
  expiresAt: now + 3 * MIN,
  status: 'PENDING',
  draft: null,
  confidence: null,
  model: 'gemma4:26b',
  value: null,
  decision: null,
  reason: null,
  handledAt: null,
  bitsCharged: null,
  seenAt: now,
  ...c,
})

const state = {
  status: {
    connected: true,
    lastPoll: now - 1000,
    lastError: null,
    paused: false,
    jack: '@wenn',
    exchangeUrl: 'http://localhost:3000',
    tokenSet: true,
    model: 'gemma4:26b',
    fallbackModel: 'gemma4:12b',
    ollamaHost: 'http://127.0.0.1:11434',
    ollamaReachable: true,
  } as Status,
  config: {
    exchangeUrl: 'http://localhost:3000',
    jack: '@wenn',
    notesDir: '~/Notes/work',
    ollamaHost: 'http://127.0.0.1:11434',
    ollamaModel: 'gemma4:26b',
    pollSeconds: 2,
    tokenSet: true,
    fallbackModel: 'gemma4:12b',
  } as Settings,
  pending: [
    call({
      callId: 'call-ana-1',
      caller: 'Ana',
      topic: 'release_status',
      question: 'Is the Client X 4.2 release on track?',
      allowedAnswers: ['ON_TRACK', 'AT_RISK', 'LATE', 'NEEDS_REVIEW'],
      bitsLeft: '2.4 of 8',
      queuedAt: now - 40_000,
      draft: 'AT_RISK',
      confidence: 'high',
    }),
  ] as Call[],
  recent: [
    call({ callId: 'r1', caller: 'Ben', topic: 'availability', question: 'Is Wenn free Thursday morning?', status: 'SENT', value: 'BUSY', decision: 'DELIVERED', handledAt: now - 18 * MIN }),
    call({ callId: 'r2', caller: 'Ana', topic: 'release_status', question: 'Will 4.2 ship before 12 Dec?', status: 'DENIED', decision: 'DENIED_BY_OWNER', handledAt: now - 52 * MIN }),
    call({ callId: 'r3', caller: 'Chen', topic: 'onboarding_status', question: 'Is the onboarding redesign on track?', status: 'SENT', value: 'ON_TRACK', decision: 'DELIVERED', handledAt: now - 96 * MIN }),
  ] as Call[],
}

const listeners = new Set<() => void>()
const toasts: { id: number; text: string; type: string }[] = []
let badge = 0
const emit = () => listeners.forEach((l) => l())

function route(method: string, path: string, body: unknown): unknown {
  const p = path.replace('/apps/seance-familiar/api', '')
  state.status.lastPoll = Date.now() - 800
  if (method === 'GET' && p === '/status') return { ...state.status }
  if (method === 'GET' && p === '/calls') return { pending: [...state.pending], recent: [...state.recent] }
  if (method === 'GET' && p === '/config') return { ...state.config }
  if (method === 'PUT' && p === '/config') return Object.assign(state.config, body, { familiarToken: undefined, tokenSet: true })
  if (method === 'POST' && p === '/pull-plugs') {
    state.status.paused = true
    return { paused: true, closed: ['line-ana-wenn', 'line-ben-wenn'] }
  }
  if (method === 'POST' && p === '/resume') {
    state.status.paused = false
    return { paused: false }
  }
  if (method === 'POST' && p === '/test-model') return { ok: true, model: 'gemma4:26b', answer: 'AWAKE', ms: 1840 }
  const m = p.match(/^\/calls\/([^/]+)\/(approve|deny)$/)
  if (method === 'POST' && m) {
    const i = state.pending.findIndex((c) => c.callId === decodeURIComponent(m[1] ?? ''))
    const [c] = state.pending.splice(i, 1)
    if (!c) throw Object.assign(new Error('No such call.'), { status: 404 })
    const done: Call =
      m[2] === 'approve'
        ? { ...c, status: 'SENT', value: (body as { value: string }).value, decision: 'DELIVERED', handledAt: Date.now() }
        : { ...c, status: 'DENIED', decision: 'DENIED_BY_OWNER', handledAt: Date.now() }
    state.recent.unshift(done)
    return { call: done }
  }
  throw Object.assign(new Error(`No route ${method} ${p}`), { status: 404 })
}

const api = {
  get: async <T,>(path: string) => route('GET', path, null) as T,
  post: async <T,>(path: string, body?: unknown) => route('POST', path, body) as T,
  put: async <T,>(path: string, body?: unknown) => route('PUT', path, body) as T,
  patch: async <T,>(path: string, body?: unknown) => route('PATCH', path, body) as T,
  del: async <T,>(path: string) => route('DELETE', path, null) as T,
}

export const useAppApi = () => api
export const useAppInfo = () => ({ name: 'seance-familiar', version: '0.1.0', permissions: { api: ['/api/status', '/apps/seance-familiar/api'], events: ['notification'] } })
export const useAppEvents = () => undefined
export const useNotify = () =>
  React.useCallback((text: string, opts?: { type?: string }) => {
    toasts.push({ id: Date.now() + Math.random(), text, type: opts?.type ?? 'info' })
    emit()
  }, [])
export const useNavBadge = () =>
  React.useCallback((count: number) => {
    badge = count
    emit()
  }, [])

/** Harness chrome: read the badge and toasts the page set. */
export function useHarnessChrome() {
  const [, force] = React.useReducer((x: number) => x + 1, 0)
  React.useEffect(() => {
    listeners.add(force)
    return () => void listeners.delete(force)
  }, [])
  return { badge, toasts: toasts.slice(-3) }
}

/** Ring the familiar once more, so the toast shows (harness only). */
export function ringAgain() {
  state.pending.push(
    call({
      callId: `call-ben-${state.pending.length + 1}`,
      caller: 'Ben',
      topic: 'availability',
      question: 'Can Wenn join a workshop Thursday at 10?',
      allowedAnswers: ['YES', 'NO', 'NEEDS_REVIEW'],
      bitsLeft: '5 of 6',
      draft: 'NO',
      confidence: 'medium',
      queuedAt: Date.now(),
    }),
  )
}
