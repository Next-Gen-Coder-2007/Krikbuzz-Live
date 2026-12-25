import { Router } from "express";
import { getAdminQueueAnalytics, getAdminStats } from "../controllers/admin.controller.js";
import { requireAdmin, requireAuth } from "../middleware/auth.middleware.js";

const router = Router();

router.get("/", requireAuth, requireAdmin, (_req, res) => {
  res.status(200).json({
    message: "Admin access granted.",
    user: res.locals.user,
  });
});

router.get("/stats", requireAuth, requireAdmin, getAdminStats);
router.get("/queues", requireAuth, requireAdmin, getAdminQueueAnalytics);

export default router;
