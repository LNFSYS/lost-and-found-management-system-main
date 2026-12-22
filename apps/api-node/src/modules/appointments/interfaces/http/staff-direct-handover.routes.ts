import { Router } from "express";
import { z } from "zod";
import type { AuthMiddleware } from "../../../../shared/interfaces/http/auth.middleware.js";
import type { createAppointmentUseCases } from "../../application/appointment.use-cases.js";

const uuid = z.string().uuid();
const listQuerySchema = z.object({
  status: z.enum(["ALL", "AWAITING", "PENDING_OWNER", "COMPLETED", "DISPUTED", "CANCELLED"]).default("ALL"),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(12)
});
const inspectSchema = z.object({
  reason: z.string().trim().min(10, "Lý do truy cập cần ít nhất 10 ký tự").max(500).refine(v => !/[<>]/.test(v), "Không chấp nhận ký tự HTML")
}).strict();

export function createStaffDirectHandoverRoutes(
  service: ReturnType<typeof createAppointmentUseCases>,
  auth: AuthMiddleware
) {
  const routes = Router();
  routes.use(auth.requireAuth, auth.requireAnyRole("STAFF", "ADMIN"));
  routes.use((_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    res.vary("Authorization");
    next();
  });

  routes.get("/direct-handovers", (req, res, next) => {
    const run = async () => {
      const query = listQuerySchema.parse(req.query);
      res.json(await service.listDirectHandoversForStaff(req.auth!.sub, query));
    };
    void run().catch(next);
  });

  routes.post("/direct-handovers/:appointmentId/inspect", (req, res, next) => {
    const run = async () => {
      const appointmentId = uuid.parse(req.params.appointmentId);
      const body = inspectSchema.parse(req.body ?? {});
      res.json(await service.inspectDirectHandoverForStaff(req.auth!.sub, appointmentId, body.reason));
    };
    void run().catch(next);
  });

  return routes;
}
