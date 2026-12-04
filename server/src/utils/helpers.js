const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

const toNumber = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

// "2026-11-23" in the server's local time (we don't want UTC dates for an Indian shop)
const localDate = (d = new Date()) => {
  const dt = new Date(d);
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${dt.getFullYear()}-${mm}-${dd}`;
};

const startOfDay = (dateStr) => new Date(`${dateStr}T00:00:00`);
const endOfDay = (dateStr) => new Date(`${dateStr}T23:59:59.999`);

const addDays = (date, days) => {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
};

const isValidDateStr = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s));

// Keep the last 10 digits of an Indian mobile number, drop +91, spaces etc.
const cleanPhone = (phone) => {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
};

const inr = (n) =>
  "₹" + Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

module.exports = { round2, toNumber, localDate, startOfDay, endOfDay, addDays, isValidDateStr, cleanPhone, inr };
