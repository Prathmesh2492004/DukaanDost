const express = require("express");
const bcrypt = require("bcryptjs");
const rateLimit = require("express-rate-limit");
const { User } = require("../models");
const { signToken, requireAuth } = require("../middleware/auth");
const AppError = require("../utils/AppError");
const env = require("../config/env");

const router = express.Router();

// slow down password guessing
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.nodeEnv === "test" ? 1000 : 20,
  message: { error: "Too many login attempts. Please wait a few minutes." },
});

const { permissionsOf } = require("../config/permissions");

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, permissions: permissionsOf(u) });

function validateNewUser({ name, email, password }) {
  if (!name?.trim() || !email?.trim()) throw new AppError("Name and email are required.");
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new AppError("Please enter a valid email.");
  if (!password || password.length < 6) throw new AppError("Password should be at least 6 characters.");
}

// tells the login page whether to show "create owner account"
router.get("/setup-status", async (_req, res) => {
  res.json({ needsSetup: (await User.count()) === 0 });
});

// the very first account becomes the owner; after that only the owner can add staff
router.post("/setup", async (req, res) => {
  if ((await User.count()) > 0) throw new AppError("The shop is already set up. Please log in.", 403);
  validateNewUser(req.body);
  const user = await User.create({
    name: req.body.name.trim(),
    email: req.body.email.trim().toLowerCase(),
    passwordHash: await bcrypt.hash(req.body.password, 10),
    role: "owner",
  });
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

router.post("/login", loginLimiter, async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const user = await User.scope("withPassword").findOne({ where: { email } });
  const ok = user && (await bcrypt.compare(String(req.body.password || ""), user.passwordHash));
  if (!ok) throw new AppError("Email or password is wrong.", 401);
  if (!user.isActive) throw new AppError("This account has been disabled by the owner.", 403);

  user.lastLoginAt = new Date();
  await user.save();
  res.json({ token: signToken(user), user: publicUser(user) });
});

router.get("/me", requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

router.put("/password", requireAuth, async (req, res) => {
  const user = await User.scope("withPassword").findByPk(req.user.id);
  if (!(await bcrypt.compare(String(req.body.current || ""), user.passwordHash))) {
    throw new AppError("Current password is wrong.");
  }
  if (!req.body.next || req.body.next.length < 6) throw new AppError("New password should be at least 6 characters.");
  user.passwordHash = await bcrypt.hash(req.body.next, 10);
  await user.save();
  res.json({ message: "Password changed." });
});

module.exports = { router, validateNewUser, publicUser };
