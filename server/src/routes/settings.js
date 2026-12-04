const express = require("express");
const { requireOwner } = require("../middleware/auth");
const { getSettings, saveSettings } = require("../services/settingsService");

const router = express.Router();

const SHOP_FIELDS = ["shopName", "shopAddress", "shopPhone", "gstin", "invoiceFooter"];

// everyone needs the shop details for printing bills; the automation settings are the owner's business
router.get("/", async (req, res) => {
  const all = await getSettings();
  if (req.user.role === "owner") return res.json(all);
  res.json(Object.fromEntries(SHOP_FIELDS.map((k) => [k, all[k]])));
});

router.put("/", requireOwner, async (req, res) => {
  const body = { ...req.body };
  for (const t of ["morningTime", "closingTime"]) {
    if (body[t] !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(body[t])) delete body[t];
  }
  for (const n of ["overdueDays", "expiryWarnDays", "backupKeep"]) {
    if (body[n] !== undefined && !(Number(body[n]) >= 1)) delete body[n];
  }
  res.json(await saveSettings(body));
});

module.exports = { router, getSettings };
