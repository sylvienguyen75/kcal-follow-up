import type { DayLogs, MealLog } from "./logs";
import { MEAL_IDS, type ExtraFood, type MealId, type StarchChoice } from "./plan";

const KEY = "meal-entry-cache-v1";

export type FoodDraft = {
  name: string;
  grams: string;
  quantity: string;
  kcalPer100: string;
  open: boolean;
};

type CachedMeal = {
  date: string;
  log: MealLog;
  pending: boolean;
  updatedAt: number;
};

type CachedDay = {
  date: string;
  totalKcal: number;
  pending: boolean;
  updatedAt: number;
};

type Store = {
  meals: Record<string, CachedMeal>;
  days: Record<string, CachedDay>;
  drafts: Record<string, FoodDraft>;
};

let stamp = Date.now();
const listeners = new Set<() => void>();
let version = 0;

export function subscribeCache(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function cacheSnapshot(): string {
  return String(version);
}

function nextStamp(): number {
  stamp += 1;
  return stamp;
}

function mealKey(date: string, mealId: string): string {
  return `${date}:${mealId}`;
}

function emptyStore(): Store {
  return { meals: {}, days: {}, drafts: {} };
}

function canUseStorage(): boolean {
  return typeof window !== "undefined";
}

function asMealId(value: unknown): MealId | null {
  return typeof value === "string" && MEAL_IDS.includes(value as MealId) ? (value as MealId) : null;
}

function asStarch(value: unknown): StarchChoice | null {
  return value === "feculent" || value === "pain" ? value : null;
}

function asIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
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

function asLog(value: unknown): MealLog | null {
  if (!value || typeof value !== "object") return null;
  const log = value as Record<string, unknown>;
  const mealId = asMealId(log.mealId);
  if (!mealId) return null;
  return {
    mealId,
    checkedItems: asIds(log.checkedItems),
    starchChoice: asStarch(log.starchChoice),
    note: typeof log.note === "string" ? log.note : "",
    extras: asExtras(log.extras),
    validatedItems: asIds(log.validatedItems),
    validatedStarch: asStarch(log.validatedStarch),
    validatedExtras: asIds(log.validatedExtras),
    mealValidated: Boolean(log.mealValidated),
  };
}

function readStore(): Store {
  if (!canUseStorage()) return emptyStore();
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw) as Partial<Store>;
    const store = emptyStore();
    for (const [key, entry] of Object.entries(parsed.meals ?? {})) {
      if (!entry || typeof entry !== "object") continue;
      const log = asLog(entry.log);
      if (!log || typeof entry.date !== "string" || typeof entry.updatedAt !== "number") continue;
      store.meals[key] = {
        date: entry.date,
        log,
        pending: Boolean(entry.pending),
        updatedAt: entry.updatedAt,
      };
    }
    for (const [date, entry] of Object.entries(parsed.days ?? {})) {
      if (!entry || typeof entry !== "object" || typeof entry.totalKcal !== "number") continue;
      store.days[date] = {
        date,
        totalKcal: entry.totalKcal,
        pending: Boolean(entry.pending),
        updatedAt: typeof entry.updatedAt === "number" ? entry.updatedAt : 0,
      };
    }
    for (const [key, draft] of Object.entries(parsed.drafts ?? {})) {
      if (!draft || typeof draft !== "object") continue;
      store.drafts[key] = {
        name: typeof draft.name === "string" ? draft.name : "",
        grams: typeof draft.grams === "string" ? draft.grams : "",
        quantity: typeof draft.quantity === "string" ? draft.quantity : "",
        kcalPer100: typeof draft.kcalPer100 === "string" ? draft.kcalPer100 : "",
        open: Boolean(draft.open),
      };
    }
    return store;
  } catch {
    return emptyStore();
  }
}

function writeStore(store: Store) {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // Storage can be full or blocked. The server save still runs.
  }
  version += 1;
  listeners.forEach((listener) => listener());
}

function inMonth(date: string, year: number, month: number): boolean {
  return date.startsWith(`${year}-${String(month).padStart(2, "0")}-`);
}

export function rememberMeal(date: string, log: MealLog): number {
  const store = readStore();
  const updatedAt = nextStamp();
  store.meals[mealKey(date, log.mealId)] = { date, log, pending: true, updatedAt };
  delete store.days[date];
  writeStore(store);
  return updatedAt;
}

export function confirmMeal(date: string, mealId: MealId, updatedAt: number) {
  const store = readStore();
  const entry = store.meals[mealKey(date, mealId)];
  if (!entry || entry.updatedAt !== updatedAt) return;
  entry.pending = false;
  writeStore(store);
}

export function rememberDay(date: string, totalKcal: number): number {
  const store = readStore();
  const updatedAt = nextStamp();
  store.days[date] = { date, totalKcal, pending: true, updatedAt };
  writeStore(store);
  return updatedAt;
}

export function confirmDay(date: string, updatedAt: number) {
  const store = readStore();
  const entry = store.days[date];
  if (!entry || entry.updatedAt !== updatedAt) return;
  entry.pending = false;
  writeStore(store);
}

export function rememberConfirmedMonth(
  year: number,
  month: number,
  days: Record<string, DayLogs>,
  validations: Record<string, number>,
) {
  const store = readStore();
  for (const [key, entry] of Object.entries(store.meals)) {
    if (!entry.pending && inMonth(entry.date, year, month) && !days[entry.date]?.[entry.log.mealId]) {
      delete store.meals[key];
    }
  }
  for (const date of Object.keys(store.days)) {
    if (!store.days[date]?.pending && inMonth(date, year, month) && validations[date] == null) {
      delete store.days[date];
    }
  }
  for (const [date, day] of Object.entries(days)) {
    for (const log of Object.values(day)) {
      if (!log) continue;
      const key = mealKey(date, log.mealId);
      if (store.meals[key]?.pending) continue;
      store.meals[key] = { date, log, pending: false, updatedAt: nextStamp() };
    }
  }
  for (const [date, totalKcal] of Object.entries(validations)) {
    if (store.days[date]?.pending) continue;
    store.days[date] = { date, totalKcal, pending: false, updatedAt: nextStamp() };
  }
  writeStore(store);
}

export function readCachedMonth(year: number, month: number): {
  days: Record<string, DayLogs>;
  validations: Record<string, number>;
} {
  const store = readStore();
  const days: Record<string, DayLogs> = {};
  const validations: Record<string, number> = {};
  for (const entry of Object.values(store.meals)) {
    if (!inMonth(entry.date, year, month)) continue;
    days[entry.date] ??= {};
    days[entry.date][entry.log.mealId] = entry.log;
  }
  for (const entry of Object.values(store.days)) {
    if (!inMonth(entry.date, year, month)) continue;
    validations[entry.date] = entry.totalKcal;
  }
  return { days, validations };
}

export function mergeMonth(
  serverDays: Record<string, DayLogs>,
  serverValidations: Record<string, number>,
  year: number,
  month: number,
): { days: Record<string, DayLogs>; validations: Record<string, number> } {
  const store = readStore();
  const days: Record<string, DayLogs> = { ...serverDays };
  const validations = { ...serverValidations };
  const pendingDates = new Set<string>();

  for (const entry of Object.values(store.meals)) {
    if (!entry.pending || !inMonth(entry.date, year, month)) continue;
    days[entry.date] = { ...days[entry.date], [entry.log.mealId]: entry.log };
    pendingDates.add(entry.date);
    delete validations[entry.date];
  }

  for (const entry of Object.values(store.days)) {
    if (!entry.pending || !inMonth(entry.date, year, month) || pendingDates.has(entry.date)) continue;
    validations[entry.date] = entry.totalKcal;
  }

  return { days, validations };
}

export function pendingMeals(): CachedMeal[] {
  return Object.values(readStore().meals).filter((entry) => entry.pending);
}

export function pendingDays(): CachedDay[] {
  const store = readStore();
  const blocked = new Set(
    Object.values(store.meals)
      .filter((entry) => entry.pending)
      .map((entry) => entry.date),
  );
  return Object.values(store.days).filter((entry) => entry.pending && !blocked.has(entry.date));
}

export function pendingCount(): number {
  return pendingMeals().length + pendingDays().length;
}

export function readDraft(date: string, mealId: MealId): FoodDraft | null {
  return readStore().drafts[mealKey(date, mealId)] ?? null;
}

export function writeDraft(date: string, mealId: MealId, draft: FoodDraft) {
  const store = readStore();
  if (!draft.open && draft.name === "" && draft.grams === "" && draft.quantity === "" && draft.kcalPer100 === "") {
    delete store.drafts[mealKey(date, mealId)];
  } else {
    store.drafts[mealKey(date, mealId)] = draft;
  }
  writeStore(store);
}

export function clearDraft(date: string, mealId: MealId) {
  const store = readStore();
  delete store.drafts[mealKey(date, mealId)];
  writeStore(store);
}
