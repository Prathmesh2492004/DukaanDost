const express = require("express");
const { Op, col, where: sqlWhere } = require("sequelize");
const { Sale, Product, Customer } = require("../models");
const { profitAndLoss } = require("./reports");
const { dailyTotals } = require("../services/analytics");
const { balances } = require("../services/khataService");
const { localDate, round2 } = require("../utils/helpers");

const router = express.Router();

router.get("/", async (_req, res) => {
  const today = localDate();
  const monthStart = today.slice(0, 8) + "01";
  const lowWhere = { isActive: true, [Op.and]: [sqlWhere(col("stock"), Op.lte, col("reorderLevel"))] };

  const [todayPL, month, lowStock, lowStockCount, productCount, bal, recent, chart] = await Promise.all([
    profitAndLoss(today, today),
    profitAndLoss(monthStart, today),
    Product.findAll({ where: lowWhere, order: [["stock", "ASC"]], limit: 8, attributes: ["id", "name", "stock", "unit"] }),
    Product.count({ where: lowWhere }),
    Product.count({ where: { isActive: true } }),
    balances(),
    Sale.findAll({ include: [{ model: Customer, attributes: ["name"] }], order: [["billedAt", "DESC"], ["id", "DESC"]], limit: 6 }),
    dailyTotals(30),
  ]);

  res.json({
    today: { amount: todayPL.revenue, bills: todayPL.bills },
    month: { revenue: month.revenue, tax: month.tax, netProfit: month.netProfit, expenses: month.expenses },
    totalDue: round2(Object.values(bal).filter((b) => b > 0).reduce((a, b) => a + b, 0)),
    lowStock, lowStockCount, productCount,
    topProducts: month.topProducts.slice(0, 5),
    recent, chart,
  });
});

module.exports = router;
