import { Router } from "express";
import { requireAdmin, requireAuth } from "../middleware/auth.middleware.js";
import {
  createPlayer,
  deletePlayer,
  getPlayerById,
  getPlayerStats,
  listPlayers,
  updatePlayer,
} from "../controllers/player.controller.js";

const router = Router();

router.use(requireAuth, requireAdmin);

router.get("/", listPlayers);
router.get("/:id/stats", getPlayerStats);
router.get("/:id", getPlayerById);
router.post("/", createPlayer);
router.patch("/:id", updatePlayer);
router.delete("/:id", deletePlayer);

export default router;
