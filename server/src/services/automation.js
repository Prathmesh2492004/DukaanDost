/*
 * Everything the shop owner used to remember to do, done on a schedule.
 *
 * Shop computers are often switched off at night, so instead of "run at exactly 9:00"
 * each job runs on the first check after its time if it hasn't run yet that day
 * (catch-up scheduling). Every run is logged in job_runs.
 */
const fs = require("fs");
const path = require("path");
const { Op } = require("sequelize");
const {
  sequelize, Product, Purchase, PurchaseItem, PurchaseOrder, PurchaseOrderItem, Customer, KhataEntry,
  Expense, RecurringExpense, JobRun, Supplier,
} = require("../models");
const { notify } = require("./notify");
const { restockPlan } = require("./analytics");
const { getSettings } = require("./settingsService");
const env = require("../config/env");
const { localDate, addDays, inr, round2, startOfDay } = require("../utils/helpers");

const today = () => localDate();
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// ------------------------------------------------------------------ stock

async function lowStock() {
  const low = await Product.findAll({
    where: { isActive: true, [Op.and]: [sequelize.where(sequelize.col("stock"), Op.lte, sequelize.col("reorderLevel"))] },
    order: [["stock", "ASC"]],
  });
  if (!low.length) return "Nothing is running low";
  const out = low.filter((p) => Number(p.stock) <= 0).length;
  await notify({
    type: "low_stock",
    severity: out ? "danger" : "warning",
    title: `${plural(low.length, "product")} ${low.length === 1 ? "is" : "are"} running low${out ? ` (${out} out of stock)` : ""}`,
    message: low.slice(0, 6).map((p) => `${p.name}: ${Number(p.stock)} ${p.unit}`).join(", ") + (low.length > 6 ? "..." : ""),
    link: "/insights",
    key: `lowstock:${today()}`,
  });
  return `${low.length} low, ${out} out of stock`;
}

// called right after a bill is saved, so the owner hears about it immediately
async function afterSale(productIds) {
  const products = await Product.findAll({ where: { id: productIds } });
  for (const p of products) {
    const stock = Number(p.stock);
    if (stock > Number(p.reorderLevel)) continue;
    await notify({
      type: "low_stock",
      severity: stock <= 0 ? "danger" : "warning",
      title: stock <= 0 ? `${p.name} is out of stock` : `${p.name} is running low`,
      message: stock <= 0 ? "Sold the last one just now." : `Only ${stock} ${p.unit} left.`,
      link: `/products/${p.id}`,
      key: `low:${p.id}:${today()}:${stock <= 0 ? "out" : "low"}`,
    });
  }
}

// low-stock level = what sells during supplier delivery time + 2 days of safety
async function reorderLevels() {
  const s = await getSettings();
  if (s.autoReorderLevel !== "1") return "Switched off in settings";
  const plan = await restockPlan({ leadDays: env.leadDays, coverDays: env.coverDays });
  let changed = 0;
  for (const row of plan) {
    if (row.status === "dead" || row.perDay <= 0) continue;
    const level = Math.max(2, Math.ceil(row.perDay * (env.leadDays + 2)));
    const product = await Product.findByPk(row.productId);
    if (Number(product.reorderLevel) !== level) {
      await product.update({ reorderLevel: level });
      changed++;
    }
  }
  return `Updated low-stock level of ${changed} products`;
}

/**
 * Which batches are still on the shelf? We assume first-in-first-out: the current
 * stock belongs to the newest purchases, older batches are already sold.
 */
async function expiringBatches(warnDays) {
  const limit = localDate(addDays(new Date(), warnDays));
  const risky = await PurchaseItem.findAll({
    where: { expiryDate: { [Op.ne]: null, [Op.lte]: limit } },
    attributes: ["productId"], group: ["productId"], raw: true,
  });
  const result = [];
  for (const { productId } of risky) {
    const product = await Product.findByPk(productId);
    if (!product?.isActive) continue;
    const batches = await PurchaseItem.findAll({
      where: { productId }, include: [{ model: Purchase, attributes: ["purchasedAt"] }],
      order: [[Purchase, "purchasedAt", "DESC"], ["id", "DESC"]],
    });
    let left = Number(product.stock);
    for (const b of batches) {
      if (left <= 0) break;
      const inBatch = Math.min(Number(b.qty), left);
      left -= inBatch;
      if (b.expiryDate && b.expiryDate <= limit) {
        const daysLeft = Math.round((startOfDay(b.expiryDate) - startOfDay(today())) / 86400000);
        result.push({
          purchaseItemId: b.id, productId, name: product.name, unit: product.unit, qty: inBatch,
          expiryDate: b.expiryDate, daysLeft, value: round2(inBatch * Number(b.costPrice)),
        });
      }
    }
  }
  return result.sort((a, b) => a.daysLeft - b.daysLeft);
}

async function expiry() {
  const s = await getSettings();
  const batches = await expiringBatches(Number(s.expiryWarnDays) || 15);
  for (const b of batches) {
    const expired = b.daysLeft < 0;
    await notify({
      type: "expiry",
      severity: expired || b.daysLeft <= 3 ? "danger" : "warning",
      title: expired ? `${b.name} has expired` : `${b.name} expires in ${b.daysLeft} day${b.daysLeft === 1 ? "" : "s"}`,
      message: `About ${b.qty} ${b.unit} from the batch expiring on ${b.expiryDate} may still be on the shelf (${inr(b.value)}).` +
        (expired ? " Remove it from sale." : " Put it in front or offer a small discount."),
      link: `/products/${b.productId}`,
      key: `expiry:${b.purchaseItemId}:${expired ? "expired" : "soon"}`,
    });
  }
  return `${batches.length} batches expiring soon`;
}

// ------------------------------------------------------------------ khata

async function overdueCustomers(overdueDays) {
  const { balances } = require("./khataService");
  const bal = await balances();
  const ids = Object.keys(bal).filter((id) => bal[id] > 0.5);
  if (!ids.length) return [];
  const { shopName } = await getSettings();
  const cutoff = addDays(new Date(), -overdueDays);
  const list = [];
  for (const id of ids) {
    const lastPayment = await KhataEntry.max("entryAt", { where: { customerId: id, type: "payment" } });
    const firstCredit = await KhataEntry.min("entryAt", { where: { customerId: id, type: "credit" } });
    const since = lastPayment || firstCredit;
    if (!since || new Date(since) > cutoff) continue;
    const c = await Customer.findByPk(id);
    const days = Math.floor((Date.now() - new Date(since)) / 86400000);
    const msg = `Namaste ${c.name} ji, ${shopName} se yaad dila rahe hain ki aapka ${inr(bal[id])} ka udhaar baaki hai. ` +
      "Jab samay mile tab chuka dijiye. Dhanyavaad!";
    list.push({
      customerId: c.id, name: c.name, phone: c.phone, balance: round2(bal[id]), daysSincePayment: days,
      whatsapp: c.phone ? `https://wa.me/91${c.phone}?text=${encodeURIComponent(msg)}` : null,
    });
  }
  return list.sort((a, b) => b.balance - a.balance);
}

async function overdueKhata() {
  const s = await getSettings();
  const days = Number(s.overdueDays) || 15;
  const list = await overdueCustomers(days);
  if (!list.length) return "No overdue udhaar";
  const total = list.reduce((sum, c) => sum + c.balance, 0);
  await notify({
    type: "khata",
    severity: "warning",
    title: `${plural(list.length, "customer")} ${list.length === 1 ? "hasn't" : "haven't"} paid udhaar in ${days}+ days`,
    message: `${inr(total)} pending in total. Reminders are ready to send on WhatsApp.`,
    link: "/automation#reminders",
    key: `khata:${today()}`,
  });
  return `${list.length} overdue, ${inr(total)}`;
}

// ------------------------------------------------------------------ money

async function recurringExpenses() {
  const now = new Date();
  const month = today().slice(0, 7);
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const due = await RecurringExpense.findAll({ where: { isActive: true } });
  let posted = 0;
  for (const r of due) {
    const day = Math.min(r.dayOfMonth, lastDay);
    if (r.lastPostedMonth === month || now.getDate() < day) continue;
    await sequelize.transaction(async (t) => {
      await Expense.create({
        category: r.category, amount: r.amount, note: r.note ? `${r.note} (auto)` : "Auto-added",
        spentOn: `${month}-${String(day).padStart(2, "0")}`,
      }, { transaction: t });
      await r.update({ lastPostedMonth: month }, { transaction: t });
    });
    await notify({
      type: "expense", severity: "info",
      title: `${r.category} of ${inr(r.amount)} added to expenses`,
      message: "Added automatically for this month.", link: "/expenses",
      key: `recurring:${r.id}:${month}`,
    });
    posted++;
  }
  return `Posted ${posted} recurring expenses`;
}

async function dailySummary(date = today()) {
  const { profitAndLoss } = require("../routes/reports");
  const pl = await profitAndLoss(date, date);
  if (!pl.bills) return "No bills on this day";

  // run by hand before closing time -> a "so far" update that doesn't block the real closing summary
  const { closingTime } = await getSettings();
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const partial = date === today() && hhmm < closingTime;
  const udhaar = await KhataEntry.sum("amount", {
    where: { type: "credit", entryAt: { [Op.between]: [startOfDay(date), addDays(startOfDay(date), 1)] } },
  });
  const modes = pl.paymentModes.map((m) => `${m.mode.toUpperCase()} ${inr(m.amount)}`).join(", ");
  await notify({
    type: "summary", severity: "success",
    title: partial ? `Sales so far today: ${inr(pl.revenue)} from ${pl.bills} bills`
      : `Day closed (${date}): ${inr(pl.revenue)} from ${pl.bills} bills`,
    message: `Gross profit ${inr(pl.grossProfit)}. ${modes}.` +
      (udhaar ? ` Udhaar given: ${inr(udhaar)}.` : "") +
      (pl.topProducts[0] ? ` Best seller: ${pl.topProducts[0].name}.` : ""),
    link: `/reports?start=${date}&end=${date}`,
    key: partial ? `summary-so-far:${date}:${hhmm}` : `summary:${date}`,
  });
  return `${inr(pl.revenue)} from ${pl.bills} bills`;
}

// ------------------------------------------------------------------ purchase orders

async function purchaseOrders() {
  const s = await getSettings();
  if (s.autoPurchaseOrders !== "1") return "Switched off in settings";

  const plan = (await restockPlan({ leadDays: env.leadDays, coverDays: env.coverDays }))
    .filter((r) => ["out", "reorder", "soon"].includes(r.status) && r.suggested > 0);
  if (!plan.length) return "Nothing to order";

  // skip anything already waiting in an open order
  const open = await PurchaseOrderItem.findAll({
    include: [{ model: PurchaseOrder, where: { status: ["draft", "sent"] }, attributes: [] }],
    attributes: ["productId"], raw: true,
  });
  const alreadyOrdered = new Set(open.map((o) => o.productId));

  const products = await Product.findAll({ where: { id: plan.map((r) => r.productId) } });
  const supplierOf = Object.fromEntries(products.map((p) => [p.id, p.supplierId || null]));

  const groups = new Map();
  for (const row of plan) {
    if (alreadyOrdered.has(row.productId)) continue;
    const key = supplierOf[row.productId] || "none";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }

  let created = 0;
  for (const [supplierKey, rows] of groups) {
    const po = await sequelize.transaction(async (t) => {
      const order = await PurchaseOrder.create({
        supplierId: supplierKey === "none" ? null : supplierKey,
        autoGenerated: true,
        note: "Made automatically from the sales forecast",
      }, { transaction: t });
      await PurchaseOrderItem.bulkCreate(rows.map((r) => ({
        purchaseOrderId: order.id, productId: r.productId, qty: r.suggested, costPrice: r.costPrice,
      })), { transaction: t });
      return order;
    });
    const supplier = po.supplierId ? await Supplier.findByPk(po.supplierId) : null;
    const value = rows.reduce((sum, r) => sum + r.suggested * r.costPrice, 0);
    await notify({
      type: "order", severity: "info",
      title: `Order ready for ${supplier?.name || "a supplier"}: ${plural(rows.length, "item")}, ${inr(value)}`,
      message: "Check the quantities and send it on WhatsApp in one tap.",
      link: `/orders/${po.id}`, key: `po:${po.id}`,
    });
    created++;
  }
  return `Created ${created} draft orders`;
}

// ------------------------------------------------------------------ backup

const backupDir = () => process.env.BACKUP_DIR || path.join(__dirname, "..", "..", "backups");

async function backup() {
  const s = await getSettings();
  const keep = Number(s.backupKeep) || 14;
  const dir = backupDir();
  fs.mkdirSync(dir, { recursive: true });

  const tables = {};
  for (const [name, model] of Object.entries(sequelize.models)) {
    tables[name] = await model.unscoped().findAll({ raw: true });
  }
  const file = path.join(dir, `dukaandost-${today()}.json`);
  fs.writeFileSync(file, JSON.stringify({ createdAt: new Date().toISOString(), tables }));

  const old = fs.readdirSync(dir).filter((f) => /^dukaandost-.*\.json$/.test(f)).sort().reverse().slice(keep);
  old.forEach((f) => fs.unlinkSync(path.join(dir, f)));
  const kb = Math.round(fs.statSync(file).size / 1024);
  return `Saved ${path.basename(file)} (${kb} KB)`;
}

// ------------------------------------------------------------------ runner

const JOBS = {
  reorderLevels: { label: "Smart low-stock levels", when: "morning", fn: reorderLevels,
    description: "Recalculates each product's low-stock level from how fast it actually sells." },
  lowStock: { label: "Low stock alert", when: "morning", fn: lowStock,
    description: "Lists everything at or below its low-stock level. Also fires right after a bill empties a shelf." },
  purchaseOrders: { label: "Draft purchase orders", when: "morning", fn: purchaseOrders,
    description: "Groups what needs ordering by supplier and prepares the orders, ready to send." },
  expiry: { label: "Expiry check", when: "morning", fn: expiry,
    description: "Warns about batches close to their expiry date that are probably still on the shelf." },
  overdueKhata: { label: "Udhaar follow-up", when: "morning", fn: overdueKhata,
    description: "Finds customers who haven't paid for a while and prepares WhatsApp reminders." },
  recurringExpenses: { label: "Monthly expenses", when: "morning", fn: recurringExpenses,
    description: "Adds rent, salary and other fixed costs on their day of the month." },
  backup: { label: "Database backup", when: "morning", fn: backup,
    description: "Saves a full copy of the data to server/backups every day." },
  dailySummary: { label: "Closing summary", when: "closing", fn: () => dailySummary(),
    description: "Totals the day's sales, profit and udhaar at closing time." },
};

async function runJob(name, trigger = "manual") {
  const job = JOBS[name];
  if (!job) throw new Error(`Unknown job ${name}`);
  try {
    const message = await job.fn();
    await JobRun.create({ job: name, status: "ok", message: String(message).slice(0, 255), runDate: today(), trigger });
    return { job: name, status: "ok", message };
  } catch (err) {
    console.error(`[automation] ${name} failed:`, err);
    await JobRun.create({ job: name, status: "failed", message: String(err.message).slice(0, 255), runDate: today(), trigger });
    return { job: name, status: "failed", message: err.message };
  }
}

let running = false;

// runs every few minutes; each job runs once a day, on the first tick after its time
async function tick(trigger = "schedule", now = new Date()) {
  if (running) return [];
  running = true;
  try {
    const s = await getSettings();
    const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const results = [];
    for (const [name, job] of Object.entries(JOBS)) {
      const at = job.when === "closing" ? s.closingTime : s.morningTime;
      if (hhmm < at) continue;
      // a manual "run now" in the afternoon shouldn't stop the real closing summary
      const where = { job: name, runDate: today(), status: "ok" };
      if (job.when === "closing") where.trigger = ["schedule", "startup"];
      const done = await JobRun.findOne({ where });
      if (!done) results.push(await runJob(name, trigger));
    }
    // PC was off at closing time yesterday? still make yesterday's summary
    await dailySummary(localDate(addDays(now, -1))).catch(() => {});
    return results;
  } finally {
    running = false;
  }
}

async function runAll() {
  const results = [];
  for (const name of Object.keys(JOBS)) results.push(await runJob(name, "manual"));
  return results;
}

module.exports = {
  JOBS, runJob, runAll, tick, afterSale, lowStock, reorderLevels, expiry, expiringBatches,
  overdueKhata, overdueCustomers, recurringExpenses, dailySummary, purchaseOrders, backup, backupDir,
};
