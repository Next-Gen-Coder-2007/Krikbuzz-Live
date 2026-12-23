import { Router } from "express";
import { requireAuth } from "../middleware/auth.middleware.js";
import { askMatch } from "../controllers/askMatch.controller.js";

const router = Router();

router.post("/:matchId/ask", requireAuth, askMatch);

export default router;
