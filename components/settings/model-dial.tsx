import type { ModelView } from "@/lib/types";
import { cn } from "@/lib/utils";

export const DIAL = [
  { key: "ollama", label: "Local model", angle: -60 },
  { key: "gemini", label: "Hosted model", angle: 0 },
  { key: "rules", label: "No model", angle: 60 },
] as const;

/** Where the needle points: the provider in use, or rules when no provider answers or today's quota is used up. */
export function dialPosition(model: ModelView | undefined): (typeof DIAL)[number] {
  const key = !model || model.provider === "rules" || model.quotaExhausted || model.status === "rules" ? "rules" : model.provider;
  return DIAL.find((d) => d.key === key) ?? DIAL[2];
}

/** A brass dial. The provider is chosen with environment variables on the server, so this is a gauge, not a control. */
export function ModelDial({ model }: { model: ModelView | undefined }) {
  const at = dialPosition(model);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <svg role="img" aria-label={`Dial pointing at ${at.label}`} width="88" height="88" viewBox="0 0 120 120" className="shrink-0">
        <circle cx="60" cy="60" r="54" fill="#1B110B" stroke="#8A6A35" strokeWidth="3" />
        <circle cx="60" cy="60" r="44" fill="none" stroke="#4A3121" strokeWidth="1.5" strokeDasharray="2 6" />
        <g style={{ transform: `rotate(${at.angle}deg)`, transformOrigin: "60px 60px", transition: "transform .4s ease" }} data-testid="dial-needle" data-angle={at.angle}>
          <path d="M60 60 L60 18" stroke="#8BFFCB" strokeWidth="4" strokeLinecap="round" />
          <circle cx="60" cy="18" r="5" fill="#8BFFCB" />
        </g>
        <circle cx="60" cy="60" r="10" fill="#D9B26A" stroke="#6E5129" strokeWidth="2" />
      </svg>
      <ul aria-label="Model providers" className="m-0 flex min-w-[260px] flex-[1_1_260px] list-none flex-wrap gap-2 p-0">
        {DIAL.map((d) => {
          const on = d.key === at.key;
          return (
            <li key={d.key} aria-current={on ? "true" : undefined} data-active={on} className={cn("flex min-h-14 min-w-[150px] flex-[1_1_150px] flex-col justify-center gap-0.5 rounded-[14px] border px-3.5 py-2", on ? "border-ecto bg-[#1E2A22]" : "border-line-strong bg-card")}>
              <span className="text-sm font-bold text-parchment">{d.label}</span>
              {on && (
                <span data-provider-id className="text-xs text-muted">
                  {d.key}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
