const { sequelize, Purchase, PurchaseItem, Product, StockMovement } = require("../models");
const AppError = require("../utils/AppError");
const { toNumber, round2 } = require("../utils/helpers");

/**
 * Stock in. Used by the Purchases screen and when a purchase order is received.
 * items: [{ productId, qty, costPrice, expiryDate? }]
 */
async function createPurchase({ supplierId = null, billNo = null, items = [], purchasedAt = new Date() }, outer) {
  const lines = items
    .filter((l) => l.productId)
    .map((l) => ({
      productId: parseInt(l.productId, 10),
      qty: toNumber(l.qty),
      costPrice: toNumber(l.costPrice, -1),
      expiryDate: /^\d{4}-\d{2}-\d{2}$/.test(l.expiryDate || "") ? l.expiryDate : null,
    }))
    .filter((l) => l.qty !== 0);
  if (!lines.length) throw new AppError("Add at least one product to the purchase.");
  if (lines.some((l) => l.qty < 0 || l.costPrice < 0)) throw new AppError("Each row needs a quantity above zero and a valid cost.");

  const run = async (t) => {
    const ids = [...new Set(lines.map((l) => l.productId))];
    const found = await Product.count({ where: { id: ids, isActive: true }, transaction: t });
    if (found !== ids.length) throw new AppError("One of the products was not found.");

    const purchase = await Purchase.create({
      supplierId: supplierId || null,
      billNo: billNo ? String(billNo).trim() : null,
      total: round2(lines.reduce((s, l) => s + l.qty * l.costPrice, 0)),
      purchasedAt,
    }, { transaction: t });

    await PurchaseItem.bulkCreate(lines.map((l) => ({ ...l, purchaseId: purchase.id })), { transaction: t });
    for (const l of lines) {
      // latest purchase price becomes the cost price, keeps profit numbers honest
      await Product.update(
        { stock: sequelize.literal(`stock + ${Number(l.qty)}`), costPrice: l.costPrice },
        { where: { id: l.productId }, transaction: t }
      );
    }
    await StockMovement.bulkCreate(lines.map((l) => ({
      productId: l.productId, change: l.qty, reason: "purchase", createdAt: purchasedAt,
      note: `Purchase #${purchase.id}${purchase.billNo ? " " + purchase.billNo : ""}`,
    })), { transaction: t });
    return purchase;
  };

  return outer ? run(outer) : sequelize.transaction(run);
}

module.exports = { createPurchase };
