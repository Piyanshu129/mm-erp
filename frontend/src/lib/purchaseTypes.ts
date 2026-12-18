// Mirrors backend/src/modules/purchases/purchases.service.ts.
export const INVENTORY_TYPES = ["SPARE_PART", "PAINT", "TOOL", "ELECTRICAL", "SETTINGS_ADJUSTMENTS"] as const;
// Paint, thinner, polish...: bought but not counted in stock; the name is typed in.
export const NON_INVENTORY_TYPES = ["NON_INVENTORY"] as const;
export const EXPENSE_TYPES = ["TRAVEL", "PETROL", "FOOD", "RENT", "BILLS_UTILITIES", "OTHERS"] as const;

export type PurchaseCategory = "INVENTORY" | "NON_INVENTORY" | "EXPENSE";

// Kept for older purchases, no longer offered for new ones.
export const RETIRED_TYPES: readonly string[] = ["SETTINGS_ADJUSTMENTS", "PAINT"];

// The types to choose from: the category's, less retired ones (unless it's
// the one already chosen, on an older purchase).
export function selectableTypes(category: PurchaseCategory, current?: string): string[] {
  return typesIn(category).filter((t) => !RETIRED_TYPES.includes(t) || t === current);
}

export const TYPE_LABELS: Record<string, string> = {
  SPARE_PART: "Spare Part",
  PAINT: "Paint",
  TOOL: "Tool",
  ELECTRICAL: "Electrical",
  SETTINGS_ADJUSTMENTS: "Settings & Adjustments",
  NON_INVENTORY: "Non-Inventory Item",
  TRAVEL: "Travel",
  PETROL: "Petrol",
  FOOD: "Food",
  RENT: "Rent",
  BILLS_UTILITIES: "Bills / Utilities",
  OTHERS: "Others",
};

export const CATEGORY_LABELS: Record<PurchaseCategory, string> = {
  INVENTORY: "Inventory",
  NON_INVENTORY: "Non-Inventory Items",
  EXPENSE: "Miscellaneous",
};

export function isInventoryType(t: string): boolean {
  return (INVENTORY_TYPES as readonly string[]).includes(t);
}

export function isNonInventoryType(t: string): boolean {
  return (NON_INVENTORY_TYPES as readonly string[]).includes(t);
}

export function categoryOf(t: string): PurchaseCategory {
  if (isInventoryType(t)) return "INVENTORY";
  return isNonInventoryType(t) ? "NON_INVENTORY" : "EXPENSE";
}

export function typesIn(category: PurchaseCategory): readonly string[] {
  if (category === "INVENTORY") return INVENTORY_TYPES;
  return category === "NON_INVENTORY" ? NON_INVENTORY_TYPES : EXPENSE_TYPES;
}

export interface PurchaseTotals {
  byType: Record<string, { count: number; total: number }>;
  inventoryTotal: number;
  nonInventoryTotal: number;
  expenseTotal: number;
  total: number;
}
