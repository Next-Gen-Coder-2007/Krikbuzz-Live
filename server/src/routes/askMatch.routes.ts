import { Router } from "express";
import { requireAuth } from "../middleware/auth.middleware.js";
import {
  askMatch,
  getAskAnswerAudio,
  getMatchInningsSummary,
} from "../controllers/askMatch.controller.js";

const router = Router();

router.post("/:matchId/ask", requireAuth, askMatch);
router.post("/:matchId/ask/audio", requireAuth, getAskAnswerAudio);
router.get("/:matchId/innings/:inningsNumber/summary", requireAuth, getMatchInningsSummary);

export default router;
