// Local harness: renders the Familiar page in a minimal Crew-like shell with the SDK mocked.
// `npm --prefix ui run harness`, then open the printed URL. Add `?ring=1` to see a toast for a new call.
import { createRoot } from 'react-dom/client'
import App from '../src/App'
import { ringAgain, useHarnessChrome } from './sdk-mock'

function Shell() {
  const { badge, toasts } = useHarnessChrome()
  return (
    <div style={{ display: 'flex', height: '100vh', background: '#0c0a09', fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif' }}>
      <nav style={{ width: 200, background: '#110b08', borderRight: '1px solid #3a2619', padding: '18px 12px', color: '#b5a88e', fontSize: 13, flex: 'none' }}>
        <div style={{ color: '#ede3cc', fontWeight: 700, marginBottom: 18 }}>Kiro Crew</div>
        <div style={{ padding: '8px 10px' }}>Chat</div>
        <div style={{ padding: '8px 10px' }}>Schedule</div>
        <div style={{ fontSize: 11, letterSpacing: '.18em', margin: '16px 10px 6px' }}>APPS</div>
        <div style={{ padding: '8px 10px', borderRadius: 8, background: '#2b1b12', color: '#f4d58d', display: 'flex', justifyContent: 'space-between' }}>
          Séance Familiar
          {badge > 0 && (
            <span data-testid="nav-badge" style={{ background: '#ffb547', color: '#0c0a09', borderRadius: 999, minWidth: 18, height: 18, fontSize: 11, fontWeight: 700, display: 'grid', placeItems: 'center' }}>
              {badge}
            </span>
          )}
        </div>
      </nav>
      <main style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <App />
      </main>
      <div style={{ position: 'fixed', right: 16, bottom: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {toasts.map((t) => (
          <div key={t.id} role="status" style={{ background: '#2a1a11', border: '1px solid #6b4a2b', color: '#ede3cc', borderRadius: 10, padding: '8px 12px', fontSize: 13 }}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  )
}

if (new URLSearchParams(location.search).has('ring')) setTimeout(ringAgain, 2500)
createRoot(document.getElementById('root')!).render(<Shell />)
