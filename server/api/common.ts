import { isOwnerOf } from "../../core/state";
import type { State } from "../../core/types";
import type { App } from "../app";
import { HttpError, respond, viewerOf } from "../http";

export const ADMIN = "admin";

/** Who a viewer acts as on a target jack: admin acts as the target itself; anyone else acts as themself. */
export const actorFor = (viewer: string, target: string): string => (viewer === ADMIN ? target : viewer);

export const canActOn = (state: State, viewer: string, target: string): boolean => viewer === ADMIN || isOwnerOf(state, target, viewer);

export type Handler = (req: Request, params?: Record<string, string>) => Promise<Response>;

export function route(app: App, name: string, fn: (req: Request, params: Record<string, string>) => Promise<Response>): Handler {
  return (req, params = {}) => respond(app.config, name, () => fn(req, params));
}

export const viewer = (app: App, req: Request): string => viewerOf(req, app.config);

export function requireJack(app: App, jack: string): void {
  if (!app.store.state().jacks[jack]) throw new HttpError(404, "UNKNOWN_JACK");
}
