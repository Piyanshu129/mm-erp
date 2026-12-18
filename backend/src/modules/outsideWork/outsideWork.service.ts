import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { NotFoundError } from "../../lib/errors";

// Work done and paid for without opening a job card: a jump start, an
// electrical fault on the road... The money counts as received (dashboard,
// profit, reports) on the date of the work.

export interface OutsideWorkInput {
  workDate?: string; // YYYY-MM-DD
  description: string;
  customerName?: string | null;
  mobile?: string | null;
  vehicleNumber?: string | null;
  amount: number;
  paymentMode?: string | null;
  reference?: string | null;
  receivedBy?: string | null;
  notes?: string | null;
}

const include = { createdBy: { select: { id: true, name: true } } } satisfies Prisma.OutsideWorkInclude;

function fields(input: OutsideWorkInput) {
  return {
    workDate: new Date(input.workDate ?? new Date().toLocaleDateString("en-CA")),
    description: input.description,
    customerName: input.customerName || null,
    mobile: input.mobile || null,
    vehicleNumber: input.vehicleNumber?.replace(/\s+/g, "").toUpperCase() || null,
    amount: input.amount,
    paymentMode: input.paymentMode || null,
    reference: input.reference || null,
    receivedBy: input.receivedBy || null,
    notes: input.notes || null,
  };
}

// One month's entries ("YYYY-MM"), newest first, with their total.
export async function listOutsideWork(month: string) {
  const [y, m] = month.split("-").map(Number);
  const entries = await prisma.outsideWork.findMany({
    where: { workDate: { gte: new Date(y, m - 1, 1), lt: new Date(y, m, 1) } },
    include,
    orderBy: [{ workDate: "desc" }, { id: "desc" }],
  });
  const total = Math.round(entries.reduce((t, e) => t + Number(e.amount), 0) * 100) / 100;
  return { entries, total };
}

export async function createOutsideWork(input: OutsideWorkInput, createdById: number) {
  return prisma.outsideWork.create({ data: { ...fields(input), createdById }, include });
}

async function assertExists(id: number) {
  if (!(await prisma.outsideWork.findUnique({ where: { id }, select: { id: true } }))) {
    throw new NotFoundError("Entry not found");
  }
}

export async function updateOutsideWork(id: number, input: OutsideWorkInput) {
  await assertExists(id);
  return prisma.outsideWork.update({ where: { id }, data: fields(input), include });
}

export async function deleteOutsideWork(id: number) {
  await assertExists(id);
  await prisma.outsideWork.delete({ where: { id } });
}
