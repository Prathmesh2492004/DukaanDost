const { fn, col, literal } = require("sequelize");
const { KhataEntry } = require("../models");

const BALANCE_EXPR = literal("SUM(CASE WHEN type = 'credit' THEN amount ELSE -amount END)");

// { customerId: balance } for everyone who has at least one entry
async function balances() {
  const rows = await KhataEntry.findAll({
    attributes: ["customerId", [BALANCE_EXPR, "balance"]],
    group: ["customerId"],
    raw: true,
  });
  return Object.fromEntries(rows.map((r) => [r.customerId, Number(r.balance) || 0]));
}

async function balanceOf(customerId) {
  const row = await KhataEntry.findOne({
    attributes: [[BALANCE_EXPR, "balance"]],
    where: { customerId },
    raw: true,
  });
  return Number(row?.balance) || 0;
}

module.exports = { balances, balanceOf, fn, col };
