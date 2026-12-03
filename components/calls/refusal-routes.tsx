import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { CallResult } from "@/lib/types";

const isHttp = (u: string): boolean => /^https?:\/\//i.test(u);

/** Every "no" has a route: request a line, request access (when configured), or a hint. Never a workaround. */
export function RefusalRoutes({ routes, answerable }: { routes: CallResult["routes"]; answerable?: string[] }) {
  const requestLine = routes?.requestLine && routes.requestLine.startsWith("/") ? routes.requestLine : undefined;
  const access = routes?.accessRequest && isHttp(routes.accessRequest) ? routes.accessRequest : undefined;
  const hint = routes?.hint;
  if (!requestLine && !access && !hint && !answerable?.length) return null;
  return (
    <div className="mt-3 space-y-2" data-testid="refusal-routes">
      {answerable && answerable.length > 0 && (
        <div>
          <p className="font-engraved text-[13px] font-bold uppercase tracking-[0.14em] text-ink-brown">This line can answer</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-ink" aria-label="What this line can answer">
            {answerable.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </div>
      )}
      {(requestLine || access) && (
        <div className="flex flex-wrap gap-2">
          {requestLine && (
            <Button asChild variant="paper" size="sm">
              <Link href={requestLine}>Request a line</Link>
            </Button>
          )}
          {access && (
            <Button asChild variant="paper" size="sm">
              <a href={access} target="_blank" rel="noopener noreferrer">
                Request access
              </a>
            </Button>
          )}
        </div>
      )}
      {hint && <p className="m-0 text-sm text-[#3B2716]">{hint}</p>}
    </div>
  );
}
