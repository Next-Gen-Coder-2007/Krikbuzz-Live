import { Router } from "express";
import { getSettings, updateSettings } from "../controllers/settings.controller.js";
import { requireAdmin, requireAuth } from "../middleware/auth.middleware.js";

const router = Router();

router.get("/", requireAuth, requireAdmin, getSettings);
router.patch("/", requireAuth, requireAdmin, updateSettings);

export default router;
