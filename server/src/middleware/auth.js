const jwt = require("jsonwebtoken");
const env = require("../config/env");
const { User } = require("../models");
const AppError = require("../utils/AppError");
const { can, PERMISSIONS } = require("../config/permissions");

function signToken(user) {
  return jwt.sign({ id: user.id, role: user.role }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
}

async function requireAuth(req, _res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) throw new AppError("Please log in first.", 401);

  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    throw new AppError("Your session has expired. Please log in again.", 401);
  }

  // look the user up every time so a disabled staff account is locked out immediately
  const user = await User.findByPk(payload.id);
  if (!user || !user.isActive) throw new AppError("Account not found or disabled.", 401);
  req.user = user;
  next();
}

function requireOwner(req, _res, next) {
  if (req.user?.role !== "owner") throw new AppError("Only the shop owner can do this.", 403);
  next();
}

/**
 * requirePermission("purchases")            -> needs that permission
 * requirePermission("billing", "products.view") -> needs at least one of them
 */
function requirePermission(...perms) {
  return (req, _res, next) => {
    if (!perms.some((p) => can(req.user, p))) {
      const what = PERMISSIONS[perms[0]]?.label.toLowerCase() || "do this";
      throw new AppError(`You don't have permission to ${what}. Ask the shop owner.`, 403);
    }
    next();
  };
}

module.exports = { signToken, requireAuth, requireOwner, requirePermission };
