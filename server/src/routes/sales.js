const express = require("express");
const { Op } = require("sequelize");
const { Sale, SaleItem, Customer, User } = require("../models");
const { createSale, voidSale, taxPart } = require("../services/saleService");
const { afterSale } = require("../services/automation");
const { getSettings } = require("../services/settingsService");
const AppError = require("../utils/AppError");
const { requirePermission: need } = require("../middleware/auth");
const { can } = require("../config/permissions");
const { localDate, addDays, startOfDay, endOfDay, isValidDateStr, round2, inr } = require("../utils/helpers");

const router = express.Router();

// checkout from the billing screen
router.post("/", need("billing"), async (req, res) => {
  const { paymentMode, customerId, amountPaid } = req.body;
  let { items, discount } = req.body;

  if (paymentMode === "credit" && !can(req.user, "udhaar.give")) {
    throw new AppError("You don't have permission to make udhaar bills. Ask the shop owner.", 403);
  }
  if (!can(req.user, "discount")) {
    if (Number(discount) > 0) throw new AppError("You don't have permission to give discounts. Ask the shop owner.", 403);
    discount = 0;
    // without permission the price always comes from the product list, whatever the screen sent
    items = (items || []).map(({ productId, qty }) => ({ productId, qty }));
  }
  const sale = await createSale({ items, paymentMode, customerId, discount, amountPaid, userId: req.user.id });
  res.status(201).json({ id: sale.id, invoiceNo: sale.invoiceNo });
  // don't make the counter wait for this
  afterSale((items || []).map((i) => i.productId)).catch((e) => console.error("[automation] afterSale", e));
});

router.get("/", need("billing", "sales.all"), async (req, res) => {
  const seeAll = can(req.user, "sales.all");
  // staff without "see all bills" only get their own bills from today
  const start = !seeAll ? localDate() : isValidDateStr(req.query.start) ? req.query.start : localDate(addDays(new Date(), -6));
  const end = !seeAll ? localDate() : isValidDateStr(req.query.end) ? req.query.end : localDate();
  const where = { billedAt: { [Op.between]: [startOfDay(start), endOfDay(end)] } };
  if (!seeAll) where.userId = req.user.id;
  if (req.query.mode) where.paymentMode = req.query.mode;
  if (req.query.q) {
    where[Op.or] = [
      { invoiceNo: { [Op.like]: `%${req.query.q}%` } },
      { "$Customer.name$": { [Op.like]: `%${req.query.q}%` } },
    ];
  }
  const sales = await Sale.findAll({
    where,
    include: [{ model: Customer, attributes: ["id", "name"] }],
    order: [["billedAt", "DESC"], ["id", "DESC"]],
    limit: 1000,
  });
  const total = round2(sales.filter((s) => s.status === "done").reduce((sum, s) => sum + Number(s.total), 0));
  res.json({ start, end, total, sales, ownOnly: !seeAll });
});

router.get("/:id", need("billing", "sales.all"), async (req, res) => {
  const sale = await Sale.findByPk(req.params.id, {
    include: [
      { model: SaleItem, as: "items" },
      { model: Customer, attributes: ["id", "name", "phone"] },
      { model: User, as: "cashier", attributes: ["name"] },
    ],
  });
  if (!sale) throw new AppError("Bill not found.", 404);
  if (!can(req.user, "sales.all") && sale.userId !== req.user.id) {
    throw new AppError("You can only open bills you made yourself.", 403);
  }

  // GST split by rate, needed on a proper tax invoice
  const ratio = Number(sale.subtotal) ? Number(sale.total) / Number(sale.subtotal) : 0;
  const gst = {};
  for (const it of sale.items) {
    const rate = Number(it.gstRate);
    if (!rate) continue;
    const gross = Number(it.lineTotal) * ratio;
    const tax = taxPart(gross, rate);
    gst[rate] = gst[rate] || { rate, taxable: 0, tax: 0 };
    gst[rate].taxable += gross - tax;
    gst[rate].tax += tax;
  }
  const gstSummary = Object.values(gst).map((g) => ({
    rate: g.rate, taxable: round2(g.taxable), cgst: round2(g.tax / 2), sgst: round2(g.tax / 2),
  }));

  // ready-made WhatsApp bill for the customer (digital bill, no paper needed)
  let whatsapp = null;
  if (sale.Customer?.phone && sale.status === "done") {
    const { shopName } = await getSettings();
    const lines = sale.items.map((i) => `${i.productName} x ${Number(i.qty)} = ${inr(i.lineTotal)}`).join("\n");
    const due = Number(sale.total) - Number(sale.amountPaid);
    const text = `${shopName}\nBill ${sale.invoiceNo}\n\n${lines}\n\nTotal: ${inr(sale.total)}` +
      (due > 0 ? `\nAdded to your khata: ${inr(due)}` : "") + "\n\nThank you, visit again!";
    whatsapp = `https://wa.me/91${sale.Customer.phone}?text=${encodeURIComponent(text)}`;
  }

  res.json({ sale, gstSummary, whatsapp });
});

router.post("/:id/void", need("sales.void"), async (req, res) => {
  const sale = await voidSale(req.params.id);
  res.json({ message: "Bill cancelled. Stock has been put back.", status: sale.status });
});

module.exports = router;
