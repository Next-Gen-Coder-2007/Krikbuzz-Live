import { Router } from "express";
import { requireAdmin, requireAuth } from "../middleware/auth.middleware.js";
import {
  createMatch,
  deleteMatch,
  getMatchById,
  listMatches,
  updateMatch,
} from "../controllers/match.controller.js";

const router = Router();

router.get("/", requireAuth, listMatches);
router.get("/:id", requireAuth, getMatchById);

router.post("/", requireAuth, requireAdmin, createMatch);
router.patch("/:id", requireAuth, requireAdmin, updateMatch);
router.delete("/:id", requireAuth, requireAdmin, deleteMatch);

export default router;
