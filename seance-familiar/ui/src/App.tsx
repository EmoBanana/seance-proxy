import { useAppApi, useNavBadge, useNotify } from '@kirocrew/app-sdk'
import { Badge, Btn, Card, CardTitle, EmptyState, Input, PageHeader } from '@kirocrew/app-sdk/ui'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { backend, describeError, type Backend, type Call, type Settings, type SettingsUpdate, type Status, type TestModelResult } from './api'
import { CSS } from './style'

const POLL_MS = 2000

const REASONS: Record<string, string> = {
  ollama_unreachable: 'The local model is not reachable. Pick the answer yourself.',
  model_failed: 'The local model did not answer. Pick the answer yourself.',
  invalid_reply: 'The local model gave no allowed answer. Pick the answer yourself.',
  paused: 'Held because your plugs are pulled.',
  send_failed: 'Sending failed. Try again.',
}

function ago(ms: number | null, now: number): string {
  if (!ms) return 'never'
  const s = Math.max(0, Math.round((now - ms) / 1000))
  if (s < 60) return `${s}s ago`
  const m = Math.round(s / 60)
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`
}

function clock(ms: number | null): string {
  if (!ms) return ''
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function Candle({ count }: { count: number }) {
  return (
    <span className="sf-candle" data-testid="candle" role="status" aria-label={`${count} waiting for you`}>
      <svg width="22" height="34" viewBox="0 0 22 34" aria-hidden="true">
        <ellipse className="sf-glow" cx="11" cy="9" rx="10" ry="9" fill="#f4d58d" opacity="0.5" />
        <path className="sf-flame" d="M11 1 C14 6 16 9 14.5 12.5 C13.6 14.6 12.4 15.5 11 15.5 C9.6 15.5 8.4 14.6 7.5 12.5 C6 9 8 6 11 1 Z" fill="#ffb547" />
        <path className="sf-flame" d="M11 6 C12.5 9 13 10.5 12.2 12.4 C11.8 13.3 11.4 13.6 11 13.6 C10.6 13.6 10.2 13.3 9.8 12.4 C9 10.5 9.5 9 11 6 Z" fill="#8bffcb" />
        <rect x="10.4" y="14.5" width="1.2" height="3" fill="#3a2619" />
        <rect x="6" y="17" width="10" height="16" rx="2" fill="#ede3cc" />
        <path d="M6 19 Q8 21 9 19" stroke="#d8ccb2" fill="none" />
      </svg>
      {count} waiting
    </span>
  )
}

function StatusRow({ status, now }: { status: Status | null; now: number }) {
  if (!status) return <div className="sf-row sf-note">Waking the familiar...</div>
  return (
    <div className="sf-row" data-testid="status-row">
      <span className="sf-pill" title={status.lastError ?? status.exchangeUrl}>
        <span className={`sf-lamp ${status.paused ? 'wait' : status.connected ? 'on' : 'off'}`} aria-hidden="true" />
        Séance Proxy <b>{status.paused ? 'plugs pulled' : status.connected ? 'connected' : 'not connected'}</b>
      </span>
      <span className="sf-pill" title={status.ollamaHost}>
        <span className={`sf-lamp ${status.ollamaReachable ? 'on' : 'off'}`} aria-hidden="true" />
        Local model <b>{status.model}</b> <small>{status.ollamaReachable ? 'reachable' : 'not reachable'}</small>
      </span>
      <span className="sf-pill">
        Last poll <b>{ago(status.lastPoll, now)}</b>
      </span>
      {status.lastError && !status.paused && <span className="sf-warn">{status.lastError}</span>}
    </div>
  )
}

function CallCard({ call, busy, onApprove, onDeny }: { call: Call; busy: boolean; onApprove: (value: string) => void; onDeny: () => void }) {
  const [choice, setChoice] = useState<string | null>(call.draft)
  useEffect(() => setChoice((c) => c ?? call.draft), [call.draft])
  const thinking = call.status === 'THINKING'
  const sending = call.status === 'SENDING' || busy
  const reason = call.reason ? REASONS[call.reason] : null
  return (
    <Card className={`sf-card ${call.askFirst ? 'ask' : ''}`} data-testid="pending-call">
      <div className="sf-card-head">
        <span>
          <span className="sf-from">{call.caller || 'Someone'}</span> <span className="sf-topic">· {call.topic}</span>
        </span>
        <span className="sf-meta">{call.askFirst ? 'asks first' : 'answers itself'} · {clock(call.queuedAt ?? call.seenAt)}</span>
      </div>
      <p className="sf-question">{call.question}</p>
      {thinking ? (
        <p className="sf-note">Reading your notes...</p>
      ) : (
        <>
          <div className="sf-label">{call.draft ? 'DRAFT ANSWER' : 'PICK THE ANSWER'}</div>
          <div className="sf-chips" role="group" aria-label="Allowed answers">
            {call.allowedAnswers.map((a) => (
              <button
                key={a}
                type="button"
                className="sf-chip"
                aria-pressed={choice === a}
                disabled={sending}
                onClick={() => setChoice(a)}
                data-testid={a === call.draft ? 'draft-chip' : undefined}
              >
                {a}
                {a === call.draft && <span className="sf-draft-tag">draft{call.confidence ? ` · ${call.confidence}` : ''}</span>}
              </button>
            ))}
          </div>
          {reason && <p className={call.reason === 'paused' ? 'sf-note' : 'sf-warn'}>{reason}</p>}
        </>
      )}
      <div className="sf-actions">
        <span className="sf-meta" style={{ marginRight: 'auto' }}>
          Bits left <b style={{ color: 'var(--sf-text)' }}>{call.bitsLeft || '?'}</b>
        </span>
        <Btn onClick={onDeny} disabled={sending}>
          Deny
        </Btn>
        <Btn primary busy={sending} disabled={thinking || sending || !choice} onClick={() => choice && onApprove(choice)}>
          Approve
        </Btn>
      </div>
    </Card>
  )
}

function decisionBadge(call: Call) {
  if (call.status === 'SENT') return <Badge variant="ok">{call.decision ?? 'SENT'}</Badge>
  if (call.status === 'DENIED') return <Badge variant="muted">DENIED</Badge>
  return <Badge variant="warn">{call.decision === 'NOT_QUEUED' ? 'GONE' : 'EXPIRED'}</Badge>
}

function Recent({ calls }: { calls: Call[] }) {
  return (
    <Card>
      <CardTitle>Recent calls</CardTitle>
      {calls.length === 0 ? (
        <p className="sf-note">Nothing answered yet.</p>
      ) : (
        <ul className="sf-recent" data-testid="recent">
          {calls.map((c) => (
            <li key={c.callId}>
              <span className="sf-meta">{clock(c.handledAt)}</span>
              <span className="sf-who" title={c.question}>
                {c.caller} · <span className="sf-topic">{c.topic}</span>
              </span>
              <span className="sf-value">{c.value ?? '—'}</span>
              {decisionBadge(c)}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function Plugs({ status, api, onChange }: { status: Status | null; api: Backend; onChange: (message: string, error?: boolean) => void }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const paused = !!status?.paused
  const jack = status?.jack ?? '@wenn'

  const pull = async () => {
    setBusy(true)
    try {
      const res = await api.pullPlugs()
      onChange(`Plugs pulled. ${res.closed.length} line${res.closed.length === 1 ? '' : 's'} closed.`)
    } catch (err) {
      onChange(describeError(err), true)
    } finally {
      setBusy(false)
      setConfirming(false)
    }
  }
  const resume = async () => {
    setBusy(true)
    try {
      await api.resume()
      onChange('Listening again.')
    } catch (err) {
      onChange(describeError(err), true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={`sf-plugs ${paused ? 'pulled' : ''}`} data-testid="plugs">
      <div>
        <div className="sf-plugs-title" id="sf-plugs-label">
          Pull my plugs
        </div>
        <div className="sf-note">
          {paused
            ? 'Every line into your jack is closed. Nothing is answered until you resume.'
            : confirming
              ? `Close every line into ${jack} and stop answering?`
              : `Closes every line into ${jack} at once.`}
        </div>
      </div>
      <div className="sf-actions">
        {confirming && !paused ? (
          <>
            <Btn onClick={() => setConfirming(false)} disabled={busy}>
              Cancel
            </Btn>
            <Btn danger busy={busy} onClick={pull}>
              Pull my plugs
            </Btn>
          </>
        ) : paused ? (
          <Btn primary busy={busy} onClick={resume}>
            Resume
          </Btn>
        ) : null}
        <button
          type="button"
          role="switch"
          className="sf-switch"
          aria-checked={paused}
          aria-labelledby="sf-plugs-label"
          disabled={busy || !status}
          onClick={() => (paused ? resume() : setConfirming(true))}
        />
      </div>
    </div>
  )
}

const FIELDS: { key: keyof SettingsUpdate; label: string; hint?: string; wide?: boolean; type?: string }[] = [
  { key: 'exchangeUrl', label: 'Séance Proxy URL', wide: true },
  { key: 'jack', label: 'Jack' },
  { key: 'pollSeconds', label: 'Poll every (seconds)', type: 'number' },
  { key: 'notesDir', label: 'Notes folder', hint: 'Read only by the local model on this Mac.', wide: true },
  { key: 'ollamaHost', label: 'Ollama host' },
  { key: 'ollamaModel', label: 'Model' },
]

function SettingsCard({ api, onSaved }: { api: Backend; onSaved: () => void }) {
  const [saved, setSaved] = useState<Settings | null>(null)
  const [form, setForm] = useState<Record<string, string>>({})
  const [token, setToken] = useState('')
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [test, setTest] = useState<TestModelResult | null>(null)
  const [testing, setTesting] = useState(false)

  const load = useCallback(async () => {
    try {
      const cfg = await api.config()
      setSaved(cfg)
      setForm(Object.fromEntries(FIELDS.map((f) => [f.key, String(cfg[f.key as keyof Settings] ?? '')])))
    } catch (err) {
      setMessage({ text: describeError(err), error: true })
    }
  }, [api])
  useEffect(() => {
    void load()
  }, [load])

  const changes = useMemo(() => {
    const out: SettingsUpdate = {}
    if (!saved) return out
    for (const f of FIELDS) {
      const value = form[f.key] ?? ''
      if (value !== String(saved[f.key as keyof Settings] ?? '')) {
        ;(out as Record<string, unknown>)[f.key] = f.type === 'number' ? Number(value) : value
      }
    }
    if (token.trim()) out.familiarToken = token.trim()
    return out
  }, [form, saved, token])
  const dirty = Object.keys(changes).length > 0

  const save = async () => {
    setBusy(true)
    setMessage(null)
    try {
      const cfg = await api.saveConfig(changes)
      setSaved(cfg)
      setForm(Object.fromEntries(FIELDS.map((f) => [f.key, String(cfg[f.key as keyof Settings] ?? '')])))
      setToken('')
      setMessage({ text: 'Saved.' })
      onSaved()
    } catch (err) {
      setMessage({ text: describeError(err), error: true })
    } finally {
      setBusy(false)
    }
  }

  const runTest = async () => {
    setTesting(true)
    setTest(null)
    try {
      setTest(await api.testModel())
    } catch (err) {
      setTest({ ok: false, model: null, reason: describeError(err), ms: 0 })
    } finally {
      setTesting(false)
    }
  }

  return (
    <Card>
      <CardTitle>Settings</CardTitle>
      <div className="sf-form">
        {FIELDS.map((f) => (
          <div key={f.key} className={`sf-field ${f.wide ? 'wide' : ''}`}>
            <label htmlFor={`sf-${f.key}`}>{f.label}</label>
            <Input
              id={`sf-${f.key}`}
              type={f.type ?? 'text'}
              value={form[f.key] ?? ''}
              onChange={(e) => setForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
              autoComplete="off"
              spellCheck={false}
            />
            {f.hint && <span className="sf-hint">{f.hint}</span>}
          </div>
        ))}
        <div className="sf-field wide">
          <label htmlFor="sf-token">Familiar token</label>
          <Input
            id="sf-token"
            type="password"
            value={token}
            placeholder={saved?.tokenSet ? 'Saved · type to replace' : 'Not set'}
            onChange={(e) => setToken(e.target.value)}
            autoComplete="new-password"
          />
          <span className="sf-hint">Must equal FAMILIAR_TOKEN_WENN in Séance Proxy's .env. Never shown again.</span>
        </div>
      </div>
      <div className="sf-actions" style={{ marginTop: 12 }}>
        {message && <span className={message.error ? 'sf-warn' : 'sf-note'} style={{ marginRight: 'auto' }}>{message.text}</span>}
        {test && (
          <span className={test.ok ? 'sf-note' : 'sf-warn'} data-testid="test-result" style={{ marginRight: message ? 0 : 'auto' }}>
            {test.ok ? `${test.model} answered ${test.answer} in ${(test.ms / 1000).toFixed(1)} s` : `Test failed: ${REASONS[test.reason ?? ''] ?? test.reason}`}
          </span>
        )}
        <Btn busy={testing} onClick={runTest}>
          Test model
        </Btn>
        <Btn primary busy={busy} disabled={!dirty || busy} onClick={save}>
          Save
        </Btn>
      </div>
    </Card>
  )
}

export default function SeanceFamiliar() {
  const sdkApi = useAppApi()
  const api = useMemo(() => backend(sdkApi), [sdkApi])
  const notify = useNotify()
  const setBadge = useNavBadge()
  const [status, setStatus] = useState<Status | null>(null)
  const [pending, setPending] = useState<Call[]>([])
  const [recent, setRecent] = useState<Call[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set())
  const [now, setNow] = useState(() => Date.now())
  const known = useRef<Set<string> | null>(null)
  const inFlight = useRef(false)

  const refresh = useCallback(async () => {
    if (inFlight.current) return
    inFlight.current = true
    try {
      const [s, c] = await Promise.all([api.status(), api.calls()])
      setStatus(s)
      setPending(c.pending)
      setRecent(c.recent)
      setError(null)
      const ids = new Set(c.pending.map((p) => p.callId))
      if (known.current) {
        for (const p of c.pending) {
          if (!known.current.has(p.callId)) notify(`${p.caller || 'Someone'} is calling ${s.jack} about ${p.topic}`, { type: 'info' })
        }
        for (const id of ids) known.current.add(id)
      } else {
        known.current = ids // calls already waiting when the page opened are not toasted again
      }
    } catch (err) {
      setError(describeError(err))
    } finally {
      inFlight.current = false
      setNow(Date.now())
    }
  }, [api, notify])

  useEffect(() => {
    void refresh()
    const timer = setInterval(() => void refresh(), POLL_MS)
    return () => clearInterval(timer)
  }, [refresh])

  const waiting = pending.length
  useEffect(() => setBadge(waiting), [waiting, setBadge])

  const act = async (id: string, run: () => Promise<unknown>, done: string) => {
    setBusyIds((prev) => new Set(prev).add(id))
    try {
      await run()
      notify(done, { type: 'success' })
    } catch (err) {
      notify(describeError(err), { type: 'error' })
    } finally {
      setBusyIds((prev) => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
      void refresh()
    }
  }

  const jack = status?.jack ?? '@wenn'
  return (
    <div className="sf-root">
      <style>{CSS}</style>
      <PageHeader
        title={`Séance Familiar · ${jack}`}
        subtitle="Your notes stay on this Mac. One allowed answer per call leaves."
        actions={waiting > 0 ? <Candle count={waiting} /> : undefined}
      />
      <div className="sf-body">
        <StatusRow status={status} now={now} />
        {error && (
          <div className="sf-error" role="alert">
            {error}
          </div>
        )}
        <Plugs
          status={status}
          api={api}
          onChange={(message, isError) => {
            notify(message, { type: isError ? 'error' : 'success' })
            void refresh()
          }}
        />
        <h2 className="sf-section-title">WAITING FOR YOU</h2>
        {waiting === 0 ? (
          <EmptyState icon="🕯️" title="No one is calling" subtitle={`Calls to ${jack} appear here.`} />
        ) : (
          <div className="sf-cards">
            {pending.map((call) => (
              <CallCard
                key={call.callId}
                call={call}
                busy={busyIds.has(call.callId)}
                onApprove={(value) => act(call.callId, () => api.approve(call.callId, value), `Sent ${value} to ${call.caller || 'the caller'}.`)}
                onDeny={() => act(call.callId, () => api.deny(call.callId), 'Denied. Nothing was sent.')}
              />
            ))}
          </div>
        )}
        <div className="sf-grid">
          <Recent calls={recent} />
          <SettingsCard api={api} onSaved={() => void refresh()} />
        </div>
      </div>
    </div>
  )
}
