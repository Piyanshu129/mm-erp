import { Request, Response, Router } from "express";
import { z } from "zod";
import * as service from "./labourRates.service";
import { CATEGORIES } from "./labourRates.service";
import { authenticate } from "../../middleware/authenticate";
import { authorize } from "../../middleware/authorize";
import { requirePermission } from "../../middleware/requirePermission";
import { validateBody } from "../../middleware/validate";
import { asyncHandler } from "../../middleware/errorHandler";

const rate = z.coerce.number().min(0).max(1000000).nullable().optional();
const text = z.string().trim().max(500).nullable().optional();

const serviceSchema = z.object({
  code: z.string().trim().max(20).optional(),
  name: z.string().trim().min(1, "Enter the service name").max(200),
  workContent: text,
  rateA: rate,
  rateB: rate,
  rateC: rate,
  rateD: rate,
  notes: text,
  isActive: z.boolean().optional(),
});
const categorySchema = z.enum(CATEGORIES);

export const labourRatesRouter = Router();
labourRatesRouter.use(authenticate);
// Anyone who works on job cards can read the list; only an admin changes it.
const read = requirePermission("JOB_CARDS");

labourRatesRouter.get(
  "/services",
  read,
  asyncHandler(async (req: Request, res: Response) => {
    res.json({ services: await service.listServices(req.query.all === "1"), categories: service.CATEGORY_NAMES });
  })
);
labourRatesRouter.post(
  "/services",
  authorize("ADMIN"),
  validateBody(serviceSchema),
  asyncHandler(async (req: Request, res: Response) => {
    res.status(201).json({ service: await service.createService(req.body) });
  })
);
labourRatesRouter.patch(
  "/services/:id",
  authorize("ADMIN"),
  validateBody(serviceSchema.partial()),
  asyncHandler(async (req: Request, res: Response) => {
    res.json({ service: await service.updateService(Number(req.params.id), req.body) });
  })
);
labourRatesRouter.delete(
  "/services/:id",
  authorize("ADMIN"),
  asyncHandler(async (req: Request, res: Response) => {
    await service.deleteService(Number(req.params.id));
    res.json({ ok: true });
  })
);

labourRatesRouter.get(
  "/vehicles",
  read,
  asyncHandler(async (req: Request, res: Response) => {
    const q = typeof req.query.q === "string" && req.query.q.trim() ? req.query.q.trim() : undefined;
    res.json({ vehicles: await service.listVehicleCategories(q) });
  })
);
labourRatesRouter.post(
  "/vehicles",
  authorize("ADMIN"),
  validateBody(z.object({ make: z.string().trim().min(1), model: z.string().trim().min(1), category: categorySchema })),
  asyncHandler(async (req: Request, res: Response) => {
    res.status(201).json({ vehicle: await service.createVehicleCategory(req.body) });
  })
);
labourRatesRouter.patch(
  "/vehicles/:id",
  authorize("ADMIN"),
  validateBody(z.object({ category: categorySchema.optional(), isActive: z.boolean().optional() })),
  asyncHandler(async (req: Request, res: Response) => {
    res.json({ vehicle: await service.updateVehicleCategory(Number(req.params.id), req.body) });
  })
);
labourRatesRouter.delete(
  "/vehicles/:id",
  authorize("ADMIN"),
  asyncHandler(async (req: Request, res: Response) => {
    await service.deleteVehicleCategory(Number(req.params.id));
    res.json({ ok: true });
  })
);

// Which category one of our vehicles falls in.
labourRatesRouter.get(
  "/category-for-vehicle/:vehicleId",
  read,
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await service.categoryForVehicle(Number(req.params.vehicleId)));
  })
);
