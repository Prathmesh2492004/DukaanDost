const express = require("express");
const { Op, col, fn, where: sqlWhere } = require("sequelize");
const { sequelize, Product, StockMovement, Supplier } = require("../models");
const { ensureBarcode, lookupBarcode } = require("../services/barcode");
const automation = require("../services/automation");
const { requirePermission: need } = require("../middleware/auth");
const { can, canSeeCost } = require("../config/permissions");

// staff who don't buy stock or see the books don't get cost prices (that's the shop's margin)
function forUser(req, product) {
  const data = product.toJSON ? product.toJSON() : { ...product };
  if (!canSeeCost(req.user)) delete data.costPrice;
  return data;
}
const AppError = require("../utils/AppError");
const { toNumber } = require("../utils/helpers");

const router = express.Router();

const UNITS = ["pcs", "kg", "g", "litre", "ml", "packet", "box", "dozen"];
const GST_RATES = [0, 5, 12, 18, 28];

function readProduct(body) {
  const data = {
    name: String(body.name || "").trim(),
    sku: String(body.sku || "").trim() || null,
    category: String(body.category || "").trim() || "General",
    unit: UNITS.includes(body.unit) ? body.unit : "pcs",
    costPrice: toNumber(body.costPrice),
    sellPrice: toNumber(body.sellPrice),
    gstRate: toNumber(body.gstRate),
    reorderLevel: toNumber(body.reorderLevel, 5),
    supplierId: parseInt(body.supplierId, 10) || null,
  };
  if (!data.name) throw new AppError("Product name is required.");
  if (data.sellPrice <= 0) throw new AppError("Selling price should be more than zero.");
  if (data.costPrice < 0 || data.reorderLevel < 0) throw new AppError("Prices and levels can't be negative.");
  if (!GST_RATES.includes(data.gstRate)) throw new AppError("GST rate should be 0, 5, 12, 18 or 28.");
  return data;
}

async function findActive(id) {
  const product = await Product.findOne({ where: { id, isActive: true } });
  if (!product) throw new AppError("Product not found.", 404);
  return product;
}

router.get("/meta", need("products.view", "products.manage", "billing"), async (_req, res) => {
  const cats = await Product.findAll({
    attributes: [[fn("DISTINCT", col("category")), "category"]],
    where: { isActive: true }, order: [["category", "ASC"]], raw: true,
  });
  res.json({ units: UNITS, gstRates: GST_RATES, categories: cats.map((c) => c.category) });
});

router.get("/", need("products.view", "products.manage"), async (req, res) => {
  const { q, category, low } = req.query;
  const where = { isActive: true };
  if (q) where[Op.or] = [{ name: { [Op.like]: `%${q}%` } }, { sku: { [Op.like]: `%${q}%` } }];
  if (category) where.category = category;
  if (low === "1") where[Op.and] = [sqlWhere(col("stock"), Op.lte, col("reorderLevel"))];
  const products = await Product.findAll({
    where, order: [["name", "ASC"]], include: [{ model: Supplier, as: "supplier", attributes: ["id", "name"] }],
  });
  res.json(products.map((p) => forUser(req, p)));
});

// used by the billing screen; an exact barcode match comes first
router.get("/search", need("billing", "products.view"), async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (!q) return res.json([]);
  const rows = await Product.findAll({
    attributes: ["id", "name", "sku", "unit", "sellPrice", "gstRate", "stock"],
    where: { isActive: true, [Op.or]: [{ name: { [Op.like]: `%${q}%` } }, { sku: q }, { sku: { [Op.like]: `${q}%` } }] },
    order: [["name", "ASC"]],
    limit: 20,
  });
  const rank = (p) => (p.sku === q ? 0 : p.name.toLowerCase().startsWith(q.toLowerCase()) ? 1 : 2);
  res.json(rows.sort((a, b) => rank(a) - rank(b)).slice(0, 10));
});

/**
 * Scan result. Known barcode -> the product with its stock status.
 * Unknown -> tries Open Food Facts so the "add product" form can fill itself in.
 */
router.get("/barcode/:code", need("billing", "products.view"), async (req, res) => {
  const code = String(req.params.code).trim();
  const product = await Product.findOne({
    where: { sku: code, isActive: true }, include: [{ model: Supplier, as: "supplier", attributes: ["id", "name"] }],
  });
  if (product) {
    const stock = Number(product.stock);
    const status = stock <= 0 ? "out" : stock <= Number(product.reorderLevel) ? "low" : "ok";
    const lastSold = await sequelize.models.SaleItem.findOne({
      where: { productId: product.id }, order: [["id", "DESC"]],
      include: [{ model: sequelize.models.Sale, attributes: ["billedAt"] }],
    });
    return res.json({ found: true, product: forUser(req, product), status, lastSoldAt: lastSold?.Sale?.billedAt || null });
  }
  // only worth looking up online for someone who's allowed to add the product
  const canAdd = can(req.user, "products.manage");
  res.json({ found: false, code, canAdd, suggestion: canAdd ? await lookupBarcode(code) : null });
});

// gives every product without a barcode its own printable code
router.post("/generate-barcodes", need("products.manage"), async (_req, res) => {
  const missing = await Product.findAll({ where: { isActive: true, [Op.or]: [{ sku: null }, { sku: "" }] } });
  for (const p of missing) {
    p.sku = null;
    await ensureBarcode(p);
  }
  res.json({ updated: missing.length });
});

router.get("/:id", need("products.view", "products.manage", "billing"), async (req, res) => {
  const product = await findActive(req.params.id);
  const showHistory = ["products.manage", "stock.adjust", "purchases"].some((p) => can(req.user, p));
  const movements = showHistory
    ? await StockMovement.findAll({ where: { productId: product.id }, order: [["id", "DESC"]], limit: 15 })
    : [];
  res.json({ product: forUser(req, product), movements });
});

router.post("/", need("products.manage"), async (req, res) => {
  const data = readProduct(req.body);
  const opening = Math.max(0, toNumber(req.body.stock));
  const product = await sequelize.transaction(async (t) => {
    const p = await Product.create({ ...data, stock: opening }, { transaction: t });
    await ensureBarcode(p, t); // no barcode on the pack? we make one so it can still be scanned
    if (opening) {
      await StockMovement.create({ productId: p.id, change: opening, reason: "opening", note: "Opening stock" }, { transaction: t });
    }
    return p;
  });
  res.status(201).json(product);
});

router.put("/:id", need("products.manage"), async (req, res) => {
  const product = await findActive(req.params.id);
  // stock is never edited directly - only through sales, purchases and adjustments
  await product.update(readProduct(req.body));
  await ensureBarcode(product); // barcode cleared? give it a new one
  res.json(product);
});

router.post("/:id/adjust", need("stock.adjust"), async (req, res) => {
  const change = toNumber(req.body.change);
  const note = String(req.body.reason || "").trim() || "Manual adjustment";
  if (!change) throw new AppError("Enter a number other than zero.");

  const product = await sequelize.transaction(async (t) => {
    const p = await Product.findOne({ where: { id: req.params.id, isActive: true }, transaction: t, lock: t.LOCK.UPDATE });
    if (!p) throw new AppError("Product not found.", 404);
    if (Number(p.stock) + change < 0) throw new AppError("That would make stock negative.");
    await p.increment("stock", { by: change, transaction: t });
    await StockMovement.create({ productId: p.id, change, reason: "adjustment", note }, { transaction: t });
    return p.reload({ transaction: t });
  });
  automation.afterSale([product.id]).catch(() => {}); // same low-stock check as after a bill
  res.json(product);
});

// soft delete - old bills still point at this product
router.delete("/:id", need("products.manage"), async (req, res) => {
  const product = await findActive(req.params.id);
  product.isActive = false;
  await product.save();
  res.json({ message: `${product.name} removed.` });
});

module.exports = router;
