import { redirect } from "next/navigation";

/** Refusal routes point at /lines?request=<jack>; Lines is the home page, so keep the query and go there. */
export default async function LinesRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) for (const x of Array.isArray(v) ? v : v === undefined ? [] : [v]) q.append(k, x);
  const s = q.toString();
  redirect(s ? `/?${s}` : "/");
}
