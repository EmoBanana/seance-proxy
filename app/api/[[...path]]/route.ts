import { dispatch } from "../../../server/api/router";

// One function serves every /api endpoint. On a serverless host, separate route files become separate function
// instances, and each would get its own in-memory sandbox store. A single entry point keeps one store per instance.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = dispatch;
export const POST = dispatch;
export const PUT = dispatch;
export const PATCH = dispatch;
export const DELETE = dispatch;
