/**
 * The room's air: a vignette, a faint fog band that drifts slowly, and static film grain. Fixed, full screen, above the
 * content, never announced and never in the way of a click. Rendered once by the shell and once by the landing page.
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
    </div>
  );
}
