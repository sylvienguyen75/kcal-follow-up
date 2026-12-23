"use client";

import { useEffect, useMemo, useState } from "react";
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

const WEEKDAYS = ["L", "M", "M", "J", "V", "S", "D"];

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
  const nextMeal = suggestedMeal();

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
        if (!cancelled) setError("Impossible de charger le suivi. Réessaie.");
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
      setError("La sauvegarde a échoué. Réessaie.");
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
        <p className="eyebrow">Plan Sylvie N · ≈1500 kcal</p>
        <h1>Suivi repas</h1>
        <p className="macros">
          P {DAILY_TARGET.protein} · L {DAILY_TARGET.fat} · G {DAILY_TARGET.carbs}
        </p>
      </header>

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

      <nav className="tabs" aria-label="Navigation principale">
        <button
          type="button"
          className={tab === "today" ? "active" : ""}
          onClick={() => {
            setStarchWarning(null);
            setTab("today");
          }}
        >
          Jour
        </button>
        <button
          type="button"
          className={tab === "calendar" ? "active" : ""}
          onClick={() => {
            setStarchWarning(null);
            setTab("calendar");
          }}
        >
          Calendrier
        </button>
        <button
          type="button"
          className={tab === "help" ? "active" : ""}
          onClick={() => {
            setStarchWarning(null);
            setTab("help");
          }}
        >
          Téléphone
        </button>
      </nav>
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
          <p className="kicker">{date === today ? "Aujourd'hui" : "Jour choisi"}</p>
          <h2>{formatLongDate(date)}</h2>
        </div>
        <p className="score">
          {mealsDone}/4
          <span>repas</span>
        </p>
      </div>
      {date !== today ? (
        <button type="button" className="text-btn" onClick={onBackToday}>
          {"Revenir à aujourd'hui"}
        </button>
      ) : null}
      {loading ? <p className="muted">Chargement du jour…</p> : null}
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
                  ≈{meal.kcal} kcal · P {meal.protein} · L {meal.fat} · G {meal.carbs}
                </p>
              </div>
              <span>
                {progress.done}/{progress.total}
              </span>
            </div>
            {nextMeal === meal.id && !complete ? <p className="hint">Repas suivant à cocher</p> : null}
            <ul>
              {meal.items.map((item) => {
                const checked = log.checkedItems.includes(item.id);
                return (
                  <li key={item.id}>
                    <label className={`row ${item.tone ?? "neutral"} ${checked ? "checked" : ""}`}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleItem(meal, item.id)}
                      />
                      <span className="grams">{item.grams}</span>
                      <span className="label">{item.label}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
            {meal.starch ? (
              <fieldset className={`starch ${starchWarning === meal.id ? "needed" : ""}`}>
                <legend>Féculent du repas</legend>
                {starchWarning === meal.id ? (
                  <p className="hint warn">Choisis 120 g de féculent cuit ou 60 g de pain complet.</p>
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
                placeholder="Ex. poulet, courgettes, riz"
                onBlur={(event) => {
                  if (event.target.value.trim() !== log.note) onNote(meal, event.target.value);
                }}
              />
            </label>
            <button
              type="button"
              className="complete"
              disabled={complete || savingMeal === meal.id}
              onClick={() => onCompleteMeal(meal)}
            >
              {complete ? "Repas coché" : "J'ai mangé ce repas"}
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
        <button type="button" onClick={onPrev} aria-label="Mois précédent">
          ‹
        </button>
        <h2>{formatMonthTitle(year, month)}</h2>
        <button type="button" onClick={onNext} aria-label="Mois suivant">
          ›
        </button>
      </div>
      <p className="muted">
        {stats.completeDays} jour{stats.completeDays > 1 ? "s" : ""} complet{stats.completeDays > 1 ? "s" : ""} ·{" "}
        {stats.loggedDays} jour{stats.loggedDays > 1 ? "s" : ""} commencé{stats.loggedDays > 1 ? "s" : ""} sur{" "}
        {stats.totalDays}
      </p>
      {loading ? <p className="muted">Chargement du mois…</p> : null}
      <div className="weekdays">
        {WEEKDAYS.map((label, index) => (
          <span key={`${label}-${index}`}>{label}</span>
        ))}
      </div>
      <div className="grid">
        {cells.map((day, index) => {
          if (day === null) return <span key={`empty-${index}`} className="cell empty" />;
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
          <i className="swatch" /> Rien de coché
        </li>
        <li>
          <i className="swatch partial" /> Journée commencée
        </li>
        <li>
          <i className="swatch full" /> 4 repas cochés
        </li>
      </ul>
    </main>
  );
}

function HelpView() {
  return (
    <main className="panel help">
      <h2>Remplir depuis le téléphone</h2>
      <ol>
        <li>
          {"Ouvre cette page dans Safari ou Chrome, puis ajoute-la à l'écran d'accueil. Sur iPhone: Partager, puis Sur l'écran d'accueil. Sur Android: menu, puis Ajouter à l'écran d'accueil."}
        </li>
        <li>{"Après chaque repas, ouvre l'icône. L'app s'ouvre sur aujourd'hui et indique le repas suivant."}</li>
        <li>
          {"Si tu as mangé le plan tel quel, appuie sur "}
          <strong>{"J'ai mangé ce repas"}</strong>
          {". Un tap suffit."}
        </li>
        <li>
          Si tu as mangé seulement une partie, coche chaque ligne avec son grammage. Au déjeuner et au dîner, choisis
          120 g de féculent cuit ou 60 g de pain complet.
        </li>
        <li>Le calendrier se met à jour tout seul. Un jour devient complet quand les 4 repas sont cochés.</li>
      </ol>
      <h3>Checklist du jour</h3>
      <ul className="plain">
        <li>Petit déjeuner: 40 g pain complet, 2 œufs, 100 g jambon blanc</li>
        <li>{"Déjeuner: 200 g légumes, 150 g viande maigre cuite, 120 g féculent cuit ou 60 g pain complet, 10 g huile d'olive"}</li>
        <li>En-cas: 30 g whey</li>
        <li>{"Dîner: 200 g légumes, 150 g viande maigre cuite, 120 g féculent cuit ou 60 g pain complet, 10 g huile d'olive"}</li>
      </ul>
    </main>
  );
}
