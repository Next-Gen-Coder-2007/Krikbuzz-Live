import type { RequestHandler } from "express";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { z } from "zod";
import { User, type UserDocument } from "../models/user.model.js";

const USER_ROLES = ["fan", "admin"] as const;

const createUserSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(80, "Name must be 80 characters or fewer."),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(254),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters.")
    .max(128, "Password must be 128 characters or fewer."),
  role: z.enum(USER_ROLES).default("fan"),
});

const updateUserSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters.")
      .max(80, "Name must be 80 characters or fewer.")
      .optional(),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email("Enter a valid email address.")
      .max(254)
      .optional(),
    password: z
      .string()
      .refine(
        (val) => val === "" || (val.length >= 6 && val.length <= 128),
        "Password must be 6–128 characters.",
      )
      .optional(),
    role: z.enum(USER_ROLES).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update.",
  });

const listUsersQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  role: z.enum(USER_ROLES).optional(),
});

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getParamId(raw: string | string[] | undefined): string | null {
  if (typeof raw !== "string") return null;
  return mongoose.Types.ObjectId.isValid(raw) ? raw : null;
}

function formatUser(user: UserDocument) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export const listUsers: RequestHandler = async (req, res) => {
  const parsed = listUsersQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid query parameters.",
    });
    return;
  }

  const { search, role } = parsed.data;
  const filter: Record<string, unknown> = {};

  if (role) filter.role = role;

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ name: regex }, { email: regex }];
  }

  try {
    const users = await User.find(filter).sort({ createdAt: -1 });
    res.status(200).json({ users: users.map(formatUser) });
  } catch (err) {
    console.error("List users error:", err);
    res.status(500).json({ error: "Failed to fetch users." });
  }
};

export const getUserById: RequestHandler = async (req, res) => {
  const id = getParamId(req.params.id);
  if (!id) {
    res.status(400).json({ error: "Invalid user ID." });
    return;
  }

  try {
    const user = await User.findById(id);
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    res.status(200).json({ user: formatUser(user) });
  } catch (err) {
    console.error("Get user error:", err);
    res.status(500).json({ error: "Failed to fetch user." });
  }
};

export const createUser: RequestHandler = async (req, res) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid user data.",
    });
    return;
  }

  const { name, email, password, role } = parsed.data;

  try {
    const existing = await User.exists({ email });
    if (existing) {
      res.status(409).json({ error: "Email is already registered." });
      return;
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      role,
    });

    res.status(201).json({ user: formatUser(user) });
  } catch (err) {
    if (typeof err === "object" && err !== null && "code" in err && err.code === 11000) {
      res.status(409).json({ error: "Email is already registered." });
      return;
    }
    console.error("Create user error:", err);
    res.status(500).json({ error: "Failed to create user." });
  }
};

export const updateUser: RequestHandler = async (req, res) => {
  const id = getParamId(req.params.id);
  if (!id) {
    res.status(400).json({ error: "Invalid user ID." });
    return;
  }

  const parsed = updateUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid user data.",
    });
    return;
  }

  const data = parsed.data;
  const currentUserId = res.locals.user?.id as string | undefined;

  if (currentUserId === id && data.role && data.role !== "admin") {
    res.status(400).json({ error: "You cannot remove admin access from your own account." });
    return;
  }

  try {
    if (data.email) {
      const duplicate = await User.exists({ email: data.email, _id: { $ne: id } });
      if (duplicate) {
        res.status(409).json({ error: "Email is already registered." });
        return;
      }
    }

    const $set: Record<string, unknown> = {};
    if (data.name !== undefined) $set.name = data.name;
    if (data.email !== undefined) $set.email = data.email;
    if (data.role !== undefined) $set.role = data.role;
    if (data.password && data.password.length >= 6) {
      $set.password = await bcrypt.hash(data.password, 12);
    }

    if (Object.keys($set).length === 0) {
      res.status(400).json({ error: "Provide at least one field to update." });
      return;
    }

    const user = await User.findByIdAndUpdate(
      id,
      { $set },
      { returnDocument: "after", runValidators: true },
    );

    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    res.status(200).json({ user: formatUser(user) });
  } catch (err) {
    if (typeof err === "object" && err !== null && "code" in err && err.code === 11000) {
      res.status(409).json({ error: "Email is already registered." });
      return;
    }
    console.error("Update user error:", err);
    res.status(500).json({ error: "Failed to update user." });
  }
};

export const deleteUser: RequestHandler = async (req, res) => {
  const id = getParamId(req.params.id);
  if (!id) {
    res.status(400).json({ error: "Invalid user ID." });
    return;
  }

  const currentUserId = res.locals.user?.id as string | undefined;
  if (currentUserId === id) {
    res.status(400).json({ error: "You cannot delete your own account." });
    return;
  }

  try {
    const user = await User.findByIdAndDelete(id);
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    res.status(200).json({
      message: "User deleted successfully.",
      id: user._id.toString(),
    });
  } catch (err) {
    console.error("Delete user error:", err);
    res.status(500).json({ error: "Failed to delete user." });
  }
};
