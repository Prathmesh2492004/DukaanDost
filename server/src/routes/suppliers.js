const express = require("express");
const { fn, col } = require("sequelize");
const { Supplier, Purchase, PurchaseItem, Product } = require("../models");
const { createPurchase } = require("../services/purchaseService");
const { requirePermission: need } = require("../middleware/auth");
const AppError = require("../utils/AppError");
const { cleanPhone } = require("../utils/helpers");

const suppliers = express.Router();
const purchases = express.Router();

// product form needs the list too (to pick a usual supplier)
suppliers.get("/", need("purchases", "products.manage"), async (_req, res) => {
  const list = await Supplier.findAll({ order: [["name", "ASC"]], raw: true });
  const stats = await Purchase.findAll({
    attributes: ["supplierId", [fn("COUNT", col("id")), "bills"], [fn("SUM", col("total")), "purchased"],
      [fn("MAX", col("purchasedAt")), "lastPurchase"]],
    group: ["supplierId"], raw: true,
  });
  const bySupplier = Object.fromEntries(stats.map((s) => [s.supplierId, s]));
  res.json(list.map((s) => ({
    ...s,
    bills: Number(bySupplier[s.id]?.bills || 0),
    purchased: Number(bySupplier[s.id]?.purchased || 0),
    lastPurchase: bySupplier[s.id]?.lastPurchase || null,
  })));
});

suppliers.post("/", need("purchases"), async (req, res) => {
  const name = String(req.body.name || "").trim();
  if (!name) throw new AppError("Supplier name is required.");
  const supplier = await Supplier.create({
    name, phone: cleanPhone(req.body.phone) || null, address: String(req.body.address || "").trim() || null,
  });
  res.status(201).json(supplier);
});

purchases.get("/", async (_req, res) => {
  const list = await Purchase.findAll({
    include: [{ model: Supplier, attributes: ["name"] }, { model: PurchaseItem, as: "items", attributes: ["id"] }],
    order: [["purchasedAt", "DESC"]], limit: 200,
  });
  res.json(list.map((p) => ({ ...p.toJSON(), itemCount: p.items.length, items: undefined })));
});

// stock goes up and the cost price updates to what was paid this time
purchases.post("/", async (req, res) => {
  const purchase = await createPurchase({ supplierId: req.body.supplierId, billNo: req.body.billNo, items: req.body.items || [] });
  res.status(201).json(purchase);
});

purchases.get("/:id", async (req, res) => {
  const purchase = await Purchase.findByPk(req.params.id, {
    include: [
      { model: Supplier, attributes: ["name", "phone"] },
      { model: PurchaseItem, as: "items", include: [{ model: Product, attributes: ["name", "unit"] }] },
    ],
  });
  if (!purchase) throw new AppError("Purchase not found.", 404);
  res.json(purchase);
});

module.exports = { suppliers, purchases };
