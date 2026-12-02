import { handle } from "../../../server/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = handle((api) => api.admin.settingsGet);
export const PUT = handle((api) => api.admin.settingsPut);
