import { Router } from "express";
import { requireAdmin, requireAuth } from "../middleware/auth.middleware.js";
import {
  createChatMessage,
  deleteModerationMessage,
  listModerationMessages,
  updateModerationMessage,
} from "../controllers/moderation.controller.js";

const router = Router();

router.post("/messages", requireAuth, createChatMessage);
router.get("/messages", requireAuth, requireAdmin, listModerationMessages);
router.patch("/messages/:id", requireAuth, requireAdmin, updateModerationMessage);
router.delete("/messages/:id", requireAuth, requireAdmin, deleteModerationMessage);

export default router;
