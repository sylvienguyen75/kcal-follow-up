import type { MealId } from "./plan";
import type { MealLog } from "./logs";

export function emptyLog(mealId: MealId): MealLog {
  return {
    mealId,
    checkedItems: [],
    starchChoice: null,
    note: "",
    extras: [],
    validatedItems: [],
    validatedStarch: null,
    validatedExtras: [],
    mealValidated: false,
  };
}
