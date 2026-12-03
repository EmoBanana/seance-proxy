const ORBS = [
  { left: "12%", size: 5, color: "#8BFFCB", glow: "0 0 12px 3px rgba(139,255,203,.7)", dur: 17, delay: 0 },
  { left: "44%", size: 4, color: "#8BFFCB", glow: "0 0 10px 2px rgba(139,255,203,.7)", dur: 22, delay: 6 },
  { left: "71%", size: 6, color: "#EDE3CC", glow: "0 0 14px 4px rgba(237,227,204,.6)", dur: 19, delay: 10 },
  { left: "90%", size: 4, color: "#8BFFCB", glow: "0 0 10px 2px rgba(139,255,203,.7)", dur: 25, delay: 3 },
] as const;

/**
 * The room's air: vignette, fog, film grain and four rising orbs. Fixed, full screen, above the content, never
 * announced and never in the way of a click. Rendered once by the shell and once by the landing page.
 */
export function Atmosphere() {
  return (
    <div aria-hidden="true" data-testid="atmosphere" className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
      <div className="atm-vignette" />
      <div className="atm-fog" />
      <svg className="atm-grain" width="100%" height="100%" focusable="false">
        <filter id="sp-grain-noise">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" style={{ filter: "url(#sp-grain-noise)" }} />
      </svg>
      {ORBS.map((o) => (
        <span key={o.left} className="atm-orb" style={{ left: o.left, width: o.size, height: o.size, background: o.color, boxShadow: o.glow, animationDuration: `${o.dur}s`, animationDelay: `${o.delay}s` }} />
      ))}
    </div>
  );
}
