const express = require("express");
const env = require("../config/env");
const analytics = require("../services/analytics");
const { expiringBatches } = require("../services/automation");
const { getSettings } = require("../services/settingsService");

const router = express.Router();

router.get("/", async (_req, res) => {
  const { expiryWarnDays } = await getSettings();
  const [plan, wape, abc, hours, weekdays, expiring] = await Promise.all([
    analytics.restockPlan({ leadDays: env.leadDays, coverDays: env.coverDays }),
    analytics.backtestWape(),
    analytics.abcAnalysis(90),
    analytics.busyHours(30),
    analytics.weekdaySales(56),
    expiringBatches(Number(expiryWarnDays) || 15),
  ]);

  const counts = { out: 0, reorder: 0, soon: 0, ok: 0, dead: 0 };
  plan.forEach((r) => { counts[r.status] += 1; });
  const attention = plan.filter((r) => ["out", "reorder", "soon"].includes(r.status));

  const abcSummary = {};
  for (const cls of ["A", "B", "C"]) {
    const rows = abc.filter((r) => r.class === cls);
    abcSummary[cls] = { count: rows.length, revenue: Math.round(rows.reduce((s, r) => s + r.revenue, 0)) };
  }

  res.json({
    leadDays: env.leadDays, coverDays: env.coverDays, wape, counts, plan,
    orderValue: Math.round(attention.reduce((s, r) => s + r.suggested * r.costPrice, 0)),
    deadValue: Math.round(plan.filter((r) => r.status === "dead").reduce((s, r) => s + r.stockValue, 0)),
    abc: abc.slice(0, 15), abcSummary, hours, weekdays, expiring,
  });
});

module.exports = router;
