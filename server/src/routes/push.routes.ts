import { Router } from "express";
import { requireAuth } from "../middleware/auth.middleware.js";
import {
  getPushPublicKey,
  subscribePush,
  unsubscribePush,
} from "../controllers/push.controller.js";

const router = Router();

router.get("/public-key", requireAuth, getPushPublicKey);
router.post("/subscribe", requireAuth, subscribePush);
router.delete("/unsubscribe", requireAuth, unsubscribePush);

export default router;
