import { requireIdentity } from "../../../../cursor/identity";
import { parseIsoDate } from "@/lib/dates";
import { saveMeal } from "@/lib/logs";
import { ownerKey } from "@/lib/owner";
import { allowedItemIds, MEAL_IDS, mealById, type MealId, type StarchChoice } from "@/lib/plan";

const NOTE_MAX = 280;

function isMealId(value: unknown): value is MealId {
  return typeof value === "string" && MEAL_IDS.includes(value as MealId);
}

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

  const payload = body as Record<string, unknown>;
  const date = typeof payload.date === "string" ? payload.date : "";
  if (!parseIsoDate(date)) {
    return Response.json({ error: "invalid date" }, { status: 400 });
  }
  if (!isMealId(payload.mealId)) {
    return Response.json({ error: "invalid meal" }, { status: 400 });
  }

  const meal = mealById(payload.mealId);
  const allowed = new Set(allowedItemIds(meal));
  const rawItems = Array.isArray(payload.checkedItems) ? payload.checkedItems : [];
  if (rawItems.length > allowed.size) {
    return Response.json({ error: "invalid items" }, { status: 400 });
  }
  const checkedItems: string[] = [];
  for (const item of rawItems) {
    if (typeof item !== "string" || !allowed.has(item) || checkedItems.includes(item)) {
      return Response.json({ error: "invalid items" }, { status: 400 });
    }
    checkedItems.push(item);
  }

  let starchChoice: StarchChoice | null = null;
  if (meal.starch) {
    if (payload.starchChoice === "feculent" || payload.starchChoice === "pain") {
      starchChoice = payload.starchChoice;
    } else if (payload.starchChoice != null) {
      return Response.json({ error: "invalid starch" }, { status: 400 });
    }
  } else if (payload.starchChoice != null) {
    return Response.json({ error: "invalid starch" }, { status: 400 });
  }

  const note = typeof payload.note === "string" ? payload.note.trim() : "";
  if (note.length > NOTE_MAX) {
    return Response.json({ error: "note too long" }, { status: 400 });
  }

  const saved = await saveMeal(ownerKey(identity), date, meal.id, checkedItems, starchChoice, note);
  return Response.json(saved, { headers: { "cache-control": "private, no-store" } });
}
