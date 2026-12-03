import { SEALED_TEXT } from "@/lib/types";

/** The one sealed reply. It takes no props, so every sealed question renders the same thing. */
export function SealedReply() {
  return (
    <p data-testid="sealed-reply" className="m-0 font-typewriter text-[15px] text-ink-brown">
      {SEALED_TEXT}
    </p>
  );
}
