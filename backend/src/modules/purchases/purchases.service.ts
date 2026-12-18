import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { NotFoundError, ConflictError } from "../../lib/errors";
import { PageParams, toSkipTake } from "../../lib/pagination";
import { formatItemCode } from "../../lib/itemCode";
import { addStock, takeStock, roundQty } from "../../lib/stock";
import { recordSupplierPaymentTx, SupplierPaymentInput } from "../suppliers/suppliers.service";

// SPARE_PART/PAINT/TOOL/ELECTRICAL/SETTINGS_ADJUSTMENTS are inventory types — they need an Item and add
// their quantity to its stock. The rest are plain business expenses with no
// stock implications at all.
export const INVENTORY_ITEM_TYPES = ["SPARE_PART", "PAINT", "TOOL", "ELECTRICAL", "SETTINGS_ADJUSTMENTS"] as const;
export const EXPENSE_ITEM_TYPES = ["TRAVEL", "PETROL", "FOOD", "RENT", "BILLS_UTILITIES", "OTHERS"] as const;
// Consumables such as paint, thinner or polish: bought and paid for, but not
// counted in stock. The item's name is typed in by hand (the description).
export const NON_INVENTORY_ITEM_TYPES = ["NON_INVENTORY"] as const;
export const PURCHASE_ITEM_TYPES = [...INVENTORY_ITEM_TYPES, ...NON_INVENTORY_ITEM_TYPES, ...EXPENSE_ITEM_TYPES] as const;
export const PURCHASE_CATEGORIES = ["INVENTORY", "NON_INVENTORY", "EXPENSE"] as const;

export type PurchaseItemType = (typeof PURCHASE_ITEM_TYPES)[number];

// Types kept for older purchases but no longer offered for new ones.
// Old entries of these stay as they are; no new ones.
export const RETIRED_ITEM_TYPES: readonly string[] = ["SETTINGS_ADJUSTMENTS", "PAINT"];
export type PurchaseCategory = (typeof PURCHASE_CATEGORIES)[number];

export interface NewItemInput {
  name: string;
  brand?: string;
  specification?: string;
  hsnCode?: string;
  gstRate?: number;
  category: string;
  uom: string;
  minStock?: number;
  vehicleMake?: string;
  vehicleModel?: string;
  variant?: string;
  photoUrl?: string;
}

// One line of a purchase entry. An inventory line references either an
// existing item (itemId) or registers a new one inline (newItem) — never
// both. An expense line has only a description and a cost.
export interface PurchaseLineInput {
  itemType: (typeof PURCHASE_ITEM_TYPES)[number];
  itemId?: number;
  newItem?: NewItemInput;
  description?: string;
  quantity: number;
  purchaseCost: number;
  sellingPrice?: number;
}

export interface PurchaseEntryInput {
  supplierId?: number;
  purchaseDate?: string;
  billUrl?: string;
  remarks?: string;
  lines: PurchaseLineInput[];
  // Paid to the supplier now, entered at the end of the purchase (optional —
  // leave it out for a purchase on credit). Goes on the supplier's account,
  // dated the purchase date, saved together with the purchase.
  payment?: Omit<SupplierPaymentInput, "paymentDate" | "proofUrl">;
  createdById: number;
}

const purchaseInclude = {
  supplier: true,
  item: true,
  createdBy: { select: { id: true, name: true } },
} as const;

export function isInventoryType(itemType: string): boolean {
  return (INVENTORY_ITEM_TYPES as readonly string[]).includes(itemType);
}

export function isNonInventoryType(itemType: string): boolean {
  return (NON_INVENTORY_ITEM_TYPES as readonly string[]).includes(itemType);
}

export function categoryOf(itemType: string): PurchaseCategory {
  if (isInventoryType(itemType)) return "INVENTORY";
  return isNonInventoryType(itemType) ? "NON_INVENTORY" : "EXPENSE";
}

const TYPES_BY_CATEGORY: Record<PurchaseCategory, readonly string[]> = {
  INVENTORY: INVENTORY_ITEM_TYPES,
  NON_INVENTORY: NON_INVENTORY_ITEM_TYPES,
  EXPENSE: EXPENSE_ITEM_TYPES,
};

function retiredMessage(itemType: string): string {
  return itemType === "PAINT"
    ? "Paint is no longer an inventory type — enter it under Non-Inventory Items"
    : "Settings & Adjustments is no longer a purchase type — choose another";
}

export interface PurchaseFilters {
  itemId?: number;
  month?: string; // YYYY-MM
  category?: PurchaseCategory;
  itemType?: PurchaseItemType;
}

export interface DateRange {
  start: Date;
  end: Date; // exclusive
}

// Calendar month in the server's own timezone (the workshop PC, IST), so a
// purchase dated the 1st lands in that month rather than the previous one.
export function monthRange(month: string): DateRange {
  const [year, m] = month.split("-").map(Number);
  return { start: new Date(year, m - 1, 1), end: new Date(year, m, 1) };
}

export interface PurchaseTotals {
  byType: Record<string, { count: number; total: number }>;
  inventoryTotal: number;
  nonInventoryTotal: number;
  expenseTotal: number;
  total: number;
}

// What was spent in a period, broken down by purchase type — a line's value
// is quantity × per-unit cost. Summed in the database, so it covers every
// purchase in the period, not just the page of rows being shown.
export async function purchaseTotals(range?: DateRange, itemId?: number): Promise<PurchaseTotals> {
  const conditions: Prisma.Sql[] = [];
  // purchase_date has no time zone. A Date passed here would arrive as a
  // time-zone-aware value and be shifted by the server's zone (IST), counting
  // today's purchases as yesterday's — so compare as plain timestamps.
  const plain = (d: Date) => d.toISOString().replace("Z", "");
  if (range) conditions.push(Prisma.sql`purchase_date >= ${plain(range.start)}::timestamp AND purchase_date < ${plain(range.end)}::timestamp`);
  if (itemId) conditions.push(Prisma.sql`item_id = ${itemId}`);
  const where = conditions.length ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}` : Prisma.empty;

  const rows = await prisma.$queryRaw<{ item_type: string; count: bigint; total: Prisma.Decimal }[]>`
    SELECT item_type, COUNT(*) AS count, COALESCE(SUM(quantity * purchase_cost), 0) AS total
    FROM purchases
    ${where}
    GROUP BY item_type
  `;

  const totals: PurchaseTotals = { byType: {}, inventoryTotal: 0, nonInventoryTotal: 0, expenseTotal: 0, total: 0 };
  for (const row of rows) {
    const total = Number(row.total);
    totals.byType[row.item_type] = { count: Number(row.count), total };
    const category = categoryOf(row.item_type);
    if (category === "INVENTORY") totals.inventoryTotal += total;
    else if (category === "NON_INVENTORY") totals.nonInventoryTotal += total;
    else totals.expenseTotal += total;
    totals.total += total;
  }
  return totals;
}

// The list is filtered by month, category and type, and paged. The summary
// covers the whole month for every type (not just the filtered rows), so
// the page can show the month's totals whichever filter is active.
export async function listPurchases(page: PageParams, filters: PurchaseFilters = {}) {
  const range = filters.month ? monthRange(filters.month) : undefined;

  const where: Prisma.PurchaseWhereInput = {};
  if (filters.itemId) where.itemId = filters.itemId;
  if (range) where.purchaseDate = { gte: range.start, lt: range.end };
  if (filters.itemType) {
    where.itemType = filters.itemType;
  } else if (filters.category) {
    where.itemType = { in: [...TYPES_BY_CATEGORY[filters.category]] };
  }

  const [total, purchases, summary] = await Promise.all([
    prisma.purchase.count({ where }),
    prisma.purchase.findMany({
      where,
      include: purchaseInclude,
      orderBy: [{ purchaseDate: "desc" }, { id: "desc" }],
      ...toSkipTake(page),
    }),
    purchaseTotals(range, filters.itemId),
  ]);
  return { total, purchases, summary };
}

// Every problem with a line is reported against its position in the form
// ("Item 2: ...") so the user can tell which of several lines to fix.
function validateLine(line: PurchaseLineInput, label: string) {
  if (!PURCHASE_ITEM_TYPES.includes(line.itemType)) {
    throw new ConflictError(`${label}: invalid item type ${line.itemType}`);
  }
  if (RETIRED_ITEM_TYPES.includes(line.itemType)) {
    throw new ConflictError(`${label}: ${retiredMessage(line.itemType)}`);
  }
  if (isInventoryType(line.itemType)) {
    if (!line.itemId && !line.newItem) {
      throw new ConflictError(`${label}: choose an existing item or enter a new one`);
    }
    if (line.itemId && line.newItem) {
      throw new ConflictError(`${label}: can't be both an existing item and a new item`);
    }
    if (line.sellingPrice != null && line.sellingPrice < line.purchaseCost) {
      throw new ConflictError(`${label}: MRP cannot be lower than purchase cost`);
    }
  } else if (isNonInventoryType(line.itemType)) {
    if (!line.description) throw new ConflictError(`${label}: enter the item name`);
  } else if (!line.description) {
    throw new ConflictError(`${label}: ${line.itemType.toLowerCase()} purchases must have a description`);
  }
}

// The single most business-critical operation in the system. One purchase
// entry (one supplier, one bill) can contain several lines, and the whole
// entry is saved atomically — every line or none. For each inventory line
// this: (a) registers the item first if it's new (Item Code derived from
// its own id, same as the Items page), (b) records the purchase with the
// next sticker range for that item (1.1–1.10, then 1.11… on the next
// purchase), and (c) adds the quantity to the item's stock. An expense line
// (Travel/Petrol/Food/Others) just records the cost — no item, no stock. A
// non-inventory line (paint, thinner...) records its name, quantity and
// cost per unit — no item and no stock either.
export async function createPurchaseEntry(input: PurchaseEntryInput) {
  if (input.lines.length === 0) {
    throw new ConflictError("Add at least one item to the purchase");
  }
  input.lines.forEach((line, i) => validateLine(line, `Item ${i + 1}`));

  // Parts and tools are bought from a supplier and go on their
  // account; an expense-only entry doesn't need one.
  if (!input.supplierId && input.lines.some((line) => isInventoryType(line.itemType))) {
    throw new ConflictError("Choose a supplier — spare parts and tools must come from a supplier");
  }

  // A purchase date is a calendar date, stored at midnight UTC (that's what
  // "YYYY-MM-DD" parses to). With none given it's today on the workshop's
  // calendar — stored the same way, so day-wise reports find it.
  const purchaseDate = new Date(`${input.purchaseDate?.slice(0, 10) ?? new Date().toLocaleDateString("en-CA")}T00:00:00Z`);

  return prisma.$transaction(async (tx) => {
    if (input.supplierId) {
      const supplier = await tx.supplier.findUnique({ where: { id: input.supplierId } });
      if (!supplier) throw new NotFoundError("Supplier not found");
    }

    const createdIds: number[] = [];

    for (const [i, line] of input.lines.entries()) {
      const label = `Item ${i + 1}`;
      const inventory = isInventoryType(line.itemType);

      let itemId: number | undefined;
      if (inventory && line.newItem) {
        const created = await tx.item.create({
          data: {
            name: line.newItem.name,
            brand: line.newItem.brand,
            specification: line.newItem.specification,
            hsnCode: line.newItem.hsnCode,
            gstRate: line.newItem.gstRate,
            category: line.newItem.category,
            uom: line.newItem.uom,
            minStock: line.newItem.minStock,
            vehicleMake: line.newItem.vehicleMake,
            vehicleModel: line.newItem.vehicleModel,
            variant: line.newItem.variant,
            photoUrl: line.newItem.photoUrl,
            itemCode: `PENDING-${Date.now()}-${i}`,
          },
        });
        await tx.item.update({
          where: { id: created.id },
          data: { itemCode: formatItemCode(created.id) },
        });
        itemId = created.id;
      } else if (inventory) {
        const item = await tx.item.findUnique({ where: { id: line.itemId! } });
        if (!item) throw new NotFoundError(`${label}: item not found`);
        itemId = item.id;
      }

      // Next sticker numbers for this item. The item row is locked first so
      // two purchases of the same item saved at once can't both take the
      // same numbers.
      let stickerFrom: number | undefined;
      let stickerTo: number | undefined;
      if (inventory && itemId != null) {
        await tx.$queryRaw`SELECT id FROM items WHERE id = ${itemId} FOR UPDATE`;
        const last = await tx.purchase.aggregate({ where: { itemId }, _max: { stickerTo: true } });
        stickerFrom = (last._max.stickerTo ?? 0) + 1;
        // One sticker per piece; a part piece (the 0.5 of 2.5 L) gets one too.
        stickerTo = stickerFrom + Math.ceil(line.quantity) - 1;
      }

      const purchase = await tx.purchase.create({
        data: {
          supplierId: input.supplierId,
          itemType: line.itemType,
          itemId,
          description: inventory ? undefined : line.description,
          quantity: inventory || isNonInventoryType(line.itemType) ? line.quantity : 1,
          purchaseCost: line.purchaseCost,
          sellingPrice: inventory ? line.sellingPrice : undefined,
          billUrl: input.billUrl,
          stickerFrom,
          stickerTo,
          remarks: input.remarks,
          purchaseDate,
          createdById: input.createdById,
        },
      });
      createdIds.push(purchase.id);

      if (inventory && itemId != null) {
        await addStock(tx, itemId, line.quantity);
        await tx.item.update({
          where: { id: itemId },
          data: {
            purchaseCost: line.purchaseCost,
            ...(line.sellingPrice != null ? { sellingPrice: line.sellingPrice } : {}),
          },
        });
      }
    }

    let payment = null;
    if (input.payment) {
      if (!input.supplierId) throw new ConflictError("A payment needs a supplier — expenses aren't on a supplier's account");
      payment = await recordSupplierPaymentTx(
        tx,
        input.supplierId,
        { ...input.payment, paymentDate: purchaseDate.toISOString() },
        input.createdById
      );
    }

    const purchases = await tx.purchase.findMany({
      where: { id: { in: createdIds } },
      include: purchaseInclude,
      orderBy: { id: "asc" },
    });
    return { purchases, payment };
  });
}

export interface PurchaseUpdateInput {
  purchaseDate?: string; // YYYY-MM-DD
  supplierId?: number | null;
  itemType?: PurchaseItemType;
  description?: string;
  quantity?: number;
  purchaseCost?: number;
  sellingPrice?: number | null;
  remarks?: string | null;
}

// Admin: correct a saved purchase line. The type can change within its
// category (not between inventory and miscellaneous), and the item stays the
// same. A new quantity moves the difference in or out of stock (it can't take
// out pieces already used on job cards) and resizes the sticker range, which
// is only possible while no later purchase of the item has taken the next
// sticker numbers. On the item's latest purchase, a new cost or MRP is copied
// to the item too.
export async function updatePurchase(id: number, input: PurchaseUpdateInput) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM purchases WHERE id = ${id} FOR UPDATE`;
    const purchase = await tx.purchase.findUnique({ where: { id }, include: { item: true } });
    if (!purchase) throw new NotFoundError("Purchase not found");
    const inventory = isInventoryType(purchase.itemType);

    const itemType = input.itemType ?? (purchase.itemType as PurchaseItemType);
    if (categoryOf(itemType) !== categoryOf(purchase.itemType)) {
      throw new ConflictError(
        "A purchase can't move between Inventory, Non-Inventory and Miscellaneous — pick a type in the same group"
      );
    }
    if (itemType !== purchase.itemType && RETIRED_ITEM_TYPES.includes(itemType)) {
      throw new ConflictError(retiredMessage(itemType));
    }

    const supplierId = input.supplierId === undefined ? purchase.supplierId : input.supplierId;
    if (inventory && !supplierId) throw new ConflictError("Spare parts and tools must come from a supplier");
    if (supplierId && supplierId !== purchase.supplierId) {
      const supplier = await tx.supplier.findUnique({ where: { id: supplierId } });
      if (!supplier) throw new NotFoundError("Supplier not found");
    }

    const purchaseCost = input.purchaseCost ?? Number(purchase.purchaseCost);
    const sellingPrice = !inventory
      ? null
      : input.sellingPrice === undefined
        ? purchase.sellingPrice != null
          ? Number(purchase.sellingPrice)
          : null
        : input.sellingPrice;
    if (sellingPrice != null && sellingPrice < purchaseCost) throw new ConflictError("MRP cannot be lower than purchase cost");

    const description = inventory ? null : (input.description ?? purchase.description ?? "").trim();
    const nonInventory = isNonInventoryType(purchase.itemType);
    if (!inventory && !description) {
      throw new ConflictError(nonInventory ? "Enter the item name" : "Enter what the expense was for");
    }

    let quantity = purchase.quantity;
    let stickerTo = purchase.stickerTo;
    // No stock behind a non-inventory line: its quantity just changes.
    if (nonInventory && input.quantity !== undefined) {
      quantity = roundQty(input.quantity);
      if (!(quantity > 0)) throw new ConflictError("Quantity must be more than 0");
    }
    if (inventory && input.quantity !== undefined && roundQty(input.quantity) !== purchase.quantity) {
      quantity = roundQty(input.quantity);
      if (!(quantity > 0)) throw new ConflictError("Quantity must be more than 0");
      const itemId = purchase.itemId!;
      await tx.$queryRaw`SELECT id FROM items WHERE id = ${itemId} FOR UPDATE`;
      const delta = roundQty(quantity - purchase.quantity);
      if (delta > 0) {
        await addStock(tx, itemId, delta);
      } else if (!(await takeStock(tx, itemId, -delta))) {
        const item = await tx.item.findUniqueOrThrow({ where: { id: itemId } });
        throw new ConflictError(
          `Only ${item.currentStock} ${item.uom} of ${item.itemCode} is in stock — the rest has been used on job cards, so the quantity can't go down by ${-delta}`
        );
      }
      if (purchase.stickerFrom != null && purchase.stickerTo != null) {
        const newTo = purchase.stickerFrom + Math.ceil(quantity) - 1;
        if (newTo !== purchase.stickerTo) {
          const later = await tx.purchase.findFirst({
            where: { itemId, id: { not: id }, stickerFrom: { gt: purchase.stickerTo } },
            orderBy: { stickerFrom: "asc" },
          });
          if (later) {
            throw new ConflictError(
              `Purchase #${later.id} of this item already has the next sticker numbers — the quantity can only change within ${Math.ceil(purchase.quantity)} pieces`
            );
          }
          stickerTo = newTo;
        }
      }
    }

    const purchaseDate = input.purchaseDate
      ? new Date(`${input.purchaseDate.slice(0, 10)}T00:00:00Z`)
      : purchase.purchaseDate;

    const updated = await tx.purchase.update({
      where: { id },
      data: {
        purchaseDate,
        supplierId,
        itemType,
        description,
        quantity,
        stickerTo,
        purchaseCost,
        sellingPrice,
        ...(input.remarks !== undefined ? { remarks: input.remarks?.trim() || null } : {}),
      },
      include: purchaseInclude,
    });

    if (inventory && purchase.itemId != null) {
      const latest = await tx.purchase.findFirst({ where: { itemId: purchase.itemId }, orderBy: { id: "desc" } });
      if (latest?.id === id) {
        await tx.item.update({
          where: { id: purchase.itemId },
          data: { purchaseCost, ...(sellingPrice != null ? { sellingPrice } : {}) },
        });
      }
    }
    return updated;
  });
}
