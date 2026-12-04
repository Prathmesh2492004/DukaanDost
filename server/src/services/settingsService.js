const { Setting } = require("../models");

const DEFAULTS = {
  // shop details, printed on bills
  shopName: "My Kirana Store",
  shopAddress: "",
  shopPhone: "",
  gstin: "",
  invoiceFooter: "Thank you, visit again!",

  // automation
  morningTime: "09:00",        // when the daily checks run
  closingTime: "21:30",        // when the day's summary is made
  autoReorderLevel: "1",       // keep low-stock levels in sync with real sales
  autoPurchaseOrders: "1",     // draft purchase orders from the forecast
  overdueDays: "15",           // udhaar with no payment for this long is "overdue"
  expiryWarnDays: "15",        // warn this many days before stock expires
  backupKeep: "14",            // how many daily backups to keep
};

async function getSettings() {
  const rows = await Setting.findAll();
  const data = { ...DEFAULTS };
  for (const r of rows) data[r.key] = r.value;
  return data;
}

async function saveSettings(values) {
  for (const key of Object.keys(DEFAULTS)) {
    if (values[key] !== undefined && values[key] !== null) {
      await Setting.upsert({ key, value: String(values[key]).trim() });
    }
  }
  return getSettings();
}

module.exports = { DEFAULTS, getSettings, saveSettings };
