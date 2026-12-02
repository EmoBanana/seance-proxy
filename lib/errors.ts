import { ApiError } from "./api";
import { serverMessage } from "./new-line";

/** An Error whose message is safe and plain to show next to the control that failed. */
export function friendly(e: unknown): Error {
  if (e instanceof ApiError) return new Error(e.code === "NETWORK" ? e.message : serverMessage(e.code, e.message).text);
  return e instanceof Error ? e : new Error("Something went wrong.");
}
