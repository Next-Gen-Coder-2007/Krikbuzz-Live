import { Router } from "express";
import { requireAdmin, requireAuth } from "../middleware/auth.middleware.js";
import {
  createChatMessage,
  deleteModerationMessage,
  listMatchChat,
  listModerationMessages,
  postMatchChat,
  updateModerationMessage,
} from "../controllers/moderation.controller.js";

const router = Router();

router.post("/messages", requireAuth, createChatMessage);
router.get("/messages", requireAuth, requireAdmin, listModerationMessages);
router.patch("/messages/:id", requireAuth, requireAdmin, updateModerationMessage);
router.delete("/messages/:id", requireAuth, requireAdmin, deleteModerationMessage);

// Mounted at /api/matches for /api/matches/:matchId/chat
export const matchChatRouter = Router();
matchChatRouter.get("/:matchId/chat", requireAuth, listMatchChat);
matchChatRouter.post("/:matchId/chat", requireAuth, postMatchChat);

export default router;
