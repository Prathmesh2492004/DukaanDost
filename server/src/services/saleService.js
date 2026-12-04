/*
 * All the billing rules live here instead of the route so they can be tested on
 * their own and reused by the seed script.
 */
const { Op } = require("sequelize");
const { sequelize, Product, Sale, SaleItem, StockMovement, KhataEntry, Customer } = require("../models");
const AppError = require("../utils/AppError");
const { round2, toNumber } = require("../utils/helpers");

const PAYMENT_MODES = ["cash", "upi", "card", "credit"];

// Prices are GST inclusive (like MRP), so we pull the tax out of the amount
const taxPart = (amount, rate) => (rate ? (amount * rate) / (100 + rate) : 0);

async function nextInvoiceNo(when, transaction) {
  const y = when.getFullYear();
  const m = String(when.getMonth() + 1).padStart(2, "0");
  const d = String(when.getDate()).padStart(2, "0");
  const prefix = `INV-${y}${m}${d}-`;

  const last = await Sale.findOne({
    where: { invoiceNo: { [Op.like]: `${prefix}%` } },
    order: [["invoiceNo", "DESC"]],
    attributes: ["invoiceNo"],
    transaction,
    lock: transaction ? transaction.LOCK.UPDATE : undefined,
  });
  const lastNo = last ? parseInt(last.invoiceNo.split("-").pop(), 10) : 0;
  return `${prefix}${String(lastNo + 1).padStart(4, "0")}`;
}

/**
 * items: [{ productId, qty, price? }]
 * Returns the created Sale. Throws AppError with a readable message on bad input.
 */
async function createSale({ items, paymentMode = "cash", customerId = null, discount = 0,
  amountPaid = 0, userId = null, when = new Date(), transaction = null }) {

  paymentMode = String(paymentMode || "cash").toLowerCase();
  if (!PAYMENT_MODES.includes(paymentMode)) throw new AppError("Unknown payment mode.");
  if (!Array.isArray(items) || items.length === 0) throw new AppError("The bill is empty. Add at least one item.");
  if (paymentMode === "credit" && !customerId) throw new AppError("Pick a customer for an udhaar (credit) bill.");

  // merge duplicate lines of the same product so the stock check is right
  const merged = new Map();
  for (const item of items) {
    const productId = parseInt(item.productId, 10);
    const qty = toNumber(item.qty, NaN);
    if (!productId || !Number.isFinite(qty)) throw new AppError("One of the items is not valid.");
    if (qty <= 0) throw new AppError("Quantity must be more than zero.");
    const line = merged.get(productId) || { qty: 0, price: item.price };
    line.qty += qty;
    merged.set(productId, line);
  }

  const run = async (t) => {
    if (customerId) {
      const customer = await Customer.findByPk(customerId, { transaction: t });
      if (!customer) throw new AppError("Customer not found.");
    }

    // lock the product rows so two counters can't sell the last packet twice
    const products = await Product.findAll({
      where: { id: [...merged.keys()], isActive: true },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    const byId = new Map(products.map((p) => [p.id, p]));

    const lines = [];
    for (const [productId, line] of merged) {
      const product = byId.get(productId);
      if (!product) throw new AppError("A product on this bill no longer exists.");
      const stock = Number(product.stock);
      if (stock < line.qty) {
        throw new AppError(`Only ${stock} ${product.unit} of ${product.name} left in stock.`);
      }
      const price = line.price === undefined || line.price === null || line.price === ""
        ? Number(product.sellPrice) : toNumber(line.price, -1);
      if (price < 0) throw new AppError("Price can't be negative.");
      lines.push({ product, qty: line.qty, price });
    }

    const subtotal = round2(lines.reduce((s, l) => s + l.qty * l.price, 0));
    const disc = round2(Math.max(0, toNumber(discount)));
    if (disc > subtotal) throw new AppError("Discount can't be more than the bill amount.");
    const total = round2(subtotal - disc);

    // discount lowers the taxable value too, so scale tax down proportionally
    const ratio = subtotal ? total / subtotal : 0;
    const taxTotal = round2(lines.reduce((s, l) => s + taxPart(l.qty * l.price, Number(l.product.gstRate)), 0) * ratio);

    let paid = total;
    if (paymentMode === "credit") {
      paid = round2(toNumber(amountPaid));
      if (paid < 0 || paid > total) throw new AppError("Advance paid should be between 0 and the bill total.");
    }

    const sale = await Sale.create({
      invoiceNo: await nextInvoiceNo(when, t),
      customerId: customerId || null,
      userId,
      subtotal, discount: disc, taxTotal, total, paymentMode,
      amountPaid: paid,
      billedAt: when,
    }, { transaction: t });

    await SaleItem.bulkCreate(lines.map((l) => ({
      saleId: sale.id,
      productId: l.product.id,
      productName: l.product.name,
      qty: l.qty,
      unitPrice: l.price,
      costPrice: l.product.costPrice,
      gstRate: l.product.gstRate,
      lineTotal: round2(l.qty * l.price),
    })), { transaction: t });

    for (const l of lines) {
      await l.product.decrement("stock", { by: l.qty, transaction: t });
    }
    await StockMovement.bulkCreate(lines.map((l) => ({
      productId: l.product.id, change: -l.qty, reason: "sale", note: sale.invoiceNo, createdAt: when,
    })), { transaction: t });

    const due = round2(total - paid);
    if (paymentMode === "credit" && due > 0) {
      await KhataEntry.create({
        customerId, saleId: sale.id, type: "credit", amount: due,
        note: `Bill ${sale.invoiceNo}`, entryAt: when,
      }, { transaction: t });
    }
    return sale;
  };

  if (transaction) return run(transaction);

  // two bills at the same second can grab the same invoice number - just try again
  for (let attempt = 1; ; attempt++) {
    try {
      return await sequelize.transaction(run);
    } catch (err) {
      if (err.name === "SequelizeUniqueConstraintError" && attempt < 3) continue;
      throw err;
    }
  }
}

// Cancel a bill: put stock back and remove the udhaar it created
async function voidSale(saleId) {
  return sequelize.transaction(async (t) => {
    const sale = await Sale.findByPk(saleId, {
      include: [{ model: SaleItem, as: "items" }], transaction: t, lock: t.LOCK.UPDATE,
    });
    if (!sale) throw new AppError("Bill not found.", 404);
    if (sale.status === "void") throw new AppError("This bill is already cancelled.");

    for (const item of sale.items) {
      await Product.increment("stock", { by: Number(item.qty), where: { id: item.productId }, transaction: t });
    }
    await StockMovement.bulkCreate(sale.items.map((i) => ({
      productId: i.productId, change: Number(i.qty), reason: "void", note: sale.invoiceNo,
    })), { transaction: t });
    await KhataEntry.destroy({ where: { saleId: sale.id }, transaction: t });
    sale.status = "void";
    await sale.save({ transaction: t });
    return sale;
  });
}

module.exports = { createSale, voidSale, taxPart, nextInvoiceNo, PAYMENT_MODES };
