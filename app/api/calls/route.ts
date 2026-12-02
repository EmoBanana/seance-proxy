import { handle } from "../../../server/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = handle((api) => api.calls.list);
export const POST = handle((api) => api.calls.post);
