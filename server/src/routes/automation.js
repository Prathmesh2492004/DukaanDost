const fs = require("fs");
const path = require("path");
const express = require("express");
const { JobRun, RecurringExpense } = require("../models");
const { requireOwner } = require("../middleware/auth");
const automation = require("../services/automation");
const { getSettings } = require("../services/settingsService");
const AppError = require("../utils/AppError");
const { round2, toNumber } = require("../utils/helpers");

const router = express.Router();

router.get("/", async (_req, res) => {
  const settings = await getSettings();
  const jobs = [];
  for (const [name, job] of Object.entries(automation.JOBS)) {
    const last = await JobRun.findOne({ where: { job: name }, order: [["createdAt", "DESC"], ["id", "DESC"]] });
    jobs.push({
      name, label: job.label, description: job.description,
      runsAt: job.when === "closing" ? settings.closingTime : settings.morningTime,
      lastRun: last ? { at: last.createdAt, status: last.status, message: last.message, trigger: last.trigger } : null,
    });
  }
  const history = await JobRun.findAll({ order: [["createdAt", "DESC"], ["id", "DESC"]], limit: 30 });
  res.json({ jobs, history });
});

router.post("/run-all", requireOwner, async (_req, res) => {
  res.json({ results: await automation.runAll() });
});

router.post("/run/:job", requireOwner, async (req, res) => {
  if (!automation.JOBS[req.params.job]) throw new AppError("Unknown job.", 404);
  res.json(await automation.runJob(req.params.job, "manual"));
});

// udhaar reminders ready to send, one WhatsApp link per customer
router.get("/reminders", async (_req, res) => {
  const { overdueDays } = await getSettings();
  res.json({ overdueDays: Number(overdueDays), customers: await automation.overdueCustomers(Number(overdueDays) || 15) });
});

router.get("/expiring", async (_req, res) => {
  const { expiryWarnDays } = await getSettings();
  res.json(await automation.expiringBatches(Number(expiryWarnDays) || 15));
});

// ---- recurring expenses

router.get("/recurring", async (_req, res) => {
  res.json(await RecurringExpense.findAll({ order: [["dayOfMonth", "ASC"]] }));
});

function readRecurring(body) {
  const amount = round2(toNumber(body.amount));
  const dayOfMonth = parseInt(body.dayOfMonth, 10);
  if (!String(body.category || "").trim()) throw new AppError("Pick a category.");
  if (amount <= 0) throw new AppError("Amount should be more than zero.");
  if (!(dayOfMonth >= 1 && dayOfMonth <= 31)) throw new AppError("Day of month should be 1 to 31.");
  return { category: body.category.trim(), amount, dayOfMonth, note: String(body.note || "").trim() || null, isActive: body.isActive !== false };
}

router.post("/recurring", requireOwner, async (req, res) => {
  res.status(201).json(await RecurringExpense.create(readRecurring(req.body)));
});

router.put("/recurring/:id", requireOwner, async (req, res) => {
  const r = await RecurringExpense.findByPk(req.params.id);
  if (!r) throw new AppError("Not found.", 404);
  res.json(await r.update(readRecurring({ ...r.toJSON(), ...req.body })));
});

router.delete("/recurring/:id", requireOwner, async (req, res) => {
  await RecurringExpense.destroy({ where: { id: req.params.id } });
  res.json({ ok: true });
});

// ---- backups

router.get("/backups", requireOwner, (_req, res) => {
  const dir = automation.backupDir();
  if (!fs.existsSync(dir)) return res.json([]);
  res.json(fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort().reverse()
    .map((f) => ({ file: f, sizeKb: Math.round(fs.statSync(path.join(dir, f)).size / 1024) })));
});

router.get("/backups/:file", requireOwner, (req, res) => {
  const file = path.basename(req.params.file); // no ../ tricks
  const full = path.join(automation.backupDir(), file);
  if (!/^dukaandost-[\d-]+\.json$/.test(file) || !fs.existsSync(full)) throw new AppError("Backup not found.", 404);
  res.download(full);
});

module.exports = router;
