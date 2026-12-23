import { Router } from "express";
import { requireAuth } from "../middleware/auth.middleware.js";
import {
  createMatchPrediction,
  getMatchPredictions,
  getPredictionLeaderboard,
} from "../controllers/prediction.controller.js";

const router = Router();

// Mounted at /api/matches
router.get("/:matchId/predictions", requireAuth, getMatchPredictions);
router.post("/:matchId/predictions", requireAuth, createMatchPrediction);
router.get("/:matchId/leaderboard", requireAuth, getPredictionLeaderboard);

export const leaderboardRouter = Router();
leaderboardRouter.get("/leaderboard", requireAuth, getPredictionLeaderboard);

export default router;
