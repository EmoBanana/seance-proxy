import { handle } from "../../../server/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = handle((api) => api.lines.list);
export const POST = handle((api) => api.lines.create);
