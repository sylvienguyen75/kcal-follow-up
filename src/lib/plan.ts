export const MEAL_IDS = ["breakfast", "lunch", "snack", "dinner"] as const;
export type MealId = (typeof MEAL_IDS)[number];

export type StarchChoice = "feculent" | "pain";

export type PlanItem = {
  id: string;
  label: string;
  grams?: string;
  tone?: "protein" | "veg" | "neutral";
};

export type PlanMeal = {
  id: MealId;
  title: string;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  items: PlanItem[];
  starch?: boolean;
};

export const DAILY_TARGET = {
  kcal: 1500,
  protein: 141,
  fat: 47,
  carbs: 113,
};

export const PLAN: PlanMeal[] = [
  {
    id: "breakfast",
    title: "Petit déjeuner",
    kcal: 407,
    protein: 33.5,
    fat: 19.9,
    carbs: 23.2,
    items: [
      { id: "pain-40", label: "Pain complet", grams: "40 g" },
      { id: "oeufs-2", label: "Œufs", grams: "2" },
      { id: "jambon-100", label: "Jambon blanc", grams: "100 g", tone: "protein" },
    ],
  },
  {
    id: "lunch",
    title: "Déjeuner",
    kcal: 484,
    protein: 42.4,
    fat: 12.7,
    carbs: 43.8,
    starch: true,
    items: [
      { id: "legumes-200", label: "Légumes", grams: "200 g", tone: "veg" },
      { id: "viande-150", label: "Viande maigre cuite", grams: "150 g", tone: "protein" },
      { id: "huile-10", label: "Huile d'olive", grams: "10 g" },
    ],
  },
  {
    id: "snack",
    title: "En-cas",
    kcal: 114,
    protein: 22.5,
    fat: 1.9,
    carbs: 1.8,
    items: [{ id: "whey-30", label: "Whey", grams: "30 g" }],
  },
  {
    id: "dinner",
    title: "Dîner",
    kcal: 484,
    protein: 42.4,
    fat: 12.7,
    carbs: 43.8,
    starch: true,
    items: [
      { id: "legumes-200", label: "Légumes", grams: "200 g", tone: "veg" },
      { id: "viande-150", label: "Viande maigre cuite", grams: "150 g", tone: "protein" },
      { id: "huile-10", label: "Huile d'olive", grams: "10 g" },
    ],
  },
];

export const STARCH_OPTIONS: { id: StarchChoice; label: string; grams: string }[] = [
  { id: "feculent", label: "Féculent cuit", grams: "120 g" },
  { id: "pain", label: "Pain complet", grams: "60 g" },
];

export function mealById(id: MealId): PlanMeal {
  const meal = PLAN.find((entry) => entry.id === id);
  if (!meal) throw new Error("unknown meal");
  return meal;
}

export function allowedItemIds(meal: PlanMeal): string[] {
  return meal.items.map((item) => item.id);
}

export function isMealComplete(
  meal: PlanMeal,
  checkedItems: string[],
  starchChoice: StarchChoice | null,
): boolean {
  const checked = new Set(checkedItems);
  const itemsDone = meal.items.every((item) => checked.has(item.id));
  if (!meal.starch) return itemsDone;
  return itemsDone && starchChoice !== null;
}

export function mealProgress(
  meal: PlanMeal,
  checkedItems: string[],
  starchChoice: StarchChoice | null,
): { done: number; total: number } {
  const checked = new Set(checkedItems);
  const itemDone = meal.items.filter((item) => checked.has(item.id)).length;
  if (!meal.starch) return { done: itemDone, total: meal.items.length };
  return {
    done: itemDone + (starchChoice ? 1 : 0),
    total: meal.items.length + 1,
  };
}
