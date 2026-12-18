import { Request, Response, Router } from "express";
import { z } from "zod";
import * as service from "./outsideWork.service";
import { authenticate } from "../../middleware/authenticate";
import { authorize } from "../../middleware/authorize";
import { requirePermission } from "../../middleware/requirePermission";
import { validateBody } from "../../middleware/validate";
import { asyncHandler } from "../../middleware/errorHandler";

const text = z.string().trim().max(500).nullable().optional();

const entrySchema = z.object({
  workDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD").optional(),
  description: z.string().trim().min(1, "Enter the work done").max(500),
  customerName: text,
  mobile: text,
  vehicleNumber: text,
  amount: z.coerce.number().positive("Enter the amount received").max(10000000),
  paymentMode: text,
  reference: text,
  receivedBy: text,
  notes: text,
});

export const outsideWorkRouter = Router();

outsideWorkRouter.use(authenticate);
const staff = requirePermission("INVOICES", "JOB_CARDS");

outsideWorkRouter.get(
  "/",
  staff,
  asyncHandler(async (req: Request, res: Response) => {
    const asked = String(req.query.month ?? "");
    const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) ? asked : new Date().toLocaleDateString("en-CA").slice(0, 7);
    res.json(await service.listOutsideWork(month));
  })
);
outsideWorkRouter.post(
  "/",
  staff,
  validateBody(entrySchema),
  asyncHandler(async (req: Request, res: Response) => {
    res.status(201).json({ entry: await service.createOutsideWork(req.body, req.user!.id) });
  })
);
// Correcting or removing money already recorded is admin-only.
outsideWorkRouter.patch(
  "/:id",
  authorize("ADMIN"),
  validateBody(entrySchema),
  asyncHandler(async (req: Request, res: Response) => {
    res.json({ entry: await service.updateOutsideWork(Number(req.params.id), req.body) });
  })
);
outsideWorkRouter.delete(
  "/:id",
  authorize("ADMIN"),
  asyncHandler(async (req: Request, res: Response) => {
    await service.deleteOutsideWork(Number(req.params.id));
    res.status(204).send();
  })
);
