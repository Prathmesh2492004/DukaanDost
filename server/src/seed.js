/*
 * Fills MySQL with a believable kirana shop so every screen has something to show.
 *
 *   npm run seed            -> only runs if the shop is empty
 *   npm run seed -- --reset -> drops all tables first
 *
 * Login afterwards: demo@dukaandost.in / demo1234
 */
const bcrypt = require("bcryptjs");
const { sequelize, ensureDatabase } = require("./config/database");
const {
  User, Setting, Product, StockMovement, Supplier, Purchase, PurchaseItem, Customer, KhataEntry, Expense,
  RecurringExpense, Notification, JobRun,
} = require("./models");
const automation = require("./services/automation");
const { ean13CheckDigit } = require("./services/barcode");

const ean13 = (first12) => first12 + ean13CheckDigit(first12);
const { createSale } = require("./services/saleService");
const AppError = require("./utils/AppError");
const { addDays, localDate } = require("./utils/helpers");

// tiny seeded random so the demo shop looks the same every time
let seed = 42;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const randInt = (a, b) => a + Math.floor(rand() * (b - a + 1));
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const gauss = (mean, sd) => mean + sd * Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand());
const sample = (arr, k) => [...arr].sort(() => rand() - 0.5).slice(0, k);

// name, category, unit, cost, price, gst, average sold per day
const PRODUCTS = [
  ["Tata Salt 1kg", "Grocery", "pcs", 22, 28, 0, 6], ["Aashirvaad Atta 5kg", "Grocery", "pcs", 215, 245, 5, 3],
  ["Fortune Sunflower Oil 1L", "Grocery", "pcs", 128, 145, 5, 4], ["India Gate Basmati 1kg", "Grocery", "pcs", 110, 135, 5, 2],
  ["Toor Dal 1kg", "Grocery", "kg", 135, 160, 0, 3], ["Sugar", "Grocery", "kg", 40, 46, 0, 7],
  ["Moong Dal 500g", "Grocery", "pcs", 62, 75, 0, 1.5], ["Poha 500g", "Grocery", "pcs", 28, 36, 5, 2],
  ["Amul Gold Milk 500ml", "Dairy", "pcs", 31, 34, 0, 18], ["Amul Butter 100g", "Dairy", "pcs", 52, 58, 12, 3],
  ["Mother Dairy Curd 400g", "Dairy", "pcs", 30, 35, 5, 6], ["Amul Paneer 200g", "Dairy", "pcs", 80, 90, 5, 2],
  ["Britannia Bread", "Bakery", "pcs", 35, 40, 0, 9], ["Parle-G 250g", "Snacks", "pcs", 20, 25, 18, 10],
  ["Good Day Cashew 200g", "Snacks", "pcs", 32, 40, 18, 4], ["Lay's Classic 52g", "Snacks", "pcs", 16, 20, 12, 8],
  ["Haldiram Bhujia 400g", "Snacks", "pcs", 90, 110, 12, 2], ["Maggi Noodles 4-pack", "Snacks", "pcs", 46, 56, 12, 7],
  ["Kurkure Masala 90g", "Snacks", "pcs", 16, 20, 12, 5], ["Coca-Cola 750ml", "Beverages", "pcs", 33, 40, 28, 5],
  ["Tata Tea Gold 250g", "Beverages", "pcs", 135, 160, 5, 2], ["Nescafe Classic 50g", "Beverages", "pcs", 155, 180, 18, 1],
  ["Frooti 600ml", "Beverages", "pcs", 28, 35, 12, 4], ["Bisleri 1L", "Beverages", "pcs", 15, 20, 18, 10],
  ["Surf Excel 1kg", "Household", "pcs", 115, 135, 18, 2], ["Vim Bar 300g", "Household", "pcs", 25, 30, 18, 3],
  ["Harpic 500ml", "Household", "pcs", 82, 99, 18, 1], ["Good Knight Refill", "Household", "pcs", 65, 79, 18, 1.2],
  ["Colgate Strong Teeth 200g", "Personal Care", "pcs", 95, 112, 18, 2], ["Dettol Soap 125g", "Personal Care", "pcs", 38, 46, 18, 3],
  ["Clinic Plus Shampoo 175ml", "Personal Care", "pcs", 88, 105, 18, 1], ["Parachute Coconut Oil 200ml", "Personal Care", "pcs", 82, 98, 18, 1.5],
  ["Eggs (tray of 6)", "Dairy", "pcs", 36, 42, 0, 8], ["Onion", "Vegetables", "kg", 28, 40, 0, 9],
  ["Potato", "Vegetables", "kg", 20, 30, 0, 10], ["Tomato", "Vegetables", "kg", 25, 40, 0, 7],
  ["Everest Garam Masala 100g", "Grocery", "pcs", 72, 85, 5, 0.6], ["Kissan Jam 500g", "Grocery", "pcs", 140, 165, 12, 0.4],
  ["Dry Fruits Gift Box", "Grocery", "box", 420, 550, 12, 0], // slow mover, shows up as dead stock
  ["Diya Pack (festive)", "Household", "pcs", 45, 70, 12, 0],
];

const CUSTOMERS = [
  ["Sunita Patil", "9822012345"], ["Rahul Deshmukh", "9890123456"], ["Meena Kulkarni", "9765432109"],
  ["Amit Shinde", "9823456712"], ["Priya Joshi", "9881234567"], ["Sanjay Jadhav", "9922334455"],
  ["Kavita More", "9850011223"], ["Vikas Pawar", "9767001122"], ["Anjali Gokhale", "9970123987"],
  ["Rohit Kale", "9834567123"], ["Neha Bhosale", "9860987654"], ["Suresh Chavan", "9921876543"],
  ["Pooja Wagh", "9545123456"], ["Ganesh Salunkhe", "9604123987"], ["Deepa Naik", "9373123456"],
];

const SUPPLIERS = [
  ["Shree Ganesh Traders", "9822100001", "Market Yard, Pune"],
  ["Pune Dairy Distributors", "9822100002", "Hadapsar, Pune"],
  ["Balaji FMCG Agency", "9822100003", "Kothrud, Pune"],
  ["Fresh Sabzi Mandi", "9822100004", "Gultekdi, Pune"],
];

// which supplier usually brings what (index into SUPPLIERS)
const SUPPLIER_FOR = { Dairy: 1, Bakery: 1, Vegetables: 3, Grocery: 0, Snacks: 2, Beverages: 2, Household: 2, "Personal Care": 2 };
const PERISHABLE = { Dairy: 6, Bakery: 4, Vegetables: 5 }; // shelf life in days

const DAYS = 120;
const HOUR_WEIGHTS = [5, 9, 10, 7, 5, 4, 3, 3, 4, 6, 9, 11, 10, 7, 3]; // 7am .. 9pm

function weightedHour() {
  const total = HOUR_WEIGHTS.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let i = 0; i < HOUR_WEIGHTS.length; i++) {
    if ((r -= HOUR_WEIGHTS[i]) < 0) return 7 + i;
  }
  return 21;
}

async function main() {
  await ensureDatabase();
  const reset = process.argv.includes("--reset");
  await sequelize.sync({ force: reset });

  if ((await Product.count()) > 0) {
    console.log("The database already has data. Run `npm run seed -- --reset` to start fresh.");
    return;
  }

  console.log("Creating a demo shop, this takes a minute...");
  const now = new Date();
  const start = addDays(now, -DAYS);

  const owner = await User.create({
    name: "Ramesh Gupta", email: "demo@dukaandost.in", role: "owner",
    passwordHash: await bcrypt.hash("demo1234", 10),
  });
  await User.create({
    name: "Raju (helper)", email: "raju@dukaandost.in", role: "staff",
    passwordHash: await bcrypt.hash("demo1234", 10),
  });

  await Setting.bulkCreate([
    { key: "shopName", value: "Gupta General Store" },
    { key: "shopAddress", value: "Shop 4, Karve Road, Kothrud, Pune 411038" },
    { key: "shopPhone", value: "9822098220" },
    { key: "gstin", value: "27ABCDE1234F1Z5" },
    { key: "invoiceFooter", value: "Thank you, visit again! Goods once sold will not be taken back." },
  ]);

  const suppliers = await Supplier.bulkCreate(SUPPLIERS.map(([name, phone, address]) => ({ name, phone, address })));
  const customers = await Customer.bulkCreate(CUSTOMERS.map(([name, phone], i) => ({ name, phone, address: "Kothrud, Pune", createdAt: addDays(start, i * 3) })));

  const products = [];
  for (let i = 0; i < PRODUCTS.length; i++) {
    const [name, category, unit, costPrice, sellPrice, gstRate, pop] = PRODUCTS[i];
    const opening = Math.ceil(pop * DAYS * 2.5) + randInt(10, 30); // plenty, so the history has no stock-outs
    const p = await Product.create({
      name, category, unit, costPrice, sellPrice, gstRate, stock: opening,
      sku: ean13(`890${String(1000000 + i * 7919).padStart(9, "0")}`), // 890 = India
      reorderLevel: Math.max(3, Math.ceil(pop * 2)),
      supplierId: suppliers[SUPPLIER_FOR[category]].id,
    });
    await StockMovement.create({ productId: p.id, change: opening, reason: "opening", note: "Opening stock", createdAt: start });
    products.push({ id: p.id, pop, category });
  }
  const sellable = products.filter((p) => p.pop > 0);
  const regulars = customers.slice(0, 9).map((c) => c.id); // the ones who take udhaar

  let bills = 0;
  for (let day = 1; day <= DAYS; day++) {
    const date = addDays(start, day);
    const weekend = [0, 6].includes(date.getDay());
    const growth = 1 + (day / DAYS) * 0.25; // shop slowly getting busier
    const nBills = Math.max(8, Math.round(gauss(44, 7) * growth * (weekend ? 1.35 : 1)));

    await sequelize.transaction(async (t) => {
      // pick all the bill times for the day first, so invoice numbers follow the clock
      const times = Array.from({ length: nBills }, () => {
        const when = new Date(date);
        when.setHours(weightedHour(), randInt(0, 59), randInt(0, 59), 0);
        return when;
      }).filter((w) => w <= now).sort((a, b) => a - b);

      for (const when of times) {

        let items = sample(sellable, randInt(1, 5))
          .filter((p) => rand() < Math.min(0.95, p.pop / 6))
          .map((p) => ({ productId: p.id, qty: pick([1, 1, 1, 2, 2, 3]) }));
        if (!items.length) items = [{ productId: pick(sellable.filter((p) => p.pop >= 5)).id, qty: 1 }];

        const roll = rand();
        let paymentMode = "cash";
        let customerId = null;
        if (roll < 0.1) { paymentMode = "credit"; customerId = pick(regulars); }
        else if (roll < 0.55) paymentMode = "upi";
        else if (roll < 0.6) paymentMode = "card";
        if (!customerId && rand() < 0.25) customerId = pick(customers).id;

        try {
          await createSale({
            items, paymentMode, customerId, discount: rand() < 0.1 ? 5 : 0,
            amountPaid: 0, userId: owner.id, when, transaction: t,
          });
          bills++;
        } catch (err) {
          if (!(err instanceof AppError)) throw err; // out of stock etc. - nothing written, skip the bill
        }
      }

      // udhaar customers pay back now and then
      if (day % 6 === 0) {
        for (const cid of sample(regulars, 3)) {
          const row = await KhataEntry.findOne({
            attributes: [[sequelize.literal("SUM(CASE WHEN type = 'credit' THEN amount ELSE -amount END)"), "due"]],
            where: { customerId: cid }, raw: true, transaction: t,
          });
          const due = Number(row?.due) || 0;
          if (due > 100) {
            const evening = new Date(date); evening.setHours(19, 30, 0, 0);
            await KhataEntry.create({
              customerId: cid, type: "payment", amount: Math.round((due * pick([0.5, 0.8, 1])) / 10) * 10,
              note: pick(["Cash", "UPI", "Paid at counter"]), entryAt: evening,
            }, { transaction: t });
          }
        }
      }

      const spentOn = localDate(date);
      if (date.getDate() === 1) {
        await Expense.bulkCreate([
          { category: "Rent", amount: 9000, note: "Shop rent", spentOn },
          { category: "Salary", amount: 7000, note: "Helper - Raju", spentOn },
          { category: "Electricity", amount: randInt(1800, 2600), note: "MSEB bill", spentOn },
        ], { transaction: t });
      }
      if (rand() < 0.15) {
        await Expense.create({ category: pick(["Transport", "Packaging", "Repairs"]), amount: randInt(150, 900), spentOn }, { transaction: t });
      }
    });
    if (day % 20 === 0) process.stdout.write(`  ${day}/${DAYS} days\n`);
  }

  // a few supplier purchases so that screen isn't empty
  for (let k = 0; k < 6; k++) {
    const when = addDays(now, -(100 - k * 18));
    const rows = sample(products.filter((p) => p.pop > 0), 5).map((p) => ({ productId: p.id, qty: randInt(10, 40) }));
    const dbProducts = await Product.findAll({ where: { id: rows.map((r) => r.productId) } });
    const cost = Object.fromEntries(dbProducts.map((p) => [p.id, Number(p.costPrice)]));
    const purchase = await Purchase.create({
      supplierId: suppliers[k % suppliers.length].id, billNo: `SGT/${2400 + k}`, purchasedAt: when,
      total: rows.reduce((s, r) => s + r.qty * cost[r.productId], 0),
    });
    for (const r of rows) {
      await PurchaseItem.create({ purchaseId: purchase.id, productId: r.productId, qty: r.qty, costPrice: cost[r.productId],
        expiryDate: localDate(addDays(when, 180)) });
      await Product.increment("stock", { by: r.qty, where: { id: r.productId } });
      await StockMovement.create({ productId: r.productId, change: r.qty, reason: "purchase", note: `Purchase #${purchase.id}`, createdAt: when });
    }
  }

  // fresh stock that arrived this week, a couple of batches close to expiry so the alert has something to show
  const fresh = products.filter((p) => PERISHABLE[p.category] && p.pop > 0).slice(0, 4);
  for (const [k, p] of fresh.entries()) {
    const arrived = addDays(now, -(k + 2));
    const row = await Product.findByPk(p.id);
    const qtyIn = Math.ceil(p.pop * 3);
    const purchase = await Purchase.create({
      supplierId: row.supplierId, billNo: `DLY/${880 + k}`, purchasedAt: arrived, total: qtyIn * Number(row.costPrice),
    });
    await PurchaseItem.create({
      purchaseId: purchase.id, productId: p.id, qty: qtyIn, costPrice: row.costPrice,
      expiryDate: localDate(addDays(arrived, PERISHABLE[p.category] - (k < 2 ? 2 : 0))),
    });
  }

  // bring stock to a realistic level today: a few items nearly out, the rest 1-3 weeks of stock
  const lowOnes = new Set(sample(products.filter((p) => p.pop >= 2), 7).map((p) => p.id));
  for (const p of products) {
    const row = await Product.findByPk(p.id);
    const target = lowOnes.has(p.id) ? pick([0, 1, 2, 3, 5, 8]) : Math.ceil(p.pop * (9 + rand() * 11)) + 4;
    const diff = target - Number(row.stock);
    if (diff < 0 || lowOnes.has(p.id)) {
      await row.update({ stock: target });
      await StockMovement.create({ productId: p.id, change: diff, reason: "adjustment", note: "Stock count" });
    }
  }

  // fixed monthly costs post themselves from now on (this month is already in the books)
  await RecurringExpense.bulkCreate([
    { category: "Rent", amount: 9000, note: "Shop rent", dayOfMonth: 1, lastPostedMonth: localDate(now).slice(0, 7) },
    { category: "Salary", amount: 7000, note: "Helper - Raju", dayOfMonth: 1, lastPostedMonth: localDate(now).slice(0, 7) },
    { category: "Electricity", amount: 2200, note: "MSEB bill (approx.)", dayOfMonth: 5, lastPostedMonth: localDate(now).slice(0, 7) },
  ]);

  // run every automatic job once so alerts, orders and the backup are there from the start
  await Notification.destroy({ where: {} });
  await JobRun.destroy({ where: {} });
  for (const r of await automation.runAll()) console.log(`  [auto] ${r.job}: ${r.message}`);

  console.log(`Done! ${PRODUCTS.length} products, ${CUSTOMERS.length} customers and ${bills} bills created.`);
  console.log("Log in with demo@dukaandost.in / demo1234");
}

main()
  .catch((err) => { console.error(err); process.exitCode = 1; })
  .finally(() => sequelize.close());
