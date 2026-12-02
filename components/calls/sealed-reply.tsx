import { SEALED_TEXT } from "@/lib/types";

/** The one sealed reply. It takes no props, so every sealed question renders the same thing. */
export function SealedReply() {
  return (
    <p data-testid="sealed-reply" className="text-sm italic text-muted">
      {SEALED_TEXT}
    </p>
  );
}
