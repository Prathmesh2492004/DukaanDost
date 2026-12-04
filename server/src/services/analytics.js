/*
 * The "smart" part of DukaanDost.
 *
 * Kept in plain JavaScript with no ML library so it runs anywhere. The methods are
 * simple but suit small, noisy daily shop data:
 *   - Holt's linear exponential smoothing with a damped trend for demand
 *   - day-of-week factors because kirana sales jump on weekends
 *   - a backtest on last week (WAPE) so we know how far to trust the numbers
 *   - ABC (Pareto) analysis to see which products actually bring in the money
 */
const { Op } = require("sequelize");
const { Sale, SaleItem, Product } = require("../models");
const { localDate, startOfDay, endOfDay, addDays } = require("../utils/helpers");

// ------------------------------------------------------------------ forecasting

/**
 * Damped-trend Holt smoothing. Returns `horizon` future values, never negative.
 * alpha/beta are low on purpose: reacting fast to one good day made the backtest
 * worse on shop data (tried a small grid on the demo data).
 */
function holtForecast(series, horizon = 7, alpha = 0.1, beta = 0.02, phi = 0.9) {
  if (!series.length) return Array(horizon).fill(0);
  if (series.length === 1) return Array(horizon).fill(Math.max(series[0], 0));

  let level = series[0];
  let trend = series[1] - series[0];
  for (const x of series.slice(1)) {
    const prevLevel = level;
    level = alpha * x + (1 - alpha) * (level + phi * trend);
    trend = beta * (level - prevLevel) + (1 - beta) * phi * trend;
  }

  const out = [];
  let damp = 0;
  for (let h = 1; h <= horizon; h++) {
    damp += phi ** h;
    out.push(Math.max(0, level + damp * trend));
  }
  return out;
}

/** How busy each weekday is compared to an average day. series[last] belongs to lastDay. */
function weekdayFactors(series, lastDay) {
  const totals = Array(7).fill(0);
  const counts = Array(7).fill(0);
  const n = series.length;
  for (let i = 0; i < n; i++) {
    const wd = addDays(lastDay, -(n - 1 - i)).getDay();
    totals[wd] += series[i];
    counts[wd] += 1;
  }
  const overall = n ? series.reduce((a, b) => a + b, 0) / n : 0;
  return totals.map((t, wd) => {
    if (overall <= 0 || !counts[wd]) return 1;
    const raw = t / counts[wd] / overall;
    return 0.7 * raw + 0.3; // shrink towards 1 so one crazy Sunday doesn't distort everything
  });
}

function forecastNextDays(series, lastDay, horizon = 7) {
  const base = holtForecast(series, horizon);
  const factors = weekdayFactors(series, lastDay);
  return base.map((v, h) => v * factors[addDays(lastDay, h + 1).getDay()]);
}

// ------------------------------------------------------------------ data loading

/** Sale lines (with their bill time) between two dates, inclusive. */
async function saleLines(fromDate, toDate) {
  return SaleItem.findAll({
    attributes: ["productId", "productName", "qty", "lineTotal"],
    include: [{
      model: Sale, attributes: ["billedAt"], required: true,
      where: { status: "done", billedAt: { [Op.between]: [startOfDay(fromDate), endOfDay(toDate)] } },
    }],
    raw: true,
    nest: true,
  });
}

/** { productId: [qtyDay1 ... qtyDayN] } with zeros on quiet days. */
async function dailySalesByProduct(days, endDay) {
  const start = localDate(addDays(startOfDay(endDay), -(days - 1)));
  const startMs = startOfDay(start).getTime();
  const rows = await saleLines(start, endDay);
  const data = {};
  for (const r of rows) {
    const idx = Math.round((startOfDay(localDate(r.Sale.billedAt)).getTime() - startMs) / 86400000);
    if (idx < 0 || idx >= days) continue;
    if (!data[r.productId]) data[r.productId] = Array(days).fill(0);
    data[r.productId][idx] += Number(r.qty);
  }
  return data;
}

// ------------------------------------------------------------------ insights

async function restockPlan({ leadDays = 3, coverDays = 7, historyDays = 56 } = {}) {
  // today isn't over yet, so learn from the days up to yesterday
  const yesterday = localDate(addDays(new Date(), -1));
  const lastDay = startOfDay(yesterday);
  const history = await dailySalesByProduct(historyDays, yesterday);
  const products = await Product.findAll({ where: { isActive: true }, order: [["name", "ASC"]] });

  const priority = { out: 0, reorder: 1, soon: 2, ok: 3, dead: 4 };
  const plan = products.map((p) => {
    const series = history[p.id] || Array(historyDays).fill(0);
    const stock = Number(p.stock);
    const sold30 = series.slice(-30).reduce((a, b) => a + b, 0);
    const next7 = forecastNextDays(series, lastDay, 7).reduce((a, b) => a + b, 0);
    const perDay = next7 / 7;
    const daysLeft = perDay > 0.01 ? stock / perDay : null;
    const need = perDay * (leadDays + coverDays) - stock;
    const suggested = need > 0 ? Math.ceil(need) : 0;

    let status = "ok";
    if (stock <= 0) status = "out";
    else if (sold30 === 0) status = "dead";
    else if (daysLeft !== null && daysLeft <= leadDays) status = "reorder";
    else if ((daysLeft !== null && daysLeft <= leadDays + 4) || stock <= Number(p.reorderLevel)) status = "soon";

    return {
      productId: p.id, name: p.name, unit: p.unit, stock,
      costPrice: Number(p.costPrice),
      sold30: round1(sold30), next7: round1(next7), perDay: round1(perDay),
      daysLeft: daysLeft === null ? null : round1(daysLeft),
      suggested, status, stockValue: stock * Number(p.costPrice),
    };
  });

  plan.sort((a, b) => priority[a.status] - priority[b.status] || (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999));
  return plan;
}

/**
 * Hide the last week, forecast it from the weeks before, compare.
 * Scored on each product's weekly total (that's what the reorder suggestion uses);
 * single days in a small shop are mostly noise.  WAPE = sum|actual - forecast| / sum(actual)
 */
async function backtestWape(historyDays = 63, testDays = 7) {
  const end = localDate(addDays(new Date(), -1));
  const data = await dailySalesByProduct(historyDays, end);
  const lastTrainDay = startOfDay(localDate(addDays(startOfDay(end), -testDays)));
  let absErr = 0;
  let actualTotal = 0;
  for (const series of Object.values(data)) {
    const train = series.slice(0, -testDays);
    const test = series.slice(-testDays);
    if (!train.some((x) => x > 0)) continue;
    const predicted = forecastNextDays(train, lastTrainDay, testDays).reduce((a, b) => a + b, 0);
    const actual = test.reduce((a, b) => a + b, 0);
    absErr += Math.abs(actual - predicted);
    actualTotal += actual;
  }
  return actualTotal ? round1((100 * absErr) / actualTotal) : null;
}

/** A = top ~80% of revenue, B = next 15%, C = the long tail */
async function abcAnalysis(days = 90) {
  const today = localDate();
  const rows = await saleLines(localDate(addDays(new Date(), -(days - 1))), today);
  const byProduct = new Map();
  for (const r of rows) {
    const p = byProduct.get(r.productId) || { name: r.productName, revenue: 0, qty: 0 };
    p.revenue += Number(r.lineTotal);
    p.qty += Number(r.qty);
    byProduct.set(r.productId, p);
  }
  const list = [...byProduct.values()].sort((a, b) => b.revenue - a.revenue);
  const grand = list.reduce((s, p) => s + p.revenue, 0) || 1;
  let running = 0;
  return list.map((p, i) => {
    running += p.revenue;
    const cumulative = running / grand;
    const cls = cumulative <= 0.8 || i === 0 ? "A" : cumulative <= 0.95 ? "B" : "C";
    return { ...p, share: round1((100 * p.revenue) / grand), cumulative: round1(100 * cumulative), class: cls };
  });
}

async function billsInRange(fromDate, toDate) {
  return Sale.findAll({
    attributes: ["total", "billedAt"],
    where: { status: "done", billedAt: { [Op.between]: [startOfDay(fromDate), endOfDay(toDate)] } },
    raw: true,
  });
}

async function busyHours(days = 30) {
  const bills = await billsInRange(localDate(addDays(new Date(), -(days - 1))), localDate());
  const hours = Array.from({ length: 16 }, (_, i) => ({ hour: i + 7, bills: 0, amount: 0 }));
  for (const b of bills) {
    const h = new Date(b.billedAt).getHours();
    if (h >= 7 && h <= 22) {
      hours[h - 7].bills += 1;
      hours[h - 7].amount += Number(b.total);
    }
  }
  return hours;
}

async function weekdaySales(days = 56) {
  const bills = await billsInRange(localDate(addDays(new Date(), -(days - 1))), localDate());
  const totals = Array(7).fill(0);
  const daysSeen = Array.from({ length: 7 }, () => new Set());
  for (const b of bills) {
    const d = new Date(b.billedAt);
    totals[d.getDay()] += Number(b.total);
    daysSeen[d.getDay()].add(localDate(d));
  }
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return [1, 2, 3, 4, 5, 6, 0].map((i) => ({
    day: names[i], avg: daysSeen[i].size ? Math.round(totals[i] / daysSeen[i].size) : 0,
  }));
}

async function dailyTotals(days = 30, endDay = localDate()) {
  const start = localDate(addDays(startOfDay(endDay), -(days - 1)));
  const bills = await billsInRange(start, endDay);
  const map = new Map();
  for (let i = 0; i < days; i++) map.set(localDate(addDays(startOfDay(start), i)), { amount: 0, bills: 0 });
  for (const b of bills) {
    const row = map.get(localDate(b.billedAt));
    if (row) { row.amount += Number(b.total); row.bills += 1; }
  }
  return [...map.entries()].map(([date, v]) => ({ date, amount: Math.round(v.amount * 100) / 100, bills: v.bills }));
}

function round1(n) { return Math.round(n * 10) / 10; }

module.exports = {
  holtForecast, weekdayFactors, forecastNextDays, dailySalesByProduct,
  restockPlan, backtestWape, abcAnalysis, busyHours, weekdaySales, dailyTotals,
};
