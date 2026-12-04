const express = require("express");
const { Op } = require("sequelize");
const { Sale, SaleItem, Product, Customer, Expense } = require("../models");
const { dailyTotals } = require("../services/analytics");
const { taxPart } = require("../services/saleService");
const { round2, localDate, startOfDay, endOfDay, isValidDateStr } = require("../utils/helpers");

const router = express.Router();

function readRange(query) {
  let start = isValidDateStr(query.start) ? query.start : localDate().slice(0, 8) + "01";
  let end = isValidDateStr(query.end) ? query.end : localDate();
  if (start > end) [start, end] = [end, start];
  return { start, end };
}

// cost price includes GST; remove it so profit compares like with like
const costExTax = (item) => (Number(item.qty) * Number(item.costPrice) * 100) / (100 + Number(item.gstRate));

/** Profit & loss numbers for a date range. Also used by the dashboard. */
async function profitAndLoss(start, end) {
  const sales = await Sale.findAll({
    where: { status: "done", billedAt: { [Op.between]: [startOfDay(start), endOfDay(end)] } },
    include: [{ model: SaleItem, as: "items", include: [{ model: Product, attributes: ["category"] }] }],
  });
  const expenses = Number(await Expense.sum("amount", { where: { spentOn: { [Op.between]: [start, end] } } })) || 0;

  let revenue = 0, tax = 0, discount = 0, cogs = 0;
  const modes = {}, gst = {}, products = {}, categories = {};

  for (const s of sales) {
    const total = Number(s.total);
    revenue += total;
    tax += Number(s.taxTotal);
    discount += Number(s.discount);
    const m = (modes[s.paymentMode] ||= { mode: s.paymentMode, bills: 0, amount: 0 });
    m.bills += 1;
    m.amount += total;

    const ratio = Number(s.subtotal) ? total / Number(s.subtotal) : 0;
    for (const it of s.items) {
      const rate = Number(it.gstRate);
      const gross = Number(it.lineTotal) * ratio;
      const itemTax = taxPart(gross, rate);
      const cost = costExTax(it);
      const margin = gross - itemTax - cost;
      cogs += cost;

      const g = (gst[rate] ||= { rate, taxable: 0, tax: 0 });
      g.taxable += gross - itemTax;
      g.tax += itemTax;

      const p = (products[it.productId] ||= { name: it.productName, qty: 0, revenue: 0, margin: 0 });
      p.qty += Number(it.qty); p.revenue += gross; p.margin += margin;

      const catName = it.Product?.category || "General";
      const c = (categories[catName] ||= { category: catName, revenue: 0, margin: 0 });
      c.revenue += gross; c.margin += margin;
    }
  }

  const gross = revenue - tax - cogs;
  const r2 = (o, keys) => ({ ...o, ...Object.fromEntries(keys.map((k) => [k, round2(o[k])])) });
  return {
    bills: sales.length,
    revenue: round2(revenue), tax: round2(tax), discount: round2(discount), cogs: round2(cogs),
    grossProfit: round2(gross), expenses: round2(expenses), netProfit: round2(gross - expenses),
    marginPct: revenue - tax > 0 ? round2((100 * gross) / (revenue - tax)) : 0,
    avgBill: sales.length ? round2(revenue / sales.length) : 0,
    paymentModes: Object.values(modes).map((m) => r2(m, ["amount"])).sort((a, b) => b.amount - a.amount),
    gst: Object.values(gst).sort((a, b) => a.rate - b.rate)
      .map((g) => ({ rate: g.rate, taxable: round2(g.taxable), cgst: round2(g.tax / 2), sgst: round2(g.tax / 2), tax: round2(g.tax) })),
    topProducts: Object.values(products).sort((a, b) => b.revenue - a.revenue).slice(0, 10).map((p) => r2(p, ["revenue", "margin"])),
    categories: Object.values(categories).sort((a, b) => b.revenue - a.revenue).map((c) => r2(c, ["revenue", "margin"])),
  };
}

router.get("/", async (req, res) => {
  const { start, end } = readRange(req.query);
  const days = Math.min(366, Math.round((startOfDay(end) - startOfDay(start)) / 86400000) + 1);
  const [summary, chart] = await Promise.all([profitAndLoss(start, end), dailyTotals(days, end)]);
  res.json({ start, end, ...summary, chart });
});

const csvCell = (v) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

router.get("/export.csv", async (req, res) => {
  const { start, end } = readRange(req.query);
  const sales = await Sale.findAll({
    where: { billedAt: { [Op.between]: [startOfDay(start), endOfDay(end)] } },
    include: [{ model: Customer, attributes: ["name"] }],
    order: [["billedAt", "ASC"]],
  });
  const header = ["Invoice", "Date", "Customer", "Payment", "Subtotal", "Discount", "GST", "Total", "Paid", "Status"];
  const lines = sales.map((s) => [
    s.invoiceNo, new Date(s.billedAt).toLocaleString("en-IN"), s.Customer?.name || "Walk-in", s.paymentMode,
    s.subtotal, s.discount, s.taxTotal, s.total, s.amountPaid, s.status,
  ].map(csvCell).join(","));
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="sales_${start}_to_${end}.csv"`);
  res.send([header.join(","), ...lines].join("\n"));
});

module.exports = { router, profitAndLoss };
