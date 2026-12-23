import { Router } from "express";
import { requireAdmin, requireAuth } from "../middleware/auth.middleware.js";
import {
  getSimulatorStatus,
  restartSimulator,
  startSimulator,
  stopSimulator,
} from "../controllers/simulator.controller.js";

const router = Router();

router.use(requireAuth, requireAdmin);

router.get("/status", getSimulatorStatus);
router.post("/start", startSimulator);
router.post("/stop", stopSimulator);
router.post("/restart", restartSimulator);

// Mounted at /api/matches for admin-only POST /api/matches/:matchId/simulate
export const matchSimulateRouter = Router();
matchSimulateRouter.post("/:matchId/simulate", requireAuth, requireAdmin, startSimulator);

export default router;
