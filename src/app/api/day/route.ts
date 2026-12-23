import { requireIdentity } from "../../../../cursor/identity";
import { parseIsoDate } from "@/lib/dates";
import { loadMonth, saveDayValidation } from "@/lib/logs";
import { ownerKey } from "@/lib/owner";
import { PLAN, validatedMealKcal } from "@/lib/plan";

export async function PUT(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid json" }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return Response.json({ error: "invalid body" }, { status: 400 });
  }

  const date = typeof (body as Record<string, unknown>).date === "string" ? (body as Record<string, string>).date : "";
  const parsed = parseIsoDate(date);
  if (!parsed) {
    return Response.json({ error: "invalid date" }, { status: 400 });
  }

  const owner = ownerKey(identity);
  const { days } = await loadMonth(owner, parsed.year, parsed.month);
  const day = days[date];
  const filledMeals = PLAN.filter((meal) => day?.[meal.id]?.mealValidated).length;
  if (filledMeals < 3) {
    return Response.json({ error: "need three meals" }, { status: 409 });
  }
  const totalKcal = PLAN.reduce((sum, meal) => {
    const log = day?.[meal.id];
    if (!log) return sum;
    return (
      sum +
      validatedMealKcal(meal, log.validatedItems, log.validatedStarch, log.extras, log.validatedExtras)
    );
  }, 0);

  const saved = await saveDayValidation(owner, date, totalKcal);
  return Response.json({ date, totalKcal: saved }, { headers: { "cache-control": "private, no-store" } });
}
