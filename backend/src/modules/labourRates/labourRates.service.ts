import { prisma } from "../../lib/prisma";
import { ConflictError, NotFoundError } from "../../lib/errors";

// The labour rate list: each service has a rate per vehicle category (A to D;
// E, the luxury cars, is quoted by hand), and each car model has a category.

export const CATEGORIES = ["A", "B", "C", "D", "E"] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_NAMES: Record<Category, string> = {
  A: "Small / Entry Hatchback",
  B: "Premium Hatchback / Compact Sedan",
  C: "Sedan / Compact SUV / Mid-size",
  D: "SUV / MUV / Large Vehicle",
  E: "Luxury / Premium (quote by hand)",
};

export interface ServiceInput {
  code?: string;
  name: string;
  workContent?: string | null;
  rateA?: number | null;
  rateB?: number | null;
  rateC?: number | null;
  rateD?: number | null;
  notes?: string | null;
  isActive?: boolean;
}

export async function listServices(includeInactive: boolean) {
  return prisma.labourService.findMany({
    where: includeInactive ? {} : { isActive: true },
    orderBy: { code: "asc" },
  });
}

// LAB-091 and on: the next code after the highest one in use.
async function nextCode(): Promise<string> {
  const all = await prisma.labourService.findMany({ select: { code: true } });
  const highest = all.reduce((m, s) => Math.max(m, Number(s.code.replace(/\D/g, "")) || 0), 0);
  return `LAB-${String(highest + 1).padStart(3, "0")}`;
}

export async function createService(input: ServiceInput) {
  return prisma.labourService.create({ data: { ...input, code: input.code?.trim() || (await nextCode()) } });
}

export async function updateService(id: number, input: Partial<ServiceInput>) {
  if (!(await prisma.labourService.findUnique({ where: { id }, select: { id: true } }))) {
    throw new NotFoundError("Service not found");
  }
  return prisma.labourService.update({ where: { id }, data: input });
}

// Job cards copy the rate when labour is added, so deleting a service from
// the list never changes an existing job card or bill.
export async function deleteService(id: number) {
  if (!(await prisma.labourService.findUnique({ where: { id }, select: { id: true } }))) {
    throw new NotFoundError("Service not found");
  }
  await prisma.labourService.delete({ where: { id } });
}

export async function deleteVehicleCategory(id: number) {
  if (!(await prisma.vehicleCategory.findUnique({ where: { id }, select: { id: true } }))) {
    throw new NotFoundError("Car not found");
  }
  await prisma.vehicleCategory.delete({ where: { id } });
}

export async function listVehicleCategories(q?: string) {
  return prisma.vehicleCategory.findMany({
    where: q
      ? { OR: [{ make: { contains: q, mode: "insensitive" } }, { model: { contains: q, mode: "insensitive" } }] }
      : {},
    orderBy: [{ make: "asc" }, { model: "asc" }],
  });
}

export async function createVehicleCategory(input: { make: string; model: string; category: Category }) {
  const exists = await prisma.vehicleCategory.findUnique({
    where: { make_model: { make: input.make, model: input.model } },
  });
  if (exists) throw new ConflictError(`${input.make} ${input.model} is already in the list`);
  return prisma.vehicleCategory.create({ data: input });
}

export async function updateVehicleCategory(id: number, input: { category?: Category; isActive?: boolean }) {
  if (!(await prisma.vehicleCategory.findUnique({ where: { id }, select: { id: true } }))) {
    throw new NotFoundError("Vehicle not found in the list");
  }
  return prisma.vehicleCategory.update({ where: { id }, data: input });
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9+]+/g, " ").trim();

// "Maruti" and "Maruti Suzuki" are the same make.
function sameMake(a: string, b: string): boolean {
  return a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `);
}

// A vehicle's category from the list, by make and model: the exact model, or
// else the longest listed model its own model begins with ("Swift VXI" is a
// Swift). null when it isn't in the list; staff then pick the category.
export async function categoryForVehicle(vehicleId: number) {
  const vehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId }, select: { make: true, model: true } });
  if (!vehicle) throw new NotFoundError("Vehicle not found");
  const make = norm(vehicle.make);
  const model = norm(vehicle.model);
  const listed = (await prisma.vehicleCategory.findMany({ where: { isActive: true } })).filter((v) => sameMake(norm(v.make), make));
  const exact = listed.find((v) => norm(v.model) === model);
  const prefix = listed
    .filter((v) => model.startsWith(`${norm(v.model)} `))
    .sort((a, b) => b.model.length - a.model.length)[0];
  const found = exact ?? prefix ?? null;
  return { category: found ? (found.category as Category) : null, matched: found ? `${found.make} ${found.model}` : null };
}
