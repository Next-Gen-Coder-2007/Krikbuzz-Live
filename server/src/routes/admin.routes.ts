import { Router } from "express";
import { requireAdmin, requireAuth } from "../middleware/auth.middleware.js";

const router = Router();

router.get("/", requireAuth, requireAdmin, (_req, res) => {
  res.status(200).json({
    message: "Admin access granted.",
    user: res.locals.user,
  });
});

export default router;
