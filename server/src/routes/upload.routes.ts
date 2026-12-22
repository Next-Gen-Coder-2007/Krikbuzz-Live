import { Router } from "express";
import { requireAdmin, requireAuth } from "../middleware/auth.middleware.js";
import {
  deleteImage,
  getImage,
  uploadImage,
  uploadImageMiddleware,
} from "../controllers/upload.controller.js";

const router = Router();

router.get("/:id", getImage);
router.post("/", requireAuth, requireAdmin, uploadImageMiddleware, uploadImage);
router.delete("/:id", requireAuth, requireAdmin, deleteImage);

export default router;
