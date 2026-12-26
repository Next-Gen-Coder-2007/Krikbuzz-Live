import { Router } from "express";
import { demoLogin, getMe, login, logout, signup } from "../controllers/auth.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { authRateLimiter } from "../middleware/security.middleware.js";

const router = Router();

router.post("/signup", authRateLimiter, signup);
router.post("/login", authRateLimiter, login);
router.post("/demo", authRateLimiter, demoLogin);
router.get("/me", requireAuth, getMe);
router.post("/logout", logout);

export default router;
