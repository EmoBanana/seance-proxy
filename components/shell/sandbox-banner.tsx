/** An amber-edged brass plate at the top of the content column, shown in sandbox mode. */
export function SandboxBanner({ quotaExhausted }: { quotaExhausted: boolean }) {
  return (
    <div role="note" data-testid="sandbox-banner" className="rounded-xl border border-amber/60 bg-gradient-to-b from-[#2e2112] to-card px-4 py-2.5 text-[13px] leading-relaxed text-body shadow-[inset_0_1px_0_rgba(244,213,141,.14)]">
      {quotaExhausted
        ? "Daily model quota used up · answering with rules until midnight Pacific time."
        : "Sandbox · sample files · Gemma 4 via the Gemini API. The full version runs Gemma 4 locally on a Mac, with Slack and Kiro Crew."}
    </div>
  );
}
