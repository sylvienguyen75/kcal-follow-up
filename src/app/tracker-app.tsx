"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  daysInMonth,
  formatLongDate,
  formatMonthTitle,
  isoDate,
  parseIsoDate,
  shiftMonth,
  suggestedMeal,
  todayInParis,
  weekdayMondayFirst,
} from "@/lib/dates";
import {
  DAILY_TARGET,
  isMealComplete,
  mealProgress,
  PLAN,
  STARCH_OPTIONS,
  type MealId,
  type PlanMeal,
  type StarchChoice,
} from "@/lib/plan";

type MealLog = {
  mealId: MealId;
  checkedItems: string[];
  starchChoice: StarchChoice | null;
  note: string;
};

type DayLogs = Partial<Record<MealId, MealLog>>;
type MonthDays = Record<string, DayLogs>;
type Tab = "today" | "calendar" | "help";
type Theme = "light" | "dark";

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

function emptyLog(mealId: MealId): MealLog {
  return { mealId, checkedItems: [], starchChoice: null, note: "" };
}

function logFor(day: DayLogs | undefined, mealId: MealId): MealLog {
  return day?.[mealId] ?? emptyLog(mealId);
}

function dayStatus(day: DayLogs | undefined): "empty" | "partial" | "complete" {
  if (!day) return "empty";
  const complete = PLAN.filter((meal) =>
    isMealComplete(meal, logFor(day, meal.id).checkedItems, logFor(day, meal.id).starchChoice),
  ).length;
  const started = PLAN.some((meal) => {
    const log = logFor(day, meal.id);
    return log.checkedItems.length > 0 || log.starchChoice !== null || log.note !== "";
  });
  if (complete === PLAN.length) return "complete";
  if (started) return "partial";
  return "empty";
}

function completedMeals(day: DayLogs | undefined): number {
  return PLAN.filter((meal) =>
    isMealComplete(meal, logFor(day, meal.id).checkedItems, logFor(day, meal.id).starchChoice),
  ).length;
}

const themeListeners = new Set<() => void>();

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

export function TrackerApp() {
  const today = todayInParis();
  const parsedToday = parseIsoDate(today)!;
  const [tab, setTab] = useState<Tab>("today");
  const [selectedDate, setSelectedDate] = useState(today);
  const [year, setYear] = useState(parsedToday.year);
  const [month, setMonth] = useState(parsedToday.month);
  const [days, setDays] = useState<MonthDays>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [savingMeal, setSavingMeal] = useState<MealId | null>(null);
  const [starchWarning, setStarchWarning] = useState<MealId | null>(null);
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => "light" as Theme);
  const nextMeal = suggestedMeal();

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/month?year=${year}&month=${month}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("load failed");
        return response.json() as Promise<{ days: MonthDays }>;
      })
      .then((payload) => {
        if (!cancelled) setDays(payload.days ?? {});
      })
      .catch(() => {
        if (!cancelled) setError("Could not load tracking. Try again.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [year, month]);

  const selectedDay = days[selectedDate];
  const mealsDone = completedMeals(selectedDay);

  const monthStats = useMemo(() => {
    const totalDays = daysInMonth(year, month);
    let completeDays = 0;
    let loggedDays = 0;
    for (let day = 1; day <= totalDays; day += 1) {
      const status = dayStatus(days[isoDate(year, month, day)]);
      if (status === "complete") completeDays += 1;
      if (status !== "empty") loggedDays += 1;
    }
    return { completeDays, loggedDays, totalDays };
  }, [days, month, year]);

  function toggleTheme() {
    writeTheme(theme === "dark" ? "light" : "dark");
  }

  async function persist(date: string, log: MealLog) {
    setSavingMeal(log.mealId);
    setError("");
    setDays((current) => ({
      ...current,
      [date]: { ...current[date], [log.mealId]: log },
    }));
    try {
      const response = await fetch("/api/meal", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          date,
          mealId: log.mealId,
          checkedItems: log.checkedItems,
          starchChoice: log.starchChoice,
          note: log.note,
        }),
      });
      if (!response.ok) throw new Error("save failed");
    } catch {
      setError("Save failed. Try again.");
    } finally {
      setSavingMeal(null);
    }
  }

  function updateMeal(meal: PlanMeal, patch: Partial<MealLog>) {
    const current = logFor(days[selectedDate], meal.id);
    void persist(selectedDate, { ...current, ...patch, mealId: meal.id });
  }

  function openDay(date: string) {
    const parsed = parseIsoDate(date);
    if (!parsed) return;
    setSelectedDate(date);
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
        <button type="button" role="tab" aria-selected={tab === "today"} className={tab === "today" ? "active" : ""} onClick={() => setTab("today")}>
          Day
        </button>
        <button type="button" role="tab" aria-selected={tab === "calendar"} className={tab === "calendar" ? "active" : ""} onClick={() => setTab("calendar")}>
          Calendar
        </button>
        <button type="button" role="tab" aria-selected={tab === "help"} className={tab === "help" ? "active" : ""} onClick={() => setTab("help")}>
          Phone
        </button>
      </div>

      {error ? <p className="banner">{error}</p> : null}

      {tab === "today" ? (
        <TodayView
          date={selectedDate}
          today={today}
          day={selectedDay}
          mealsDone={mealsDone}
          loading={loading}
          nextMeal={selectedDate === today ? nextMeal : null}
          savingMeal={savingMeal}
          onBackToday={() => openDay(today)}
          onToggleItem={(meal, itemId) => {
            const current = logFor(days[selectedDate], meal.id);
            const checked = current.checkedItems.includes(itemId)
              ? current.checkedItems.filter((id) => id !== itemId)
              : [...current.checkedItems, itemId];
            updateMeal(meal, { checkedItems: checked });
          }}
          starchWarning={starchWarning}
          onStarch={(meal, choice) => {
            setStarchWarning(null);
            updateMeal(meal, { starchChoice: choice });
          }}
          onCompleteMeal={(meal) => {
            const current = logFor(days[selectedDate], meal.id);
            if (meal.starch && current.starchChoice === null) {
              setStarchWarning(meal.id);
              return;
            }
            setStarchWarning(null);
            updateMeal(meal, {
              checkedItems: meal.items.map((item) => item.id),
              starchChoice: meal.starch ? current.starchChoice : null,
            });
          }}
          onNote={(meal, note) => updateMeal(meal, { note })}
        />
      ) : null}

      {tab === "calendar" ? (
        <CalendarView
          year={year}
          month={month}
          today={today}
          selectedDate={selectedDate}
          days={days}
          loading={loading}
          stats={monthStats}
          onPrev={() => goMonth(-1)}
          onNext={() => goMonth(1)}
          onOpenDay={openDay}
        />
      ) : null}

      {tab === "help" ? <HelpView /> : null}
    </div>
  );
}

function TodayView({
  date,
  today,
  day,
  mealsDone,
  loading,
  nextMeal,
  savingMeal,
  starchWarning,
  onBackToday,
  onToggleItem,
  onStarch,
  onCompleteMeal,
  onNote,
}: {
  date: string;
  today: string;
  day: DayLogs | undefined;
  mealsDone: number;
  loading: boolean;
  nextMeal: MealId | null;
  savingMeal: MealId | null;
  starchWarning: MealId | null;
  onBackToday: () => void;
  onToggleItem: (meal: PlanMeal, itemId: string) => void;
  onStarch: (meal: PlanMeal, choice: StarchChoice) => void;
  onCompleteMeal: (meal: PlanMeal) => void;
  onNote: (meal: PlanMeal, note: string) => void;
}) {
  return (
    <main className="panel">
      <div className="day-head">
        <div>
          <p className="kicker">{date === today ? "Today" : "Selected day"}</p>
          <h2>{formatLongDate(date)}</h2>
        </div>
        <p className="score">
          {mealsDone}/4
          <span>meals</span>
        </p>
      </div>
      {date !== today ? (
        <button type="button" className="text-btn" onClick={onBackToday}>
          Back to today
        </button>
      ) : null}
      {loading ? <p className="muted">Loading day…</p> : null}
      {PLAN.map((meal) => {
        const log = logFor(day, meal.id);
        const progress = mealProgress(meal, log.checkedItems, log.starchChoice);
        const complete = isMealComplete(meal, log.checkedItems, log.starchChoice);
        return (
          <section key={meal.id} className={`meal ${complete ? "done" : ""} ${nextMeal === meal.id ? "next" : ""}`}>
            <div className="meal-head">
              <div>
                <h3>{meal.title}</h3>
                <p>
                  ≈{meal.kcal} kcal · P {meal.protein} · F {meal.fat} · C {meal.carbs}
                </p>
              </div>
              <span>
                {progress.done}/{progress.total}
              </span>
            </div>
            {nextMeal === meal.id && !complete ? <p className="hint">Next meal to check</p> : null}
            <ul>
              {meal.items.map((item) => {
                const checked = log.checkedItems.includes(item.id);
                return (
                  <li key={item.id}>
                    <label className={`row ${item.tone ?? "neutral"} ${checked ? "checked" : ""}`}>
                      <input type="checkbox" checked={checked} onChange={() => onToggleItem(meal, item.id)} />
                      <span className="grams">{item.grams}</span>
                      <span className="label">{item.label}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
            {meal.starch ? (
              <fieldset className={`starch ${starchWarning === meal.id ? "needed" : ""}`}>
                <legend>Meal starch</legend>
                {starchWarning === meal.id ? (
                  <p className="hint warn">Choose 120 g cooked starch or 60 g whole wheat bread.</p>
                ) : null}
                <div className="choices">
                  {STARCH_OPTIONS.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      className={log.starchChoice === option.id ? "choice on" : "choice"}
                      onClick={() => onStarch(meal, option.id)}
                    >
                      <strong>{option.grams}</strong>
                      {option.label}
                    </button>
                  ))}
                </div>
              </fieldset>
            ) : null}
            <label className="note">
              Note
              <input
                type="text"
                maxLength={280}
                defaultValue={log.note}
                key={`${date}-${meal.id}-${log.note}`}
                placeholder="E.g. chicken, zucchini, rice"
                onBlur={(event) => {
                  if (event.target.value.trim() !== log.note) onNote(meal, event.target.value);
                }}
              />
            </label>
            <button
              type="button"
              className="primary"
              disabled={complete || savingMeal === meal.id}
              onClick={() => onCompleteMeal(meal)}
            >
              {complete ? "Meal checked" : "I ate this meal"}
            </button>
          </section>
        );
      })}
    </main>
  );
}

function CalendarView({
  year,
  month,
  today,
  selectedDate,
  days,
  loading,
  stats,
  onPrev,
  onNext,
  onOpenDay,
}: {
  year: number;
  month: number;
  today: string;
  selectedDate: string;
  days: MonthDays;
  loading: boolean;
  stats: { completeDays: number; loggedDays: number; totalDays: number };
  onPrev: () => void;
  onNext: () => void;
  onOpenDay: (date: string) => void;
}) {
  const total = daysInMonth(year, month);
  const offset = weekdayMondayFirst(year, month, 1);
  const cells = [...Array(offset).fill(null), ...Array.from({ length: total }, (_, index) => index + 1)];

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
      <p className="muted">
        {stats.completeDays} complete day{stats.completeDays === 1 ? "" : "s"} · {stats.loggedDays} started day
        {stats.loggedDays === 1 ? "" : "s"} of {stats.totalDays}
      </p>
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
          const status = dayStatus(days[date]);
          const done = completedMeals(days[date]);
          return (
            <button
              key={date}
              type="button"
              className={`cell ${status} ${date === today ? "today" : ""} ${date === selectedDate ? "selected" : ""}`}
              onClick={() => onOpenDay(date)}
            >
              <strong>{day}</strong>
              <span className="dots" aria-hidden="true">
                {PLAN.map((meal) => {
                  const log = logFor(days[date], meal.id);
                  const complete = isMealComplete(meal, log.checkedItems, log.starchChoice);
                  return <i key={meal.id} className={complete ? "on" : ""} />;
                })}
              </span>
              <em>{done === 0 ? " " : `${done}/4`}</em>
            </button>
          );
        })}
      </div>
      <ul className="legend">
        <li>
          <i className="swatch" /> Nothing checked
        </li>
        <li>
          <i className="swatch partial" /> Day started
        </li>
        <li>
          <i className="swatch full" /> 4 meals checked
        </li>
      </ul>
    </main>
  );
}

function HelpView() {
  return (
    <main className="panel help">
      <h2>Log meals from your phone</h2>
      <ol>
        <li>Open this page in Safari or Chrome, then add it to the home screen.</li>
        <li>After each meal, open the icon. The app opens on today and points to the next meal.</li>
        <li>
          If you ate the plan as written, tap <strong>I ate this meal</strong>.
        </li>
        <li>If you ate only part of it, check each line with its grams. At lunch and dinner, choose 120 g cooked starch or 60 g whole wheat bread.</li>
        <li>The calendar updates on its own. A day is complete when all 4 meals are checked.</li>
      </ol>
      <h3>Daily checklist</h3>
      <ul className="plain">
        <li>Breakfast: 40 g whole wheat bread, 2 eggs, 100 g white ham</li>
        <li>Lunch: 200 g vegetables, 150 g cooked lean meat, 120 g cooked starch or 60 g whole wheat bread, 10 g olive oil</li>
        <li>Snack: 30 g whey</li>
        <li>Dinner: 200 g vegetables, 150 g cooked lean meat, 120 g cooked starch or 60 g whole wheat bread, 10 g olive oil</li>
      </ul>
    </main>
  );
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
