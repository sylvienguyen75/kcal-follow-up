import { sql } from "./db";
import { MEAL_IDS, type ExtraFood, type MealId, type StarchChoice } from "./plan";

export type MealLog = {
  mealId: MealId;
  checkedItems: string[];
  starchChoice: StarchChoice | null;
  note: string;
  extras: ExtraFood[];
  validatedItems: string[];
  validatedStarch: StarchChoice | null;
  validatedExtras: string[];
  mealValidated: boolean;
};

export type DayLogs = Partial<Record<MealId, MealLog>>;

type Row = {
  day: string | Date;
  meal_id: string;
  checked_items: unknown;
  starch_choice: string | null;
  note: string;
  extras: unknown;
  validated_items: unknown;
  validated_starch: string | null;
  validated_extras: unknown;
  meal_validated: boolean;
};

function asIsoDay(value: string | Date): string {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  return String(value).slice(0, 10);
}

function asCheckedItems(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function asStarch(value: string | null): StarchChoice | null {
  if (value === "feculent" || value === "pain") return value;
  return null;
}

function asMealId(value: string): MealId | null {
  return MEAL_IDS.includes(value as MealId) ? (value as MealId) : null;
}

function asExtras(value: unknown): ExtraFood[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const extra = entry as Record<string, unknown>;
    if (typeof extra.id !== "string" || typeof extra.name !== "string") return [];
    if (typeof extra.grams !== "number" || typeof extra.kcal !== "number") return [];
    const quantity = typeof extra.quantity === "number" && extra.quantity > 0 ? extra.quantity : undefined;
    const kcalPer100 = typeof extra.kcalPer100 === "number" && extra.kcalPer100 > 0 ? extra.kcalPer100 : undefined;
    return [{
      id: extra.id,
      name: extra.name,
      grams: extra.grams,
      kcal: extra.kcal,
      ...(quantity ? { quantity } : {}),
      ...(kcalPer100 ? { kcalPer100 } : {}),
    }];
  });
}

export async function loadMonth(
  owner: string,
  year: number,
  month: number,
): Promise<{ days: Record<string, DayLogs>; validations: Record<string, number> }> {
  const start = `${year}-${String(month).padStart(2, "0")}-01`;
  const endMonth = month === 12 ? 1 : month + 1;
  const endYear = month === 12 ? year + 1 : year;
  const end = `${endYear}-${String(endMonth).padStart(2, "0")}-01`;
  const rows = await sql<Row>(
    `select day, meal_id, checked_items, starch_choice, note, extras, validated_items, validated_starch, validated_extras, meal_validated
     from meal_logs
     where owner = $1 and day >= $2::date and day < $3::date
     order by day, meal_id`,
    [owner, start, end],
  );
  const days: Record<string, DayLogs> = {};
  for (const row of rows) {
    const mealId = asMealId(row.meal_id);
    if (!mealId) continue;
    const day = asIsoDay(row.day);
    days[day] ??= {};
    days[day][mealId] = {
      mealId,
      checkedItems: asCheckedItems(row.checked_items),
      starchChoice: asStarch(row.starch_choice),
      note: row.note ?? "",
      extras: asExtras(row.extras),
      validatedItems: asCheckedItems(row.validated_items),
      validatedStarch: asStarch(row.validated_starch),
      validatedExtras: asCheckedItems(row.validated_extras),
      mealValidated: Boolean(row.meal_validated),
    };
  }
  const validationRows = await sql<{ day: string | Date; total_kcal: number }>(
    `select day, total_kcal
     from day_validations
     where owner = $1 and day >= $2::date and day < $3::date`,
    [owner, start, end],
  );
  const validations: Record<string, number> = {};
  for (const row of validationRows) {
    validations[asIsoDay(row.day)] = Number(row.total_kcal);
  }
  return { days, validations };
}

export async function saveMeal(owner: string, day: string, log: MealLog): Promise<MealLog> {
  await sql(
    `insert into meal_logs (
       owner, day, meal_id, checked_items, starch_choice, note, extras,
       validated_items, validated_starch, validated_extras, meal_validated, updated_at
     )
     values ($1, $2::date, $3, $4::jsonb, $5, $6, $7::jsonb, $8::jsonb, $9, $10::jsonb, $11, now())
     on conflict (owner, day, meal_id)
     do update set
       checked_items = excluded.checked_items,
       starch_choice = excluded.starch_choice,
       note = excluded.note,
       extras = excluded.extras,
       validated_items = excluded.validated_items,
       validated_starch = excluded.validated_starch,
       validated_extras = excluded.validated_extras,
       meal_validated = excluded.meal_validated,
       updated_at = now()`,
    [
      owner,
      day,
      log.mealId,
      JSON.stringify(log.checkedItems),
      log.starchChoice,
      log.note,
      JSON.stringify(log.extras),
      JSON.stringify(log.validatedItems),
      log.validatedStarch,
      JSON.stringify(log.validatedExtras),
      log.mealValidated,
    ],
  );
  return log;
}

export async function clearDayValidation(owner: string, day: string): Promise<void> {
  await sql(`delete from day_validations where owner = $1 and day = $2::date`, [owner, day]);
}

export async function saveDayValidation(owner: string, day: string, totalKcal: number): Promise<number> {
  await sql(
    `insert into day_validations (owner, day, total_kcal, validated_at)
     values ($1, $2::date, $3, now())
     on conflict (owner, day)
     do update set total_kcal = excluded.total_kcal, validated_at = now()`,
    [owner, day, totalKcal],
  );
  return totalKcal;
}
