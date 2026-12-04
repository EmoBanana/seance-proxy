// Scoped styles, injected with one <style> element so the bundle stays a single index.mjs.
// Dark, ecto-teal and brass, matching Séance Proxy. The custom properties also re-theme the
// SDK components rendered inside .sf-root.

export const CSS = `
.sf-root {
  --sf-bg: #0c0a09;
  --sf-card: #1b110b;
  --sf-raised: #2a1a11;
  --sf-line: #3a2619;
  --sf-line-strong: #4a3121;
  --sf-text: #ede3cc;
  --sf-body: #d8ccb2;
  --sf-muted: #b5a88e;
  --sf-ecto: #8bffcb;
  --sf-brass: #d8b36a;
  --sf-gilt: #f4d58d;
  --sf-amber: #ffb547;
  --sf-red: #ff5a6a;
  --sf-red-text: #ff8a95;
  --bg: var(--sf-bg);
  --card: var(--sf-card);
  --border: var(--sf-line);
  --text: var(--sf-text);
  --muted: var(--sf-muted);
  --accent: var(--sf-ecto);
  --accent-fg: var(--sf-bg);
  --accent-subtle: rgba(139, 255, 203, 0.12);
  --danger: var(--sf-red);
  --danger-subtle: rgba(255, 90, 106, 0.14);
  --ok: var(--sf-ecto);
  color-scheme: dark;
  background: radial-gradient(1200px 500px at 10% -10%, rgba(139, 255, 203, 0.06), transparent 60%), var(--sf-bg);
  color: var(--sf-body);
  min-height: 100%;
  display: flex;
  flex-direction: column;
  font-size: 14px;
}
.sf-body { padding: 0 24px 32px; display: flex; flex-direction: column; gap: 14px; overflow-y: auto; flex: 1; min-height: 0; }
.sf-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.sf-pill {
  display: inline-flex; align-items: center; gap: 8px; min-height: 30px; padding: 4px 12px;
  border: 1px solid var(--sf-line-strong); border-radius: 999px; background: var(--sf-card); color: var(--sf-body); font-size: 13px;
}
.sf-pill b { color: var(--sf-text); font-weight: 600; }
.sf-pill small { color: var(--sf-muted); font-size: 12px; }
.sf-lamp { width: 8px; height: 8px; border-radius: 50%; background: #5a4635; flex: none; }
.sf-lamp.on { background: var(--sf-ecto); box-shadow: 0 0 8px rgba(139, 255, 203, 0.8); }
.sf-lamp.off { background: var(--sf-red); box-shadow: 0 0 6px rgba(255, 90, 106, 0.6); }
.sf-lamp.wait { background: var(--sf-amber); animation: sf-pulse 1.6s ease-in-out infinite; }
.sf-section-title { font-size: 12px; letter-spacing: 0.16em; color: var(--sf-brass); margin: 4px 0 0; font-weight: 600; }
.sf-cards { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); }
.sf-card { border: 1px solid var(--sf-line-strong); border-radius: 14px; background: linear-gradient(180deg, var(--sf-raised), var(--sf-card)); padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }
.sf-card.ask { border-color: rgba(216, 179, 106, 0.55); box-shadow: 0 0 0 1px rgba(216, 179, 106, 0.15), 0 0 24px rgba(139, 255, 203, 0.06); }
.sf-card-head { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }
.sf-from { color: var(--sf-text); font-weight: 600; font-size: 15px; }
.sf-topic { color: var(--sf-brass); font-size: 12px; letter-spacing: 0.06em; }
.sf-meta { color: var(--sf-muted); font-size: 12px; }
.sf-question { margin: 0; color: var(--sf-text); font-family: "Special Elite", "Courier Prime", "Courier New", monospace; font-size: 15px; line-height: 1.45; border-left: 2px solid var(--sf-brass); padding: 2px 0 2px 10px; }
.sf-label { font-size: 11px; letter-spacing: 0.14em; color: var(--sf-muted); }
.sf-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.sf-chip {
  min-height: 28px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--sf-line-strong); background: transparent;
  color: var(--sf-body); font: 600 12px/1 ui-monospace, "SF Mono", Menlo, monospace; letter-spacing: 0.04em; cursor: pointer;
}
.sf-chip:hover { border-color: var(--sf-brass); color: var(--sf-gilt); }
.sf-chip[aria-pressed="true"] { background: var(--sf-ecto); border-color: var(--sf-ecto); color: var(--sf-bg); box-shadow: 0 0 12px rgba(139, 255, 203, 0.35); }
.sf-chip:focus-visible, .sf-root button:focus-visible, .sf-root input:focus-visible { outline: 2px solid var(--sf-ecto); outline-offset: 2px; }
.sf-chip .sf-draft-tag { font-weight: 500; font-size: 10px; opacity: 0.75; margin-left: 6px; letter-spacing: 0.08em; }
.sf-chip.static { cursor: default; }
.sf-actions { display: flex; gap: 8px; justify-content: flex-end; align-items: center; }
.sf-note { color: var(--sf-muted); font-size: 12px; }
.sf-warn { color: var(--sf-amber); font-size: 13px; }
.sf-error { border: 1px solid var(--sf-red); color: var(--sf-red-text); background: rgba(255, 90, 106, 0.08); border-radius: 10px; padding: 8px 12px; font-size: 13px; }
.sf-plugs { display: flex; align-items: center; justify-content: space-between; gap: 12px; border: 1px solid rgba(255, 90, 106, 0.55); border-radius: 14px; padding: 10px 14px; background: rgba(255, 90, 106, 0.05); }
.sf-plugs.pulled { background: rgba(255, 90, 106, 0.12); border-color: var(--sf-red); }
.sf-plugs-title { color: var(--sf-red-text); font-weight: 700; font-size: 14px; }
.sf-switch { position: relative; width: 46px; height: 26px; border-radius: 999px; border: 1px solid var(--sf-red); background: #2a1215; cursor: pointer; flex: none; padding: 0; }
.sf-switch::after { content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: var(--sf-red-text); transition: left 0.15s ease; }
.sf-switch[aria-checked="true"] { background: var(--sf-red); }
.sf-switch[aria-checked="true"]::after { left: 23px; background: #fff; }
.sf-grid { display: grid; gap: 14px; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); align-items: start; }
.sf-recent { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.sf-recent li { display: grid; grid-template-columns: 64px 1fr auto auto; gap: 10px; align-items: center; padding: 8px 2px; border-top: 1px solid var(--sf-line); font-size: 13px; }
.sf-recent li:first-child { border-top: 0; }
.sf-recent .sf-who { color: var(--sf-text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sf-value { font: 600 12px ui-monospace, "SF Mono", Menlo, monospace; color: var(--sf-ecto); }
.sf-stamp { font: 700 11px ui-monospace, "SF Mono", Menlo, monospace; letter-spacing: 0.06em; padding: 2px 8px; border-radius: 6px; border: 1px solid currentColor; }
.sf-stamp.ok { color: var(--sf-ecto); }
.sf-stamp.muted { color: var(--sf-muted); }
.sf-stamp.warn { color: var(--sf-amber); }
.sf-form { display: grid; gap: 10px; grid-template-columns: 1fr 1fr; }
.sf-field { display: flex; flex-direction: column; gap: 4px; }
.sf-field.wide { grid-column: 1 / -1; }
.sf-field label { font-size: 12px; color: var(--sf-muted); }
.sf-field input { min-height: 34px; border-radius: 8px; border: 1px solid var(--sf-line-strong); background: var(--sf-bg); color: var(--sf-text); padding: 0 10px; font-size: 13px; }
.sf-field .sf-hint { font-size: 11px; color: var(--sf-muted); }
.sf-candle { display: inline-flex; align-items: flex-end; gap: 8px; color: var(--sf-gilt); font-size: 13px; font-weight: 600; }
.sf-flame { transform-origin: 50% 100%; animation: sf-flicker 1.3s ease-in-out infinite alternate; }
.sf-glow { animation: sf-glow 2.1s ease-in-out infinite alternate; }
@keyframes sf-flicker {
  0% { transform: scale(1, 1) rotate(-2deg); opacity: 0.95; }
  35% { transform: scale(0.92, 1.08) rotate(2deg); opacity: 1; }
  60% { transform: scale(1.05, 0.94) rotate(-1deg); opacity: 0.85; }
  100% { transform: scale(0.97, 1.04) rotate(1deg); opacity: 1; }
}
@keyframes sf-glow { from { opacity: 0.35; } to { opacity: 0.7; } }
@keyframes sf-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.45; } }
@media (max-width: 720px) { .sf-form { grid-template-columns: 1fr; } .sf-body { padding: 0 14px 24px; } }
@media (prefers-reduced-motion: reduce) {
  .sf-root *, .sf-root *::before, .sf-root *::after { animation: none !important; transition: none !important; }
}
`
