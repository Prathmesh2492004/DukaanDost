const express = require("express");
const bcrypt = require("bcryptjs");
const { User } = require("../models");
const { requireOwner } = require("../middleware/auth");
const AppError = require("../utils/AppError");
const { validateNewUser, publicUser } = require("./auth");
const { PERMISSIONS, STAFF_DEFAULTS } = require("../config/permissions");

const router = express.Router();
router.use(requireOwner);

// the list of switches shown on the Settings page
router.get("/permissions", (_req, res) => {
  res.json({
    defaults: STAFF_DEFAULTS,
    list: Object.entries(PERMISSIONS).map(([key, p]) => ({ key, label: p.label, group: p.group })),
  });
});

router.get("/", async (_req, res) => {
  const users = await User.findAll({ order: [["id", "ASC"]] });
  res.json(users.map((u) => ({ ...publicUser(u), isActive: u.isActive, lastLoginAt: u.lastLoginAt })));
});

router.post("/", async (req, res) => {
  validateNewUser(req.body);
  const user = await User.create({
    name: req.body.name.trim(),
    email: req.body.email.trim().toLowerCase(),
    passwordHash: await bcrypt.hash(req.body.password, 10),
    role: "staff",
    permissions: Array.isArray(req.body.permissions)
      ? JSON.stringify(req.body.permissions.filter((p) => PERMISSIONS[p]))
      : null,
  });
  res.status(201).json(publicUser(user));
});

// enable / disable a staff login, or change what they're allowed to do
router.patch("/:id", async (req, res) => {
  const user = await User.findByPk(req.params.id);
  if (!user) throw new AppError("User not found.", 404);
  if (user.role === "owner") throw new AppError("The owner account always has full access.");
  if (req.body.isActive !== undefined) user.isActive = Boolean(req.body.isActive);
  if (req.body.permissions !== undefined) {
    if (req.body.permissions === null) user.permissions = null; // back to defaults
    else if (Array.isArray(req.body.permissions)) {
      user.permissions = JSON.stringify([...new Set(req.body.permissions.filter((p) => PERMISSIONS[p]))]);
    } else throw new AppError("Permissions should be a list.");
  }
  await user.save();
  res.json({ ...publicUser(user), isActive: user.isActive });
});

module.exports = router;
