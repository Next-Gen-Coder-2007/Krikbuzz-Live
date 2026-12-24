import { Router } from "express";
import { requireAdmin, requireAuth } from "../middleware/auth.middleware.js";
import {
  getCommentaryAudio,
  getCommentaryStatus,
  getMatchCommentary,
  getMatchResultAudio,
} from "../controllers/commentary.controller.js";

const router = Router();

router.get("/:matchId/commentary", requireAuth, getMatchCommentary);
router.get("/:matchId/commentary/result-audio", requireAuth, getMatchResultAudio);
router.get("/:matchId/commentary/:commentaryId/audio", requireAuth, getCommentaryAudio);
router.get("/:matchId/commentary/status", requireAuth, requireAdmin, getCommentaryStatus);

export default router;
