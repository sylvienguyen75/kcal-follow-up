"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  daysInMonth,
  formatLongDate,
  formatMonthTitle,
  formatShortDate,
  isoDate,
  parseIsoDate,
  shiftMonth,
  suggestedMeal,
  todayInParis,
  weekdayMondayFirst,
} from "@/lib/dates";
import {
  clearDraft,
  confirmDay,
  confirmMeal,
  mergeMonth,
  pendingCount,
  pendingDays,
  pendingMeals,
  readCachedMonth,
  readDraft,
  rememberConfirmedMonth,
  rememberDay,
  rememberMeal,
  subscribeCache,
  cacheSnapshot,
  writeDraft,
} from "@/lib/entry-cache";
import type { DayLogs, MealLog } from "@/lib/logs";
import { emptyLog } from "@/lib/meal-log";
import {
  DAILY_TARGET,
  estimateFoodByQuantity,
  estimateFoodKcal,
  kcalForGrams,
  PLAN,
  STARCH_OPTIONS,
  validatedMealKcal,
  type ExtraFood,
  type MealId,
  type PlanMeal,
  type StarchChoice,
} from "@/lib/plan";

type MonthDays = Record<string, DayLogs>;
type Tab = "today" | "calendar";
type Theme = "light" | "dark";

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];
const themeListeners = new Set<() => void>();

function logFor(day: DayLogs | undefined, mealId: MealId): MealLog {
  return day?.[mealId] ?? emptyLog(mealId);
}

function dayValidatedKcal(day: DayLogs | undefined): number {
  return PLAN.reduce((sum, meal) => {
    const log = logFor(day, meal.id);
    return sum + validatedMealKcal(meal, log.validatedItems, log.validatedStarch, log.extras, log.validatedExtras);
  }, 0);
}

function filledMealCount(day: DayLogs | undefined): number {
  return PLAN.filter((meal) => logFor(day, meal.id).mealValidated).length;
}

function readTheme(): Theme {
  if (typeof window === "undefined") return "light";
  const saved = window.localStorage.getItem("meal-theme");
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function subscribeTheme(listener: () => void) {
  themeListeners.add(listener);
  return () => themeListeners.delete(listener);
}

function writeTheme(next: Theme) {
  window.localStorage.setItem("meal-theme", next);
  document.documentElement.dataset.theme = next;
  themeListeners.forEach((listener) => listener());
}

function wait(ms: number) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

async function putWithRetry(url: string, body: unknown): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (response.ok) return response;
      lastError = new Error("save failed");
    } catch (error) {
      lastError = error;
    }
    if (attempt < 2) await wait(400 * 2 ** attempt);
  }
  throw lastError instanceof Error ? lastError : new Error("save failed");
}

export function TrackerApp() {
  const today = todayInParis();
  const parsedToday = parseIsoDate(today)!;
  const [tab, setTab] = useState<Tab>("today");
  const [selectedDate, setSelectedDate] = useState(today);
  const [year, setYear] = useState(parsedToday.year);
  const [month, setMonth] = useState(parsedToday.month);
  const [days, setDays] = useState<MonthDays>({});
  const [validations, setValidations] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [mealError, setMealError] = useState<{ mealId: MealId; message: string } | null>(null);
  const [savingMeal, setSavingMeal] = useState<MealId | null>(null);
  const [daySaved, setDaySaved] = useState(false);
  const [readyMonth, setReadyMonth] = useState("");
  const [modalDate, setModalDate] = useState<string | null>(null);
  const daysRef = useRef<MonthDays>({});
  const monthTokenRef = useRef("");
  const selectedDateRef = useRef(selectedDate);
  const saveChain = useRef(Promise.resolve());
  const flushRef = useRef<() => Promise<void>>(async () => undefined);
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => "light" as Theme);
  const cacheTick = useSyncExternalStore(subscribeCache, cacheSnapshot, () => "0");
  const nextMeal = suggestedMeal();
  selectedDateRef.current = selectedDate;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    let cancelled = false;
    function applyMonth(nextDays: MonthDays, nextValidations: Record<string, number>) {
      daysRef.current = nextDays;
      setDays(nextDays);
      setValidations(nextValidations);
      setReadyMonth(`${year}-${month}`);
    }
    fetch(`/api/month?year=${year}&month=${month}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("load failed");
        return response.json() as Promise<{ days: MonthDays; validations: Record<string, number> }>;
      })
      .then((payload) => {
        if (cancelled) return;
        const merged = mergeMonth(payload.days ?? {}, payload.validations ?? {}, year, month);
        rememberConfirmedMonth(year, month, merged.days, merged.validations);
        applyMonth(merged.days, merged.validations);
        void flushRef.current();
      })
      .catch(() => {
        if (cancelled) return;
        const cached = readCachedMonth(year, month);
        applyMonth(cached.days, cached.validations);
        setError("Could not load tracking. Showing the copy saved on this device.");
        void flushRef.current();
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [year, month]);

  useEffect(() => {
    function retry() {
      void flushRef.current();
    }
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, []);

  const monthToken = `${year}-${month}`;
  const cachedMonth = readCachedMonth(year, month);
  if (monthTokenRef.current !== monthToken) {
    monthTokenRef.current = monthToken;
    daysRef.current = cachedMonth.days;
  }
  const monthReady = readyMonth === monthToken;
  const visible = monthReady ? mergeMonth(days, validations, year, month) : cachedMonth;
  const visibleDays = visible.days;
  const visibleValidations = visible.validations;
  const unsynced = pendingCount();
  void cacheTick;
  const selectedDay = visibleDays[selectedDate];
  const eatenKcal = dayValidatedKcal(selectedDay);

  function toggleTheme() {
    writeTheme(theme === "dark" ? "light" : "dark");
  }

  async function saveMeal(date: string, log: MealLog, updatedAt: number) {
    setSavingMeal(log.mealId);
    try {
      await putWithRetry("/api/meal", { date, ...log });
      confirmMeal(date, log.mealId, updatedAt);
      setValidations((current) => {
        if (!(date in current)) return current;
        const next = { ...current };
        delete next[date];
        return next;
      });
      setError("");
    } catch {
      setError("Save failed. The entry is kept on this device and will retry.");
    } finally {
      setSavingMeal(null);
    }
  }

  function persist(date: string, log: MealLog) {
    const updatedAt = rememberMeal(date, log);
    setDaySaved(false);
    const nextDays = {
      ...daysRef.current,
      [date]: { ...daysRef.current[date], [log.mealId]: log },
    };
    daysRef.current = nextDays;
    setDays(nextDays);
    setValidations((current) => {
      if (!(date in current)) return current;
      const next = { ...current };
      delete next[date];
      return next;
    });
    saveChain.current = saveChain.current.then(
      () => saveMeal(date, log, updatedAt),
      () => saveMeal(date, log, updatedAt),
    );
  }

  async function flushPending() {
    for (const entry of pendingMeals()) {
      const updatedAt = entry.updatedAt;
      saveChain.current = saveChain.current.then(
        () => saveMeal(entry.date, entry.log, updatedAt),
        () => saveMeal(entry.date, entry.log, updatedAt),
      );
    }
    await saveChain.current;
    for (const entry of pendingDays()) {
      await saveDay(entry.date, entry.totalKcal, entry.updatedAt);
    }
  }
  flushRef.current = flushPending;

  function updateMeal(meal: PlanMeal, patch: Partial<MealLog>) {
    const date = selectedDateRef.current;
    const current = logFor(daysRef.current[date], meal.id);
    persist(date, { ...current, ...patch, mealId: meal.id });
  }

  function openDay(date: string) {
    const parsed = parseIsoDate(date);
    if (!parsed) return;
    setSelectedDate(date);
    setDaySaved(false);
    if (parsed.year !== year || parsed.month !== month) {
      setLoading(true);
      setError("");
    }
    setYear(parsed.year);
    setMonth(parsed.month);
    setTab("today");
  }

  function goMonth(delta: number) {
    const next = shiftMonth(year, month, delta);
    setLoading(true);
    setError("");
    setYear(next.year);
    setMonth(next.month);
  }

  async function saveDay(date: string, totalKcal: number, updatedAt: number) {
    try {
      const response = await putWithRetry("/api/day", { date });
      const payload = (await response.json()) as { totalKcal: number };
      confirmDay(date, updatedAt);
      setValidations((current) => ({ ...current, [date]: payload.totalKcal ?? totalKcal }));
      setDaySaved(date === selectedDateRef.current);
      setError("");
    } catch {
      setError("Could not validate the day. It is kept on this device and will retry.");
    }
  }

  async function validateDay() {
    if (filledMealCount(daysRef.current[selectedDateRef.current]) < 3) return;
    setError("");
    await saveChain.current;
    const date = selectedDateRef.current;
    const totalKcal = dayValidatedKcal(daysRef.current[date]);
    const updatedAt = rememberDay(date, totalKcal);
    setValidations((current) => ({ ...current, [date]: totalKcal }));
    await saveDay(date, totalKcal, updatedAt);
  }

  return (
    <div className="app">
      <header className="top">
        <div>
          <p className="eyebrow">Sylvie N plan · ≈1500 kcal</p>
          <h1>Meal tracker</h1>
          <p className="macros">
            P {DAILY_TARGET.protein} · F {DAILY_TARGET.fat} · C {DAILY_TARGET.carbs}
          </p>
        </div>
        <button
          type="button"
          className="theme-toggle"
          onClick={toggleTheme}
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        >
          {theme === "dark" ? <SunIcon /> : <MoonIcon />}
        </button>
      </header>

      <div className="switcher" role="tablist" aria-label="Main views">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "today"}
          className={tab === "today" ? "active" : ""}
          onClick={() => {
            setTab("today");
            setError("");
            setMealError(null);
          }}
        >
          Today
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "calendar"}
          className={tab === "calendar" ? "active" : ""}
          onClick={() => {
            setTab("calendar");
            setError("");
            setMealError(null);
          }}
        >
          Calendar
        </button>
      </div>

      {error ? <p className="banner">{error}</p> : null}
      {!error && unsynced > 0 ? <p className="muted">Saving on this device…</p> : null}

      {tab === "today" ? (
        <TodayView
          date={selectedDate}
          today={today}
          day={selectedDay}
          eatenKcal={eatenKcal}
          dayValidated={visibleValidations[selectedDate] != null}
          daySaved={daySaved}
          loading={loading}
          nextMeal={selectedDate === today ? nextMeal : null}
          savingMeal={savingMeal}
          mealError={mealError}
          onBackToday={() => openDay(today)}
          onToggleItem={(meal, itemId) => {
            const current = logFor(daysRef.current[selectedDateRef.current], meal.id);
            const checked = current.checkedItems.includes(itemId)
              ? current.checkedItems.filter((id) => id !== itemId)
              : [...current.checkedItems, itemId];
            updateMeal(meal, { checkedItems: checked });
          }}
          onStarch={(meal, choice) => updateMeal(meal, { starchChoice: choice })}
          onCompleteMeal={(meal) => {
            const current = logFor(daysRef.current[selectedDateRef.current], meal.id);
            if (current.checkedItems.length === 0 && current.starchChoice === null && current.extras.length === 0) {
              setMealError({ mealId: meal.id, message: "Check at least one food before validating this meal." });
              return;
            }
            setMealError(null);
            updateMeal(meal, {
              validatedItems: current.checkedItems,
              validatedStarch: meal.starch ? current.starchChoice : null,
              validatedExtras: current.extras.map((extra) => extra.id),
              mealValidated: true,
            });
          }}
          onAddFood={(meal, extra) => {
            const current = logFor(daysRef.current[selectedDateRef.current], meal.id);
            updateMeal(meal, {
              extras: [...current.extras, extra],
              mealValidated: false,
            });
          }}
          onRemoveFood={(meal, extraId) => {
            const current = logFor(daysRef.current[selectedDateRef.current], meal.id);
            updateMeal(meal, {
              extras: current.extras.filter((extra) => extra.id !== extraId),
              validatedExtras: current.validatedExtras.filter((id) => id !== extraId),
              mealValidated: false,
            });
          }}
          onValidateDay={() => void validateDay()}
        />
      ) : null}

      {tab === "calendar" ? (
        <CalendarView
          year={year}
          month={month}
          today={today}
          selectedDate={selectedDate}
          validations={visibleValidations}
          loading={loading}
          modalDate={modalDate}
          modalDay={modalDate ? visibleDays[modalDate] : undefined}
          onPrev={() => goMonth(-1)}
          onNext={() => goMonth(1)}
          onOpenDay={(date) => setModalDate(date)}
          onCloseModal={() => setModalDate(null)}
          onEditDay={(date) => {
            setModalDate(null);
            openDay(date);
          }}
        />
      ) : null}
    </div>
  );
}

function TodayView({
  date,
  today,
  day,
  eatenKcal,
  dayValidated,
  daySaved,
  loading,
  nextMeal,
  savingMeal,
  mealError,
  onBackToday,
  onToggleItem,
  onStarch,
  onCompleteMeal,
  onAddFood,
  onRemoveFood,
  onValidateDay,
}: {
  date: string;
  today: string;
  day: DayLogs | undefined;
  eatenKcal: number;
  dayValidated: boolean;
  daySaved: boolean;
  loading: boolean;
  nextMeal: MealId | null;
  savingMeal: MealId | null;
  mealError: { mealId: MealId; message: string } | null;
  onBackToday: () => void;
  onToggleItem: (meal: PlanMeal, itemId: string) => void;
  onStarch: (meal: PlanMeal, choice: StarchChoice | null) => void;
  onCompleteMeal: (meal: PlanMeal) => void;
  onAddFood: (meal: PlanMeal, extra: ExtraFood) => void;
  onRemoveFood: (meal: PlanMeal, extraId: string) => void;
  onValidateDay: () => void;
}) {
  return (
    <main className="panel today-panel">
      <div className="day-head">
        <div className="day-head-date">
          <h2>{formatShortDate(date)}</h2>
        </div>
        <div className="day-head-actions">
          <p className="score">
            {eatenKcal}
            <span>/ {DAILY_TARGET.kcal} kcal</span>
          </p>
          <button
            type="button"
            className="primary day-validate"
            disabled={filledMealCount(day) < 3}
            title={filledMealCount(day) < 3 ? "Validate at least 3 meals first" : undefined}
            onClick={onValidateDay}
          >
            {dayValidated || daySaved ? "Update" : "Validate my day"}
          </button>
        </div>
      </div>
      {date !== today ? (
        <button type="button" className="text-btn" onClick={onBackToday}>
          Back to today
        </button>
      ) : null}
      {loading ? <p className="muted">Loading day…</p> : null}
      {PLAN.map((meal) => {
        const log = logFor(day, meal.id);
        const mealKcal = validatedMealKcal(meal, log.validatedItems, log.validatedStarch, log.extras, log.validatedExtras);
        return (
          <section key={meal.id} className={`meal ${nextMeal === meal.id ? "next" : ""}`}>
            <div className="meal-head">
              <h3>{meal.title}</h3>
              <span>
                {mealKcal} / {meal.kcal} kcal
              </span>
            </div>
            {nextMeal === meal.id && !log.mealValidated ? <p className="hint">Next meal to log</p> : null}
            {log.extras.some((extra) => !log.validatedExtras.includes(extra.id)) ? (
              <p className="hint">
                {log.validatedItems.length > 0 || log.validatedExtras.length > 0 || log.validatedStarch
                  ? "Validate this meal again to count the new food."
                  : "Validate this meal to count the added food."}
              </p>
            ) : null}
            {mealError?.mealId === meal.id ? <p className="hint warn">{mealError.message}</p> : null}
            <ul>
              {meal.items.map((item) => {
                const checked = log.checkedItems.includes(item.id);
                const validated = log.validatedItems.includes(item.id);
                return (
                  <li key={item.id}>
                    <label className={`row ${item.tone ?? "neutral"} ${checked ? "checked" : ""}`}>
                      <input type="checkbox" checked={checked} onChange={() => onToggleItem(meal, item.id)} />
                      <span className="grams">{item.grams}</span>
                      <span className="label">
                        {item.label}
                        {validated ? ` · ${item.kcal} kcal` : ""}
                      </span>
                    </label>
                  </li>
                );
              })}
              {log.extras.map((extra) => {
                const validated = log.validatedExtras.includes(extra.id);
                return (
                  <li key={extra.id}>
                    <div className={`row extra ${validated ? "checked" : ""}`}>
                      <span className="grams">{extra.quantity ? extra.quantity : `${extra.grams} g`}</span>
                      <span className="label">
                        {extra.name} · {extra.kcalPer100 ? "" : "≈"}{extra.kcal} kcal
                      </span>
                      <button
                        type="button"
                        className="icon-btn remove-food"
                        aria-label={`Remove ${extra.name}`}
                        onClick={() => onRemoveFood(meal, extra.id)}
                      >
                        <CloseIcon />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
            {meal.starch ? (
              <fieldset className="starch">
                <legend>Meal starch</legend>
                <div className="choices">
                  {STARCH_OPTIONS.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      className={log.starchChoice === option.id ? "choice on" : "choice"}
                      aria-pressed={log.starchChoice === option.id}
                      onClick={() => onStarch(meal, log.starchChoice === option.id ? null : option.id)}
                    >
                      <strong>{option.grams}</strong>
                      {option.label}
                    </button>
                  ))}
                </div>
              </fieldset>
            ) : null}
            <AddFoodForm
              key={`${date}-${meal.id}`}
              date={date}
              mealId={meal.id}
              onAdd={(extra) => onAddFood(meal, extra)}
            />
            <button
              type="button"
              className="primary meal-validate"
              disabled={savingMeal === meal.id}
              onClick={() => onCompleteMeal(meal)}
            >
              {log.mealValidated ? "Update" : "I ate this meal"}
            </button>
          </section>
        );
      })}
    </main>
  );
}

function AddFoodForm({
  date,
  mealId,
  onAdd,
}: {
  date: string;
  mealId: MealId;
  onAdd: (extra: ExtraFood) => void;
}) {
  const draftTick = useSyncExternalStore(subscribeCache, cacheSnapshot, () => "0");
  const draft = readDraft(date, mealId);
  void draftTick;
  const name = draft?.name ?? "";
  const grams = draft?.grams ?? "";
  const quantity = draft?.quantity ?? "";
  const kcalPer100 = draft?.kcalPer100 ?? "";
  const open = Boolean(draft?.open || name !== "" || grams !== "" || quantity !== "" || kcalPer100 !== "");
  const gramsValue = Number(grams);
  const quantityValue = Number(quantity);
  const kcalPer100Value = Number(kcalPer100);
  const gramsReady = grams.trim() !== "" && Number.isFinite(gramsValue) && gramsValue > 0;
  const quantityReady = quantity.trim() !== "" && Number.isFinite(quantityValue) && quantityValue > 0;
  const labelReady = kcalPer100.trim() !== "" && Number.isFinite(kcalPer100Value) && kcalPer100Value > 0;
  const portion = quantityReady ? estimateFoodByQuantity(name, quantityValue) : null;
  const labelBlank = kcalPer100.trim() === "";
  const canEstimate = name.trim() !== "" && (quantityReady || (gramsReady && (labelReady || labelBlank)));
  const approx = !canEstimate
    ? null
    : quantityReady
      ? portion?.kcal ?? null
      : labelReady
        ? kcalForGrams(kcalPer100Value, gramsValue)
        : estimateFoodKcal(name, gramsValue);

  function storeDraft(next: { name: string; grams: string; quantity: string; kcalPer100: string; open: boolean }) {
    writeDraft(date, mealId, next);
  }

  return (
    <form
      className={open ? "add-food open" : "add-food"}
      onSubmit={(event) => {
        event.preventDefault();
        if (!canEstimate) return;
        if (quantityReady && portion) {
          onAdd({
            id: `${mealId}-${Date.now()}`,
            name: name.trim(),
            grams: portion.grams,
            kcal: portion.kcal,
            quantity: quantityValue,
          });
        } else if (labelReady) {
          onAdd({
            id: `${mealId}-${Date.now()}`,
            name: name.trim(),
            grams: gramsValue,
            kcal: kcalForGrams(kcalPer100Value, gramsValue),
            kcalPer100: kcalPer100Value,
          });
        } else {
          onAdd({
            id: `${mealId}-${Date.now()}`,
            name: name.trim(),
            grams: gramsValue,
            kcal: estimateFoodKcal(name, gramsValue),
          });
        }
        clearDraft(date, mealId);
      }}
    >
      <input
        type="text"
        maxLength={80}
        value={name}
        placeholder="Add a food"
        aria-label="Food"
        onClick={() => storeDraft({ name, grams, quantity, kcalPer100, open: true })}
        onFocus={() => storeDraft({ name, grams, quantity, kcalPer100, open: true })}
        onChange={(event) => storeDraft({ name: event.target.value, grams, quantity, kcalPer100, open: true })}
      />
      {open ? (
        <div className="add-food-extra">
          <label>
            kcal / 100 g
            <input
              type="number"
              min="0.1"
              step="0.1"
              inputMode="decimal"
              value={kcalPer100}
              onChange={(event) =>
                storeDraft({
                  name,
                  grams,
                  quantity: event.target.value === "" ? quantity : "",
                  kcalPer100: event.target.value,
                  open: true,
                })
              }
            />
          </label>
          <label>
            Grams
            <input
              type="number"
              min="1"
              step="1"
              inputMode="decimal"
              value={grams}
              onChange={(event) =>
                storeDraft({
                  name,
                  grams: event.target.value,
                  quantity: event.target.value === "" ? quantity : "",
                  kcalPer100,
                  open: true,
                })
              }
            />
          </label>
          <label>
            Quantity
            <input
              type="number"
              min="1"
              step="1"
              inputMode="decimal"
              value={quantity}
              onChange={(event) =>
                storeDraft({
                  name,
                  grams: event.target.value === "" ? grams : "",
                  quantity: event.target.value,
                  kcalPer100: event.target.value === "" ? kcalPer100 : "",
                  open: true,
                })
              }
            />
          </label>
          <button type="submit" className="icon-btn" aria-label="Add food" disabled={!canEstimate}>
            <CheckIcon />
          </button>
          {approx != null ? (
            <p className="muted">
              {quantityReady && portion
                ? `Approximate value: ${approx} kcal · about ${portion.grams} g`
                : labelReady
                  ? `${approx} kcal for ${gramsValue} g`
                  : `Approximate value: ${approx} kcal for ${gramsValue} g`}
            </p>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}

function CalendarView({
  year,
  month,
  today,
  selectedDate,
  validations,
  loading,
  modalDate,
  modalDay,
  onPrev,
  onNext,
  onOpenDay,
  onCloseModal,
  onEditDay,
}: {
  year: number;
  month: number;
  today: string;
  selectedDate: string;
  validations: Record<string, number>;
  loading: boolean;
  modalDate: string | null;
  modalDay: DayLogs | undefined;
  onPrev: () => void;
  onNext: () => void;
  onOpenDay: (date: string) => void;
  onCloseModal: () => void;
  onEditDay: (date: string) => void;
}) {
  const total = daysInMonth(year, month);
  const offset = weekdayMondayFirst(year, month, 1);
  const cells = [...Array(offset).fill(null), ...Array.from({ length: total }, (_, index) => index + 1)];
  const averages = monthAverages(year, month, validations);

  return (
    <main className="panel">
      <div className="month-nav">
        <button type="button" className="secondary" onClick={onPrev} aria-label="Previous month">
          ‹
        </button>
        <h2>{formatMonthTitle(year, month)}</h2>
        <button type="button" className="secondary" onClick={onNext} aria-label="Next month">
          ›
        </button>
      </div>
      {loading ? <p className="muted">Loading month…</p> : null}
      <div className="weekdays">
        {WEEKDAYS.map((label, index) => (
          <span key={`${label}-${index}`}>{label}</span>
        ))}
      </div>
      <div className="grid">
        {cells.map((day, index) => {
          if (day === null) return <span key={`empty-${index}`} className="cell spacer" />;
          const date = isoDate(year, month, day);
          const kcal = validations[date];
          return (
            <button
              key={date}
              type="button"
              className={`cell ${date === today ? "today" : ""} ${date === selectedDate ? "selected" : ""}`}
              onClick={() => onOpenDay(date)}
            >
              <strong>{day}</strong>
              <em>{kcal == null ? " " : `${kcal} kcal`}</em>
            </button>
          );
        })}
      </div>
      <div className="month-averages">
        <p>
          <span>Average day</span>
          <strong>{averages.day == null ? "—" : `${averages.day} kcal`}</strong>
        </p>
        <p>
          <span>Average week</span>
          <strong>{averages.week == null ? "—" : `${averages.week} kcal`}</strong>
        </p>
      </div>
      {modalDate ? (
        <DayModal
          date={modalDate}
          day={modalDay}
          kcal={validations[modalDate]}
          onClose={onCloseModal}
          onEdit={() => onEditDay(modalDate)}
        />
      ) : null}
    </main>
  );
}

function DayModal({
  date,
  day,
  kcal,
  onClose,
  onEdit,
}: {
  date: string;
  day: DayLogs | undefined;
  kcal: number | undefined;
  onClose: () => void;
  onEdit: () => void;
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section className="sheet-modal" role="dialog" aria-modal="true" aria-labelledby="day-modal-title" onClick={(event) => event.stopPropagation()}>
        <div className="meal-head">
          <div>
            <p className="kicker">Day log</p>
            <h2 id="day-modal-title">{formatLongDate(date)}</h2>
          </div>
          <p className="score">
            {kcal ?? "—"}
            <span>kcal</span>
          </p>
        </div>
        {PLAN.map((meal) => {
          const log = logFor(day, meal.id);
          const mealKcal = validatedMealKcal(meal, log.validatedItems, log.validatedStarch, log.extras, log.validatedExtras);
          return (
            <div key={meal.id} className="modal-meal">
              <h3>{meal.title}</h3>
              <p className="muted">
                {mealKcal} / {meal.kcal} kcal
              </p>
              <ul>
                {meal.items
                  .filter((item) => log.validatedItems.includes(item.id))
                  .map((item) => (
                    <li key={item.id}>
                      {item.grams} {item.label}
                    </li>
                  ))}
                {log.validatedStarch ? (
                  <li>
                    {STARCH_OPTIONS.find((option) => option.id === log.validatedStarch)?.grams}{" "}
                    {STARCH_OPTIONS.find((option) => option.id === log.validatedStarch)?.label}
                  </li>
                ) : null}
                {log.extras
                  .filter((extra) => log.validatedExtras.includes(extra.id))
                  .map((extra) => (
                    <li key={extra.id}>
                      {extra.quantity ? extra.quantity : `${extra.grams} g`} {extra.name} · {extra.kcalPer100 ? "" : "≈"}{extra.kcal} kcal
                    </li>
                  ))}
              </ul>
            </div>
          );
        })}
        <button type="button" className="primary" onClick={onEdit}>
          Edit
        </button>
        <button type="button" className="outline modal-close" onClick={onClose}>
          Cancel
        </button>
      </section>
    </div>
  );
}

function monthAverages(
  year: number,
  month: number,
  validations: Record<string, number>,
): { day: number | null; week: number | null } {
  const prefix = `${year}-${String(month).padStart(2, "0")}-`;
  const days = Object.entries(validations).filter(([date]) => date.startsWith(prefix));
  if (days.length === 0) return { day: null, week: null };
  const day = Math.round(days.reduce((sum, [, kcal]) => sum + kcal, 0) / days.length);
  const weeks = new Map<string, number>();
  for (const [date, kcal] of days) {
    const parsed = parseIsoDate(date);
    if (!parsed) continue;
    const mondayOffset = weekdayMondayFirst(parsed.year, parsed.month, parsed.day);
    const monday = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day - mondayOffset));
    const key = monday.toISOString().slice(0, 10);
    weeks.set(key, (weeks.get(key) ?? 0) + kcal);
  }
  const weekTotals = [...weeks.values()];
  const week = weekTotals.length === 0 ? null : Math.round(weekTotals.reduce((sum, kcal) => sum + kcal, 0) / weekTotals.length);
  return { day, week };
}

function MoonIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path
        fill="currentColor"
        d="M14.3 3.2a8.8 8.8 0 1 0 6.5 14.7A7.2 7.2 0 0 1 14.3 3.2Z"
      />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <circle cx="12" cy="12" r="4" fill="currentColor" />
      <path
        fill="currentColor"
        d="M11 2h2v3h-2zm0 17h2v3h-2zM2 11h3v2H2zm17 0h3v2h-3zM4.2 5.6l1.4-1.4 2.1 2.1-1.4 1.4zm12.1 12.1 1.4-1.4 2.1 2.1-1.4 1.4zM5.6 19.8l-1.4-1.4 2.1-2.1 1.4 1.4zm12.1-12.1-1.4-1.4 2.1-2.1 1.4 1.4z"
      />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        d="M7 7 17 17M17 7 7 17"
      />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M5 12.5 9.5 17 19 7.5"
      />
    </svg>
  );
}
