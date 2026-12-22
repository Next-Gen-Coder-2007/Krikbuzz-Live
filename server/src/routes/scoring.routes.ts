import { Router } from "express";
import { requireAdmin, requireAuth } from "../middleware/auth.middleware.js";
import {
  createMatchInnings,
  endMatchInnings,
  getMatchBallHistory,
  getMatchInnings,
  getMatchScorecard,
  listMatchInnings,
  recordMatchBall,
  updateNextBatter,
  updateNextBowler,
} from "../controllers/scoring.controller.js";

const router = Router();

// Authenticated read routes (fans + admins)
router.get("/:matchId/innings", requireAuth, listMatchInnings);
router.get("/:matchId/innings/:inningsNumber", requireAuth, getMatchInnings);
router.get("/:matchId/balls", requireAuth, getMatchBallHistory);
router.get("/:matchId/scorecard", requireAuth, getMatchScorecard);

// Admin-only scoring mutations
router.post("/:matchId/innings", requireAuth, requireAdmin, createMatchInnings);
router.post(
  "/:matchId/innings/:inningsNumber/balls",
  requireAuth,
  requireAdmin,
  recordMatchBall,
);
router.patch(
  "/:matchId/innings/:inningsNumber/batter",
  requireAuth,
  requireAdmin,
  updateNextBatter,
);
router.patch(
  "/:matchId/innings/:inningsNumber/bowler",
  requireAuth,
  requireAdmin,
  updateNextBowler,
);
router.patch(
  "/:matchId/innings/:inningsNumber/complete",
  requireAuth,
  requireAdmin,
  endMatchInnings,
);

export default router;
