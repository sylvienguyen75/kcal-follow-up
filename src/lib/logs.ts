import { sql } from "./db";
import { MEAL_IDS, type MealId, type StarchChoice } from "./plan";

export type MealLog = {
  mealId: MealId;
  checkedItems: string[];
  starchChoice: StarchChoice | null;
  note: string;
};

export type DayLogs = Partial<Record<MealId, MealLog>>;

type Row = {
  day: string | Date;
  meal_id: string;
  checked_items: unknown;
  starch_choice: string | null;
  note: string;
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

export async function loadMonth(owner: string, year: number, month: number): Promise<Record<string, DayLogs>> {
  const start = `${year}-${String(month).padStart(2, "0")}-01`;
  const endMonth = month === 12 ? 1 : month + 1;
  const endYear = month === 12 ? year + 1 : year;
  const end = `${endYear}-${String(endMonth).padStart(2, "0")}-01`;
  const rows = await sql<Row>(
    `select day, meal_id, checked_items, starch_choice, note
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
    };
  }
  return days;
}

export async function saveMeal(
  owner: string,
  day: string,
  mealId: MealId,
  checkedItems: string[],
  starchChoice: StarchChoice | null,
  note: string,
): Promise<MealLog> {
  await sql(
    `insert into meal_logs (owner, day, meal_id, checked_items, starch_choice, note, updated_at)
     values ($1, $2::date, $3, $4::jsonb, $5, $6, now())
     on conflict (owner, day, meal_id)
     do update set
       checked_items = excluded.checked_items,
       starch_choice = excluded.starch_choice,
       note = excluded.note,
       updated_at = now()`,
    [owner, day, mealId, JSON.stringify(checkedItems), starchChoice, note],
  );
  return { mealId, checkedItems, starchChoice, note };
}
