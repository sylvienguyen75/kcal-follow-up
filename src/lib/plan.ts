export const MEAL_IDS = ["breakfast", "lunch", "snack", "dinner"] as const;
export type MealId = (typeof MEAL_IDS)[number];

export type StarchChoice = "feculent" | "pain";

export type PlanItem = {
  id: string;
  label: string;
  grams?: string;
  kcal: number;
  tone?: "protein" | "veg" | "neutral";
};

export type ExtraFood = {
  id: string;
  name: string;
  grams: number;
  kcal: number;
  quantity?: number;
  kcalPer100?: number;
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
    title: "Breakfast",
    kcal: 327,
    protein: 33.5,
    fat: 19.9,
    carbs: 23.2,
    items: [
      { id: "pain-40", label: "Whole wheat bread", grams: "40 g", kcal: 100 },
      { id: "oeufs-2", label: "Eggs", grams: "2", kcal: 156 },
      { id: "jambon-100", label: "Carré frais 0% & tuna", grams: "60 g", kcal: 71, tone: "protein" },
    ],
  },
  {
    id: "lunch",
    title: "Lunch",
    kcal: 484,
    protein: 42.4,
    fat: 12.7,
    carbs: 43.8,
    starch: true,
    items: [
      { id: "legumes-200", label: "Vegetables", grams: "200 g", kcal: 50, tone: "veg" },
      { id: "viande-150", label: "Cooked lean meat", grams: "150 g", kcal: 230, tone: "protein" },
      { id: "huile-10", label: "Olive oil", grams: "10 g", kcal: 88 },
    ],
  },
  {
    id: "snack",
    title: "Snack",
    kcal: 114,
    protein: 22.5,
    fat: 1.9,
    carbs: 1.8,
    items: [{ id: "whey-30", label: "Whey", grams: "30 g", kcal: 114 }],
  },
  {
    id: "dinner",
    title: "Dinner",
    kcal: 484,
    protein: 42.4,
    fat: 12.7,
    carbs: 43.8,
    starch: true,
    items: [
      { id: "legumes-200", label: "Vegetables", grams: "200 g", kcal: 50, tone: "veg" },
      { id: "viande-150", label: "Cooked lean meat", grams: "150 g", kcal: 230, tone: "protein" },
      { id: "huile-10", label: "Olive oil", grams: "10 g", kcal: 88 },
    ],
  },
];

export const STARCH_OPTIONS: { id: StarchChoice; label: string; grams: string; kcal: number }[] = [
  { id: "feculent", label: "Cooked starch", grams: "120 g", kcal: 130 },
  { id: "pain", label: "Whole wheat bread", grams: "60 g", kcal: 150 },
];

const FOOD_KCAL_PER_100G: { match: string; kcal: number }[] = [
  { match: "olive oil", kcal: 884 },
  { match: "oil", kcal: 884 },
  { match: "whey", kcal: 380 },
  { match: "bread", kcal: 250 },
  { match: "chicken", kcal: 165 },
  { match: "salmon", kcal: 200 },
  { match: "fish", kcal: 120 },
  { match: "ham", kcal: 110 },
  { match: "egg", kcal: 140 },
  { match: "rice", kcal: 130 },
  { match: "pasta", kcal: 150 },
  { match: "potato", kcal: 80 },
  { match: "yogurt", kcal: 60 },
  { match: "banana", kcal: 87.6 },
  { match: "banane", kcal: 87.6 },
  { match: "apple", kcal: 52 },
  { match: "pomme", kcal: 52 },
  { match: "pear", kcal: 56.6 },
  { match: "poire", kcal: 56.6 },
  { match: "kiwi", kcal: 60.9 },
  { match: "vegetable", kcal: 30 },
  { match: "salad", kcal: 20 },
];

// Average edible fruit: USDA medium weights, energy from ANSES Ciqual 2025.
// Banana flesh 87.6 kcal/100 g, pear with skin 56.6, kiwi flesh 60.9.
const FOOD_PORTION: { match: string; grams: number; kcal?: number; kcalPer100?: number }[] = [
  { match: "banana", grams: 118, kcalPer100: 87.6 },
  { match: "banane", grams: 118, kcalPer100: 87.6 },
  { match: "apple", grams: 182, kcal: 95 },
  { match: "pomme", grams: 182, kcal: 95 },
  { match: "pear", grams: 178, kcalPer100: 56.6 },
  { match: "poire", grams: 178, kcalPer100: 56.6 },
  { match: "kiwi", grams: 69, kcalPer100: 60.9 },
  { match: "orange", grams: 131, kcal: 62 },
  { match: "egg", grams: 50, kcal: 72 },
  { match: "oeuf", grams: 50, kcal: 72 },
  { match: "yogurt", grams: 125, kcal: 75 },
  { match: "yaourt", grams: 125, kcal: 75 },
];

function foodNameMatches(name: string, match: string): boolean {
  const escaped = match.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^\\p{L}])${escaped}s?(?:$|[^\\p{L}])`, "u").test(name);
}

function portionEnergy(entry: { grams: number; kcal?: number; kcalPer100?: number }): number {
  if (entry.kcalPer100 != null) return (entry.kcalPer100 * entry.grams) / 100;
  return entry.kcal ?? 0;
}

export function kcalForGrams(kcalPer100: number, grams: number): number {
  return Math.max(1, Math.round((kcalPer100 * grams) / 100));
}

export function estimateFoodKcal(name: string, grams: number): number {
  const normalized = name.trim().toLowerCase();
  const found = FOOD_KCAL_PER_100G.find((entry) => foodNameMatches(normalized, entry.match));
  const per100 = found?.kcal ?? 120;
  return Math.max(1, Math.round((per100 * grams) / 100));
}

export function estimateFoodPortion(name: string): { grams: number; kcal: number } {
  const normalized = name.trim().toLowerCase();
  const found = FOOD_PORTION.find((entry) => foodNameMatches(normalized, entry.match));
  if (found) return { grams: found.grams, kcal: portionEnergy(found) };
  const grams = 100;
  return { grams, kcal: estimateFoodKcal(name, grams) };
}

export function estimateFoodByQuantity(name: string, quantity: number): { grams: number; kcal: number } {
  const portion = estimateFoodPortion(name);
  return {
    grams: Math.max(1, Math.round(portion.grams * quantity)),
    kcal: Math.max(1, Math.round(portion.kcal * quantity)),
  };
}

export function starchKcal(choice: StarchChoice | null): number {
  return STARCH_OPTIONS.find((option) => option.id === choice)?.kcal ?? 0;
}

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

export function validatedMealKcal(
  meal: PlanMeal,
  validatedItems: string[],
  validatedStarch: StarchChoice | null,
  extras: ExtraFood[],
  validatedExtras: string[],
): number {
  const items = new Set(validatedItems);
  const extraIds = new Set(validatedExtras);
  const itemKcal = meal.items.filter((item) => items.has(item.id)).reduce((sum, item) => sum + item.kcal, 0);
  const extraKcal = extras.filter((extra) => extraIds.has(extra.id)).reduce((sum, extra) => sum + extra.kcal, 0);
  return itemKcal + extraKcal + (meal.starch ? starchKcal(validatedStarch) : 0);
}


