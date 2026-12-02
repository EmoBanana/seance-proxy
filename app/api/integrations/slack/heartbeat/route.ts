import { handle } from "../../../../../server/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = handle((api) => api.admin.slackHeartbeat);
