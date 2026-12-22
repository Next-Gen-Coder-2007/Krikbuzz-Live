import { Router } from "express";
import { requireAdmin, requireAuth } from "../middleware/auth.middleware.js";
import {
  getCommentaryStatus,
  getMatchCommentary,
} from "../controllers/commentary.controller.js";

const router = Router();

router.get("/:matchId/commentary", requireAuth, getMatchCommentary);
router.get("/:matchId/commentary/status", requireAuth, requireAdmin, getCommentaryStatus);

export default router;
