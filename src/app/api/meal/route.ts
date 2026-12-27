import { requireIdentity } from "../../../../cursor/identity";
import { parseIsoDate } from "@/lib/dates";
import { clearDayValidation, saveMeal, type MealLog } from "@/lib/logs";
import { ownerKey } from "@/lib/owner";
import {
  allowedItemIds,
  estimateFoodByQuantity,
  estimateFoodKcal,
  kcalForGrams,
  MEAL_IDS,
  mealById,
  type ExtraFood,
  type MealId,
  type StarchChoice,
} from "@/lib/plan";

const NOTE_MAX = 280;
const EXTRA_MAX = 20;

function isMealId(value: unknown): value is MealId {
  return typeof value === "string" && MEAL_IDS.includes(value as MealId);
}

function readIds(value: unknown, allowed: Set<string>): string[] | null {
  if (!Array.isArray(value) || value.length > allowed.size) return null;
  const ids: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || !allowed.has(item) || ids.includes(item)) return null;
    ids.push(item);
  }
  return ids;
}

function readExtras(value: unknown): ExtraFood[] | null {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > EXTRA_MAX) return null;
  const extras: ExtraFood[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") return null;
    const extra = entry as Record<string, unknown>;
    const name = typeof extra.name === "string" ? extra.name.trim() : "";
    const quantity = extra.quantity == null || extra.quantity === "" ? null : Number(extra.quantity);
    const kcalPer100 = extra.kcalPer100 == null || extra.kcalPer100 === "" ? null : Number(extra.kcalPer100);
    const id = typeof extra.id === "string" ? extra.id.trim() : "";
    if (!id || name.length < 1 || name.length > 80) return null;
    if (kcalPer100 != null) {
      if (!Number.isFinite(kcalPer100) || kcalPer100 <= 0 || kcalPer100 > 900) return null;
      const grams = typeof extra.grams === "number" ? extra.grams : Number(extra.grams);
      if (!Number.isFinite(grams) || grams <= 0 || grams > 5000) return null;
      extras.push({ id, name, grams, kcal: kcalForGrams(kcalPer100, grams), kcalPer100 });
      continue;
    }
    if (quantity != null) {
      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 50) return null;
      const portion = estimateFoodByQuantity(name, quantity);
      if (portion.grams > 5000) return null;
      extras.push({ id, name, grams: portion.grams, kcal: portion.kcal, quantity });
      continue;
    }
    const grams = typeof extra.grams === "number" ? extra.grams : Number(extra.grams);
    if (!Number.isFinite(grams) || grams <= 0 || grams > 5000) return null;
    extras.push({ id, name, grams, kcal: estimateFoodKcal(name, grams) });
  }
  return extras;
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
  const checkedItems = readIds(payload.checkedItems ?? [], allowed);
  const validatedItems = readIds(payload.validatedItems ?? [], allowed);
  if (!checkedItems || !validatedItems) {
    return Response.json({ error: "invalid items" }, { status: 400 });
  }

  let starchChoice: StarchChoice | null = null;
  let validatedStarch: StarchChoice | null = null;
  if (meal.starch) {
    if (payload.starchChoice === "feculent" || payload.starchChoice === "pain") starchChoice = payload.starchChoice;
    else if (payload.starchChoice != null) return Response.json({ error: "invalid starch" }, { status: 400 });
    if (payload.validatedStarch === "feculent" || payload.validatedStarch === "pain") {
      validatedStarch = payload.validatedStarch;
    } else if (payload.validatedStarch != null) {
      return Response.json({ error: "invalid starch" }, { status: 400 });
    }
  } else if (payload.starchChoice != null || payload.validatedStarch != null) {
    return Response.json({ error: "invalid starch" }, { status: 400 });
  }

  const extras = readExtras(payload.extras);
  if (!extras) return Response.json({ error: "invalid extras" }, { status: 400 });
  const extraIds = new Set(extras.map((extra) => extra.id));
  const validatedExtras = Array.isArray(payload.validatedExtras) ? payload.validatedExtras : [];
  if (
    validatedExtras.length > extras.length ||
    validatedExtras.some((id) => typeof id !== "string" || !extraIds.has(id))
  ) {
    return Response.json({ error: "invalid extras" }, { status: 400 });
  }

  const note = typeof payload.note === "string" ? payload.note.trim() : "";
  if (note.length > NOTE_MAX) {
    return Response.json({ error: "note too long" }, { status: 400 });
  }

  const log: MealLog = {
    mealId: meal.id,
    checkedItems,
    starchChoice,
    note,
    extras,
    validatedItems,
    validatedStarch,
    validatedExtras: validatedExtras as string[],
    mealValidated: Boolean(payload.mealValidated),
  };
  const owner = ownerKey(identity);
  const saved = await saveMeal(owner, date, log);
  await clearDayValidation(owner, date);
  return Response.json(saved, { headers: { "cache-control": "private, no-store" } });
}
