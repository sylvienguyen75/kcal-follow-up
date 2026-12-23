import { requireIdentity } from "../../../../cursor/identity";
import { parseIsoDate } from "@/lib/dates";
import { loadMonth } from "@/lib/logs";
import { ownerKey } from "@/lib/owner";

export async function GET(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;

  const url = new URL(request.url);
  const year = Number(url.searchParams.get("year"));
  const month = Number(url.searchParams.get("month"));
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12 || year < 2020 || year > 2100) {
    return Response.json({ error: "invalid month" }, { status: 400 });
  }
  if (!parseIsoDate(`${year}-${String(month).padStart(2, "0")}-01`)) {
    return Response.json({ error: "invalid month" }, { status: 400 });
  }

  const payload = await loadMonth(ownerKey(identity), year, month);
  return Response.json(
    { year, month, ...payload },
    { headers: { "cache-control": "private, no-store" } },
  );
}
