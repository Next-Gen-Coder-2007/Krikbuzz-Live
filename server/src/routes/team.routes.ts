import { Router } from "express";
import { requireAdmin, requireAuth } from "../middleware/auth.middleware.js";
import {
  createTeam,
  deleteTeam,
  getTeamById,
  getTeamStats,
  listTeams,
  updateTeam,
} from "../controllers/team.controller.js";

const router = Router();

router.use(requireAuth, requireAdmin);

router.get("/", listTeams);
router.get("/:id/stats", getTeamStats);
router.get("/:id", getTeamById);
router.post("/", createTeam);
router.patch("/:id", updateTeam);
router.delete("/:id", deleteTeam);

export default router;
