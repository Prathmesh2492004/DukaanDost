const express = require("express");
const { Op } = require("sequelize");
const { Notification } = require("../models");
const { can } = require("../config/permissions");

const router = express.Router();

// each kind of alert goes to the people who can act on it
const NEEDS = {
  low_stock: ["products.manage", "purchases", "stock.adjust"],
  expiry: ["products.manage", "purchases", "stock.adjust"],
  order: ["purchases"],
  khata: ["khata"],
  summary: ["reports"],
  expense: ["expenses"],
};

function visibleTypes(user) {
  if (user.role === "owner") return null; // everything
  return Object.keys(NEEDS).filter((type) => NEEDS[type].some((p) => can(user, p)));
}

const scope = (user, extra = {}) => {
  const types = visibleTypes(user);
  return types === null ? extra : { ...extra, type: { [Op.in]: types } };
};

router.get("/", async (req, res) => {
  const base = req.query.unread === "1" ? { isRead: false } : {};
  const [items, unread] = await Promise.all([
    Notification.findAll({ where: scope(req.user, base), order: [["createdAt", "DESC"], ["id", "DESC"]], limit: 100 }),
    Notification.count({ where: scope(req.user, { isRead: false }) }),
  ]);
  res.json({ items, unread });
});

router.get("/count", async (req, res) => {
  res.json({ unread: await Notification.count({ where: scope(req.user, { isRead: false }) }) });
});

router.post("/read-all", async (req, res) => {
  await Notification.update({ isRead: true }, { where: scope(req.user, { isRead: false }) });
  res.json({ unread: 0 });
});

router.post("/:id/read", async (req, res) => {
  await Notification.update({ isRead: true }, { where: scope(req.user, { id: req.params.id }) });
  res.json({ ok: true });
});

module.exports = router;
