/** The slim banner shown in sandbox mode. */
export function SandboxBanner({ quotaExhausted }: { quotaExhausted: boolean }) {
  return (
    <div role="note" data-testid="sandbox-banner" className="border-b border-line bg-raised px-6 py-2 text-xs text-muted">
      {quotaExhausted
        ? "Daily model quota used up · answering with rules until midnight Pacific time."
        : "Sandbox · sample files · Gemma 4 via the Gemini API. The full version runs Gemma 4 locally on a Mac, with Slack and Kiro Crew."}
    </div>
  );
}
