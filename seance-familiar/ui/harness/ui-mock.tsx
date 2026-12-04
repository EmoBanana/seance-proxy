// Stand-ins for @kirocrew/app-sdk/ui, for the local harness only. Crew provides the real ones.
import * as React from 'react'

const card: React.CSSProperties = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 14, padding: '14px 16px' }

export function Card({ className = '', style, ...rest }: React.ComponentPropsWithoutRef<'div'>) {
  return <div className={className} style={{ ...card, ...style }} {...rest} />
}

export function CardTitle({ style, ...rest }: React.ComponentPropsWithoutRef<'h3'>) {
  return <h3 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 600, color: 'var(--text)', ...style }} {...rest} />
}

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { danger?: boolean; primary?: boolean; busy?: boolean }

export const Btn = React.forwardRef<HTMLButtonElement, BtnProps>(function Btn({ danger, primary, busy, disabled, style, children, ...rest }, ref) {
  const look: React.CSSProperties = primary
    ? { background: 'var(--accent)', color: 'var(--accent-fg)', border: '1px solid var(--accent)' }
    : danger
      ? { background: 'transparent', color: '#ff8a95', border: '1px solid var(--danger)' }
      : { background: 'transparent', color: 'var(--text)', border: '1px solid var(--border)' }
  return (
    <button
      ref={ref}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      style={{ minHeight: 34, padding: '0 14px', borderRadius: 8, fontWeight: 600, fontSize: 13, cursor: 'pointer', opacity: disabled ? 0.5 : 1, ...look, ...style }}
      {...rest}
    >
      {busy ? '...' : children}
    </button>
  )
})

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input({ style, ...rest }, ref) {
  return (
    <input
      ref={ref}
      style={{ minHeight: 34, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', padding: '0 10px', fontSize: 13, ...style }}
      {...rest}
    />
  )
})

const BADGE: Record<string, React.CSSProperties> = {
  ok: { background: 'rgba(139,255,203,.14)', color: '#8bffcb' },
  err: { background: 'rgba(255,90,106,.14)', color: '#ff8a95' },
  warn: { background: 'rgba(255,181,71,.14)', color: '#ffb547' },
  aim: { background: 'rgba(216,179,106,.14)', color: '#d8b36a' },
  muted: { background: 'rgba(181,168,142,.12)', color: '#b5a88e' },
}

export function Badge({ variant, children, style, ...rest }: { variant: keyof typeof BADGE; children: React.ReactNode } & React.ComponentPropsWithoutRef<'span'>) {
  return (
    <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 999, ...BADGE[variant], ...style }} {...rest}>
      {children}
    </span>
  )
}

export function EmptyState({ icon, title, subtitle, action }: { icon: React.ReactNode; title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <div style={{ ...card, textAlign: 'center', padding: 28 }}>
      <div style={{ fontSize: 26 }}>{icon}</div>
      <div style={{ color: 'var(--text)', fontWeight: 600, marginTop: 6 }}>{title}</div>
      {subtitle && <div style={{ color: 'var(--muted)', fontSize: 13 }}>{subtitle}</div>}
      {action}
    </div>
  )
}

export function PageHeader({ title, subtitle, actions }: { title: React.ReactNode; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '22px 24px 14px', gap: 12 }}>
      <div>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: 'var(--text)' }}>{title}</h1>
        {subtitle && <p style={{ margin: '4px 0 0', color: 'var(--muted)', fontSize: 13 }}>{subtitle}</p>}
      </div>
      {actions}
    </div>
  )
}

export const Toggle = React.forwardRef<HTMLButtonElement, { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label?: string }>(function Toggle({ checked, onChange, disabled, label }, ref) {
  return <button ref={ref} role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)} />
})
