const express = require("express");
const { sequelize, PurchaseOrder, PurchaseOrderItem, Product, Supplier } = require("../models");
const { createPurchase } = require("../services/purchaseService");
const { getSettings } = require("../services/settingsService");
const { purchaseOrders: autoGenerate } = require("../services/automation");
const AppError = require("../utils/AppError");
const { toNumber, round2, inr } = require("../utils/helpers");

const router = express.Router();

const withItems = {
  include: [
    { model: Supplier, attributes: ["id", "name", "phone"] },
    { model: PurchaseOrderItem, as: "items", include: [{ model: Product, attributes: ["id", "name", "unit", "stock", "sku"] }] },
  ],
};

const orderTotal = (po) => round2(po.items.reduce((s, i) => s + Number(i.qty) * Number(i.costPrice), 0));

async function load(id) {
  const po = await PurchaseOrder.findByPk(id, withItems);
  if (!po) throw new AppError("Order not found.", 404);
  return po;
}

router.get("/", async (req, res) => {
  const where = req.query.status ? { status: req.query.status } : {};
  const list = await PurchaseOrder.findAll({ where, ...withItems, order: [["createdAt", "DESC"], ["id", "DESC"]], limit: 200 });
  res.json(list.map((po) => ({ ...po.toJSON(), itemCount: po.items.length, total: orderTotal(po), items: undefined })));
});

// "make orders now" button - same thing the morning job does
router.post("/generate", async (_req, res) => {
  res.json({ message: await autoGenerate() });
});

router.get("/:id", async (req, res) => {
  const po = await load(req.params.id);
  res.json({ ...po.toJSON(), total: orderTotal(po) });
});

// edit quantities / supplier of a draft
router.put("/:id", async (req, res) => {
  const po = await load(req.params.id);
  if (!["draft", "sent"].includes(po.status)) throw new AppError("This order is already closed.");
  await sequelize.transaction(async (t) => {
    if (req.body.supplierId !== undefined) po.supplierId = req.body.supplierId || null;
    if (req.body.note !== undefined) po.note = req.body.note;
    await po.save({ transaction: t });
    if (Array.isArray(req.body.items)) {
      await PurchaseOrderItem.destroy({ where: { purchaseOrderId: po.id }, transaction: t });
      const items = req.body.items
        .map((i) => ({ purchaseOrderId: po.id, productId: i.productId, qty: toNumber(i.qty), costPrice: toNumber(i.costPrice) }))
        .filter((i) => i.productId && i.qty > 0);
      if (!items.length) throw new AppError("An order needs at least one item.");
      await PurchaseOrderItem.bulkCreate(items, { transaction: t });
    }
  });
  const fresh = await load(po.id);
  res.json({ ...fresh.toJSON(), total: orderTotal(fresh) });
});

// prepares the WhatsApp message for the supplier and marks the order as sent
router.post("/:id/send", async (req, res) => {
  const po = await load(req.params.id);
  if (po.status === "received" || po.status === "cancelled") throw new AppError("This order is already closed.");
  const { shopName, shopAddress } = await getSettings();
  const lines = po.items.map((i, n) => `${n + 1}. ${i.Product.name} - ${Number(i.qty)} ${i.Product.unit}`).join("\n");
  const text = `Namaste${po.Supplier ? " " + po.Supplier.name : ""} ji,\n\nOrder from ${shopName}` +
    `${shopAddress ? ` (${shopAddress})` : ""}, order no. PO-${po.id}:\n\n${lines}\n\n` +
    `Approx. value: ${inr(orderTotal(po))}\nPlease confirm the delivery date. Dhanyavaad!`;
  po.status = "sent";
  po.sentAt = new Date();
  await po.save();
  res.json({
    status: po.status,
    text,
    whatsapp: po.Supplier?.phone ? `https://wa.me/91${po.Supplier.phone}?text=${encodeURIComponent(text)}` : null,
  });
});

// goods arrived: becomes a purchase (stock goes up), quantities can differ from what was ordered
router.post("/:id/receive", async (req, res) => {
  const po = await load(req.params.id);
  if (po.status === "received" || po.status === "cancelled") throw new AppError("This order is already closed.");
  const items = Array.isArray(req.body.items) && req.body.items.length
    ? req.body.items
    : po.items.map((i) => ({ productId: i.productId, qty: i.qty, costPrice: i.costPrice }));

  const purchase = await sequelize.transaction(async (t) => {
    const p = await createPurchase({ supplierId: po.supplierId, billNo: req.body.billNo || `PO-${po.id}`, items }, t);
    po.status = "received";
    po.receivedAt = new Date();
    po.purchaseId = p.id;
    await po.save({ transaction: t });
    return p;
  });
  res.json({ status: "received", purchaseId: purchase.id });
});

router.post("/:id/cancel", async (req, res) => {
  const po = await load(req.params.id);
  if (po.status === "received") throw new AppError("A received order can't be cancelled.");
  po.status = "cancelled";
  await po.save();
  res.json({ status: po.status });
});

module.exports = router;
