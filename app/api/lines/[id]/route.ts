import { handle } from "../../../../server/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const PATCH = handle((api) => api.lines.patch);
export const DELETE = handle((api) => api.lines.remove);
