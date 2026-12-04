const express = require("express");
const { Op } = require("sequelize");
const { Expense } = require("../models");
const AppError = require("../utils/AppError");
const { round2, toNumber, localDate, isValidDateStr } = require("../utils/helpers");

const router = express.Router();
const CATEGORIES = ["Rent", "Electricity", "Salary", "Transport", "Packaging", "Repairs", "Other"];

const monthRange = (month) => {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return [`${month}-01`, `${month}-${String(last).padStart(2, "0")}`];
};

router.get("/", async (req, res) => {
  const month = /^\d{4}-\d{2}$/.test(req.query.month || "") ? req.query.month : localDate().slice(0, 7);
  const [from, to] = monthRange(month);
  const expenses = await Expense.findAll({
    where: { spentOn: { [Op.between]: [from, to] } }, order: [["spentOn", "DESC"], ["id", "DESC"]],
  });
  const byCategory = {};
  for (const e of expenses) byCategory[e.category] = round2((byCategory[e.category] || 0) + Number(e.amount));
  res.json({
    month, categories: CATEGORIES, expenses,
    total: round2(expenses.reduce((s, e) => s + Number(e.amount), 0)),
    byCategory: Object.entries(byCategory).map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
  });
});

router.post("/", async (req, res) => {
  const amount = round2(toNumber(req.body.amount));
  if (amount <= 0) throw new AppError("Amount should be more than zero.");
  const expense = await Expense.create({
    category: CATEGORIES.includes(req.body.category) ? req.body.category : "Other",
    amount,
    note: String(req.body.note || "").trim() || null,
    spentOn: isValidDateStr(req.body.spentOn) ? req.body.spentOn : localDate(),
  });
  res.status(201).json(expense);
});

router.delete("/:id", async (req, res) => {
  const deleted = await Expense.destroy({ where: { id: req.params.id } });
  if (!deleted) throw new AppError("Expense not found.", 404);
  res.json({ message: "Expense deleted." });
});

module.exports = router;
