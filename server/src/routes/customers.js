const express = require("express");
const { Op, fn, col } = require("sequelize");
const { Customer, Sale, KhataEntry } = require("../models");
const { balances, balanceOf } = require("../services/khataService");
const { getSettings } = require("./settings");
const AppError = require("../utils/AppError");
const { requirePermission: need } = require("../middleware/auth");
const { can } = require("../config/permissions");
const { cleanPhone, round2, toNumber, inr } = require("../utils/helpers");

const router = express.Router();

function readCustomer(body) {
  const name = String(body.name || "").trim();
  const phone = cleanPhone(body.phone);
  if (!name) throw new AppError("Customer name is required.");
  if (phone && phone.length !== 10) throw new AppError("Phone number should have 10 digits.");
  return { name, phone: phone || null, address: String(body.address || "").trim() || null };
}

// the billing screen needs the names to pick a customer; balances only for khata access
router.get("/", need("billing", "customers.add", "khata"), async (req, res) => {
  const where = {};
  if (req.query.q) where[Op.or] = [{ name: { [Op.like]: `%${req.query.q}%` } }, { phone: { [Op.like]: `%${req.query.q}%` } }];

  const [customers, bal, visits] = await Promise.all([
    Customer.findAll({ where, order: [["name", "ASC"]] }),
    balances(),
    Sale.findAll({ attributes: ["customerId", [fn("MAX", col("billedAt")), "lastVisit"]], group: ["customerId"], raw: true }),
  ]);
  const lastVisit = Object.fromEntries(visits.map((v) => [v.customerId, v.lastVisit]));

  let list = customers.map((c) => ({ ...c.toJSON(), balance: round2(bal[c.id] || 0), lastVisit: lastVisit[c.id] || null }));
  // no khata access: names and phones only, alphabetical (no hint of who owes what)
  if (!can(req.user, "khata")) {
    return res.json({ customers: list.map(({ id, name, phone }) => ({ id, name, phone })), totalDue: null });
  }
  if (req.query.due === "1") list = list.filter((c) => c.balance > 0);
  list.sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name));
  const totalDue = round2(list.filter((c) => c.balance > 0).reduce((s, c) => s + c.balance, 0));
  res.json({ customers: list, totalDue });
});

router.post("/", need("customers.add"), async (req, res) => {
  const customer = await Customer.create(readCustomer(req.body));
  res.status(201).json(customer);
});

router.get("/:id", need("khata"), async (req, res) => {
  const customer = await Customer.findByPk(req.params.id);
  if (!customer) throw new AppError("Customer not found.", 404);

  const entries = await KhataEntry.findAll({ where: { customerId: customer.id }, order: [["entryAt", "ASC"], ["id", "ASC"]] });
  let running = 0;
  const ledger = entries.map((e) => {
    running += e.type === "credit" ? Number(e.amount) : -Number(e.amount);
    return { ...e.toJSON(), running: round2(running) };
  }).reverse();
  const balance = round2(running);

  const sales = await Sale.findAll({ where: { customerId: customer.id }, order: [["billedAt", "DESC"]], limit: 20 });
  const lifetime = await Sale.sum("total", { where: { customerId: customer.id, status: "done" } });

  // pre-filled WhatsApp reminder, opens on the owner's phone/desktop
  let whatsapp = null;
  if (customer.phone && balance > 0) {
    const { shopName } = await getSettings();
    const msg = `Namaste ${customer.name} ji, ${shopName} se yaad dila rahe hain ki aapka ${inr(balance)} ka udhaar baaki hai. ` +
      "Jab samay mile tab chuka dijiye. Dhanyavaad!";
    whatsapp = `https://wa.me/91${customer.phone}?text=${encodeURIComponent(msg)}`;
  }

  res.json({ customer, balance, ledger, sales, lifetime: round2(lifetime || 0), whatsapp });
});

router.put("/:id", need("khata"), async (req, res) => {
  const customer = await Customer.findByPk(req.params.id);
  if (!customer) throw new AppError("Customer not found.", 404);
  await customer.update(readCustomer(req.body));
  res.json(customer);
});

router.post("/:id/khata", need("khata"), async (req, res) => {
  const customer = await Customer.findByPk(req.params.id);
  if (!customer) throw new AppError("Customer not found.", 404);
  const type = req.body.type;
  const amount = round2(toNumber(req.body.amount));
  if (!["credit", "payment"].includes(type)) throw new AppError("Invalid entry type.");
  if (amount <= 0) throw new AppError("Amount should be more than zero.");

  const before = await balanceOf(customer.id);
  await KhataEntry.create({
    customerId: customer.id, type, amount,
    note: String(req.body.note || "").trim() || (type === "payment" ? "Payment received" : "Udhaar given"),
  });
  const warning = type === "payment" && amount > before ? "Payment is more than what they owed, kept as advance." : null;
  res.status(201).json({ balance: round2(await balanceOf(customer.id)), warning });
});

module.exports = router;
