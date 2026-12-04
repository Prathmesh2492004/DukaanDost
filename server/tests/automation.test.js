const fs = require("fs");
const os = require("os");
const path = require("path");
const { resetDb, loginAsOwner, addProduct, addCustomer, sequelize } = require("./helpers");
const {
  Notification, Supplier, PurchaseOrder, RecurringExpense, Expense, JobRun, KhataEntry, Product,
} = require("../src/models");
const automation = require("../src/services/automation");
const barcode = require("../src/services/barcode");
const { createSale } = require("../src/services/saleService");
const { createPurchase } = require("../src/services/purchaseService");
const { addDays, localDate } = require("../src/utils/helpers");

let api;
beforeEach(async () => {
  await resetDb();
  api = await loginAsOwner();
});
afterAll(() => sequelize.close());

const waitFor = async (check) => {
  for (let i = 0; i < 40; i++) {
    if (await check()) return true;
    await new Promise((r) => setTimeout(r, 25));
  }
  return false;
};

// ---------------------------------------------------------------- barcodes

test("EAN-13 check digit and internal barcodes", () => {
  expect(barcode.isValidEan13("4006381333931")).toBe(true); // the standard textbook example
  expect(barcode.isValidEan13("4006381333932")).toBe(false);
  const code = barcode.internalBarcode(42);
  expect(code).toMatch(/^200\d{10}$/);
  expect(barcode.isValidEan13(code)).toBe(true);
});

test("a product saved without a barcode gets one automatically", async () => {
  const res = await api.post("/api/products").send({ name: "Loose Sugar", sellPrice: 46, unit: "kg" });
  expect(res.status).toBe(201);
  expect(barcode.isValidEan13(res.body.sku)).toBe(true);
});

test("scanning a known barcode returns the product and its stock status", async () => {
  const p = await addProduct({ sku: "8901030865278", stock: 2, reorderLevel: 5 });
  const res = await api.get("/api/products/barcode/8901030865278");
  expect(res.body.found).toBe(true);
  expect(res.body.product.id).toBe(p.id);
  expect(res.body.status).toBe("low");
});

test("scanning an unknown barcode looks it up online and suggests details", async () => {
  const realFetch = global.fetch;
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ status: 1, product: { product_name: "Masala Noodles", brands: "Maggi", quantity: "70 g", categories_tags: ["en:instant-noodles"] } }),
  });
  try {
    const res = await api.get("/api/products/barcode/8901058000290");
    expect(res.body.found).toBe(false);
    expect(res.body.suggestion).toEqual({ name: "Maggi Masala Noodles 70 g", category: "Snacks", source: "Open Food Facts" });
  } finally {
    global.fetch = realFetch;
  }
});

test("lookup fails quietly when offline", async () => {
  const realFetch = global.fetch;
  global.fetch = jest.fn().mockRejectedValue(new Error("offline"));
  try {
    expect(await barcode.lookupBarcode("8901058000290")).toBeNull();
  } finally {
    global.fetch = realFetch;
  }
});

// ---------------------------------------------------------------- alerts

test("a bill that empties the shelf raises an alert straight away", async () => {
  const p = await addProduct({ name: "Amul Butter", stock: 3, reorderLevel: 2 });
  await api.post("/api/sales").send({ items: [{ productId: p.id, qty: 3 }] });
  expect(await waitFor(async () => (await Notification.count()) > 0)).toBe(true);
  const n = await Notification.findOne();
  expect(n.title).toBe("Amul Butter is out of stock");
  expect(n.severity).toBe("danger");
});

test("the same alert is never raised twice", async () => {
  await addProduct({ stock: 1, reorderLevel: 5 });
  await automation.lowStock();
  await automation.lowStock();
  expect(await Notification.count()).toBe(1);
});

test("smart low-stock level follows real sales", async () => {
  const p = await addProduct({ stock: 500, reorderLevel: 5 });
  for (let i = 1; i <= 21; i++) await createSale({ items: [{ productId: p.id, qty: 10 }], when: addDays(new Date(), -i) });
  await automation.reorderLevels();
  await p.reload();
  // ~10 a day x (3 days delivery + 2 safety)
  expect(Number(p.reorderLevel)).toBeGreaterThanOrEqual(40);
  expect(Number(p.reorderLevel)).toBeLessThanOrEqual(60);
});

test("expiry check assumes first-in-first-out", async () => {
  const p = await addProduct({ name: "Curd", stock: 0 });
  // old batch (expired, but already sold) and a new one expiring in 2 days
  await createPurchase({ items: [{ productId: p.id, qty: 10, costPrice: 30, expiryDate: localDate(addDays(new Date(), -5)) }], purchasedAt: addDays(new Date(), -10) });
  await createSale({ items: [{ productId: p.id, qty: 10 }] });
  await createPurchase({ items: [{ productId: p.id, qty: 6, costPrice: 30, expiryDate: localDate(addDays(new Date(), 2)) }] });

  const batches = await automation.expiringBatches(15);
  expect(batches).toHaveLength(1);
  expect(batches[0].qty).toBe(6);
  expect(batches[0].daysLeft).toBe(2);

  await automation.expiry();
  expect((await Notification.findOne()).title).toBe("Curd expires in 2 days");
});

test("overdue udhaar is found and a WhatsApp reminder is ready", async () => {
  const c = await addCustomer();
  await KhataEntry.create({ customerId: c.id, type: "credit", amount: 800, entryAt: addDays(new Date(), -40) });
  const fresh = await addCustomer({ name: "New", phone: "9000000000" });
  await KhataEntry.create({ customerId: fresh.id, type: "credit", amount: 100 });

  const list = await automation.overdueCustomers(15);
  expect(list).toHaveLength(1);
  expect(list[0].name).toBe("Sunita");
  expect(list[0].whatsapp).toContain("wa.me/919822012345");

  const res = await api.get("/api/automation/reminders");
  expect(res.body.customers).toHaveLength(1);
});

test("recurring expenses post once a month", async () => {
  await RecurringExpense.create({ category: "Rent", amount: 9000, dayOfMonth: 1 });
  await automation.recurringExpenses();
  await automation.recurringExpenses();
  const rows = await Expense.findAll();
  expect(rows).toHaveLength(1);
  expect(Number(rows[0].amount)).toBe(9000);
  expect(rows[0].spentOn).toBe(`${localDate().slice(0, 7)}-01`);
});

// ---------------------------------------------------------------- purchase orders

test("draft orders are made per supplier and not duplicated", async () => {
  const dairy = await Supplier.create({ name: "Dairy Co", phone: "9822100002" });
  const fmcg = await Supplier.create({ name: "FMCG Agency" });
  const milk = await addProduct({ name: "Milk", stock: 500, supplierId: dairy.id });
  const chips = await addProduct({ name: "Chips", stock: 500, supplierId: fmcg.id });
  for (let i = 1; i <= 21; i++) {
    await createSale({ items: [{ productId: milk.id, qty: 10 }, { productId: chips.id, qty: 5 }], when: addDays(new Date(), -i) });
  }
  await milk.update({ stock: 5 });
  await chips.update({ stock: 3 });

  await automation.purchaseOrders();
  await automation.purchaseOrders(); // second run shouldn't add the same items again
  const orders = await PurchaseOrder.findAll({ include: ["items"] });
  expect(orders).toHaveLength(2);
  expect(orders.every((o) => o.autoGenerated && o.items.length === 1)).toBe(true);
});

test("purchase order: send on WhatsApp, then receive into stock", async () => {
  const s = await Supplier.create({ name: "Dairy Co", phone: "9822100002" });
  const p = await addProduct({ name: "Milk", stock: 2, costPrice: 30 });
  const po = await api.post("/api/orders/0/send"); // missing order
  expect(po.status).toBe(404);

  const order = await PurchaseOrder.create({ supplierId: s.id });
  await order.createItem({ productId: p.id, qty: 20, costPrice: 30 });

  const sent = await api.post(`/api/orders/${order.id}/send`);
  expect(sent.body.status).toBe("sent");
  expect(sent.body.whatsapp).toContain("wa.me/919822100002");
  expect(decodeURIComponent(sent.body.whatsapp)).toContain("Milk - 20 pcs");

  const got = await api.post(`/api/orders/${order.id}/receive`).send({ items: [{ productId: p.id, qty: 18, costPrice: 31 }] });
  expect(got.body.status).toBe("received");
  await p.reload();
  expect(Number(p.stock)).toBe(20);
  expect(Number(p.costPrice)).toBe(31);
  expect((await api.post(`/api/orders/${order.id}/receive`)).status).toBe(400);
});

// ---------------------------------------------------------------- scheduler + backup

test("backup writes a JSON file and keeps only the latest ones", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dd-backup-"));
  process.env.BACKUP_DIR = dir;
  fs.writeFileSync(path.join(dir, "dukaandost-2000-01-01.json"), "{}");
  await sequelize.models.Setting.create({ key: "backupKeep", value: "1" });
  try {
    await addProduct();
    await automation.backup();
    const files = fs.readdirSync(dir);
    expect(files).toEqual([`dukaandost-${localDate()}.json`]);
    const data = JSON.parse(fs.readFileSync(path.join(dir, files[0])));
    expect(data.tables.Product).toHaveLength(1);
    expect(data.tables.User[0].passwordHash).toBeTruthy(); // full copy, so it can really be restored
  } finally {
    delete process.env.BACKUP_DIR;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("tick runs morning jobs once a day and waits for closing time", async () => {
  process.env.BACKUP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "dd-tick-"));
  try {
    const early = new Date(); early.setHours(7, 0, 0, 0);
    expect(await automation.tick("schedule", early)).toEqual([]); // before 09:00 nothing runs

    const morning = new Date(); morning.setHours(10, 0, 0, 0);
    const first = await automation.tick("schedule", morning);
    expect(first.map((r) => r.job)).not.toContain("dailySummary");
    expect(first.length).toBe(Object.keys(automation.JOBS).length - 1);

    expect(await automation.tick("schedule", morning)).toEqual([]); // already done today

    const night = new Date(); night.setHours(22, 0, 0, 0);
    expect((await automation.tick("schedule", night)).map((r) => r.job)).toEqual(["dailySummary"]);
    expect(await JobRun.count({ where: { status: "failed" } })).toBe(0);
  } finally {
    fs.rmSync(process.env.BACKUP_DIR, { recursive: true, force: true });
    delete process.env.BACKUP_DIR;
  }
});

test("notifications API: list, count and mark read", async () => {
  await Notification.bulkCreate([{ type: "x", title: "one" }, { type: "x", title: "two" }]);
  expect((await api.get("/api/notifications/count")).body.unread).toBe(2);
  await api.post("/api/notifications/read-all");
  expect((await api.get("/api/notifications")).body.unread).toBe(0);
});

test("staff can't trigger jobs", async () => {
  await api.post("/api/users").send({ name: "Raju", email: "raju@shop.in", password: "secret123" });
  const { app, request } = require("./helpers");
  const login = await request(app).post("/api/auth/login").send({ email: "raju@shop.in", password: "secret123" });
  const res = await request(app).post("/api/automation/run/lowStock").set("Authorization", `Bearer ${login.body.token}`);
  expect(res.status).toBe(403);
  expect(await Product.count()).toBe(0);
});
