import { Readable } from "node:stream";
import type { RequestHandler } from "express";
import mongoose from "mongoose";
import multer from "multer";

const BUCKET_NAME = "images";
const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

function getBucket(): mongoose.mongo.GridFSBucket {
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error("MongoDB connection is not ready.");
  }
  return new mongoose.mongo.GridFSBucket(db, { bucketName: BUCKET_NAME });
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new Error("Only PNG, JPEG, WebP, and GIF images are allowed."));
      return;
    }
    cb(null, true);
  },
});

export const uploadImageMiddleware: RequestHandler = (req, res, next) => {
  upload.single("image")(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        res.status(400).json({ error: "Image must be 2 MB or smaller." });
        return;
      }
      res.status(400).json({ error: err.message });
      return;
    }
    const message = err instanceof Error ? err.message : "Invalid image upload.";
    res.status(400).json({ error: message });
  });
};

export const uploadImage: RequestHandler = async (req, res) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: "No image file provided." });
    return;
  }

  try {
    const bucket = getBucket();
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
    const filename = `${Date.now()}-${safeName || "image"}`;

    const uploadStream = bucket.openUploadStream(filename, {
      metadata: {
        contentType: file.mimetype,
        originalName: safeName,
        size: file.size,
      },
    });

    await new Promise<void>((resolve, reject) => {
      Readable.from(file.buffer)
        .pipe(uploadStream)
        .on("error", reject)
        .on("finish", () => resolve());
    });

    const id = uploadStream.id.toString();
    const host = req.get("host");
    const url = `${req.protocol}://${host}/api/uploads/${id}`;

    res.status(201).json({
      id,
      url,
      contentType: file.mimetype,
      size: file.size,
    });
  } catch (err) {
    console.error("GridFS upload error:", err);
    res.status(500).json({ error: "Failed to upload image." });
  }
};

export const getImage: RequestHandler = async (req, res) => {
  const rawId = req.params.id;
  if (typeof rawId !== "string" || !mongoose.Types.ObjectId.isValid(rawId)) {
    res.status(400).json({ error: "Invalid image ID." });
    return;
  }

  try {
    const bucket = getBucket();
    const objectId = new mongoose.Types.ObjectId(rawId);
    const files = await bucket.find({ _id: objectId }).limit(1).toArray();
    const file = files[0];

    if (!file) {
      res.status(404).json({ error: "Image not found." });
      return;
    }

    const contentType =
      (file.metadata as { contentType?: string } | undefined)?.contentType ||
      "application/octet-stream";

    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("X-Content-Type-Options", "nosniff");

    const downloadStream = bucket.openDownloadStream(objectId);
    downloadStream.on("error", (err) => {
      console.error("GridFS stream error:", err);
      if (!res.headersSent) {
        res.status(404).json({ error: "Image not found." });
      }
    });
    downloadStream.pipe(res);
  } catch (err) {
    console.error("GridFS fetch error:", err);
    res.status(500).json({ error: "Failed to fetch image." });
  }
};

export const deleteImage: RequestHandler = async (req, res) => {
  const rawId = req.params.id;
  if (typeof rawId !== "string" || !mongoose.Types.ObjectId.isValid(rawId)) {
    res.status(400).json({ error: "Invalid image ID." });
    return;
  }

  try {
    const bucket = getBucket();
    const objectId = new mongoose.Types.ObjectId(rawId);
    const files = await bucket.find({ _id: objectId }).limit(1).toArray();
    if (files.length === 0) {
      res.status(404).json({ error: "Image not found." });
      return;
    }

    await bucket.delete(objectId);
    res.status(200).json({ message: "Image deleted.", id: rawId });
  } catch (err) {
    console.error("GridFS delete error:", err);
    res.status(500).json({ error: "Failed to delete image." });
  }
};
