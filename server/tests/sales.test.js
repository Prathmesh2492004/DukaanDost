const { resetDb, loginAsOwner, addProduct, addCustomer, sequelize } = require("./helpers");
const { Product, Sale, KhataEntry } = require("../src/models");
const { taxPart, createSale } = require("../src/services/saleService");

let api;
beforeEach(async () => {
  await resetDb();
  api = await loginAsOwner();
});
afterAll(() => sequelize.close());

const checkout = (body) => api.post("/api/sales").send(body);

test("cash sale reduces stock and creates an invoice", async () => {
  const p = await addProduct({ stock: 10 });
  const res = await checkout({ items: [{ productId: p.id, qty: 3 }], paymentMode: "cash" });
  expect(res.status).toBe(201);
  expect(res.body.invoiceNo).toMatch(/^INV-\d{8}-0001$/);
  expect(Number((await p.reload()).stock)).toBe(7);
  const sale = await Sale.findByPk(res.body.id);
  expect(Number(sale.total)).toBe(84);
  expect(Number(sale.amountPaid)).toBe(84);
});

test("can't sell more than what's in stock", async () => {
  const p = await addProduct({ stock: 2 });
  const res = await checkout({ items: [{ productId: p.id, qty: 5 }] });
  expect(res.status).toBe(400);
  expect(res.body.error).toMatch(/left in stock/);
  expect(Number((await p.reload()).stock)).toBe(2);
});

test("duplicate lines of the same product are merged before checking stock", async () => {
  const p = await addProduct({ stock: 3 });
  const res = await checkout({ items: [{ productId: p.id, qty: 2 }, { productId: p.id, qty: 2 }] });
  expect(res.status).toBe(400);
});

test("udhaar bill goes into the customer's khata", async () => {
  const p = await addProduct({ sellPrice: 100, stock: 10 });
  const c = await addCustomer();
  const res = await checkout({ items: [{ productId: p.id, qty: 2 }], paymentMode: "credit", customerId: c.id, amountPaid: 50 });
  expect(res.status).toBe(201);
  expect(Number(await KhataEntry.sum("amount", { where: { customerId: c.id } }))).toBe(150);

  const detail = await api.get(`/api/customers/${c.id}`);
  expect(detail.body.balance).toBe(150);
  expect(detail.body.whatsapp).toContain("wa.me/919822012345");
});

test("udhaar bill needs a customer", async () => {
  const p = await addProduct();
  const res = await checkout({ items: [{ productId: p.id, qty: 1 }], paymentMode: "credit" });
  expect(res.status).toBe(400);
});

test("GST is pulled out of inclusive prices and discount scales it down", async () => {
  const p = await addProduct({ sellPrice: 118, gstRate: 18, stock: 10 });
  const full = await createSale({ items: [{ productId: p.id, qty: 1 }] });
  expect(Number(full.taxTotal)).toBe(18);

  const half = await createSale({ items: [{ productId: p.id, qty: 1 }], discount: 59 });
  expect(Number(half.total)).toBe(59);
  expect(Number(half.taxTotal)).toBe(9);

  await expect(createSale({ items: [{ productId: p.id, qty: 1 }], discount: 500 })).rejects.toThrow(/Discount/);
});

test("taxPart helper", () => {
  expect(taxPart(118, 18)).toBeCloseTo(18);
  expect(taxPart(100, 0)).toBe(0);
});

test("invoice numbers go up one by one", async () => {
  const p = await addProduct();
  const a = await createSale({ items: [{ productId: p.id, qty: 1 }] });
  const b = await createSale({ items: [{ productId: p.id, qty: 1 }] });
  expect(a.invoiceNo.endsWith("0001")).toBe(true);
  expect(b.invoiceNo.endsWith("0002")).toBe(true);
});

test("cancelling a bill restores stock and removes the udhaar", async () => {
  const p = await addProduct({ sellPrice: 100, stock: 10 });
  const c = await addCustomer();
  const res = await checkout({ items: [{ productId: p.id, qty: 4 }], paymentMode: "credit", customerId: c.id });
  const voided = await api.post(`/api/sales/${res.body.id}/void`);
  expect(voided.status).toBe(200);
  expect(Number((await p.reload()).stock)).toBe(10);
  expect(await KhataEntry.count()).toBe(0);
  expect((await api.post(`/api/sales/${res.body.id}/void`)).status).toBe(400);
});

test("invoice includes items and GST split", async () => {
  const p = await addProduct({ name: "Amul Butter", gstRate: 12, sellPrice: 56 });
  const res = await checkout({ items: [{ productId: p.id, qty: 2 }] });
  const inv = await api.get(`/api/sales/${res.body.id}`);
  expect(inv.body.sale.items[0].productName).toBe("Amul Butter");
  expect(inv.body.gstSummary[0]).toEqual({ rate: 12, taxable: 100, cgst: 6, sgst: 6 });
});

test("purchase adds stock and updates cost price", async () => {
  const p = await addProduct({ stock: 5, costPrice: 20 });
  const res = await api.post("/api/purchases").send({ items: [{ productId: p.id, qty: 10, costPrice: 21 }] });
  expect(res.status).toBe(201);
  await p.reload();
  expect(Number(p.stock)).toBe(15);
  expect(Number(p.costPrice)).toBe(21);
});

test("khata payment lowers the balance", async () => {
  const c = await addCustomer();
  await api.post(`/api/customers/${c.id}/khata`).send({ type: "credit", amount: 500 });
  const res = await api.post(`/api/customers/${c.id}/khata`).send({ type: "payment", amount: 200 });
  expect(res.body.balance).toBe(300);
});

test("product CRUD and stock adjustment", async () => {
  const created = await api.post("/api/products").send({ name: "Maggi", sellPrice: 14, costPrice: 12, gstRate: 12, stock: 20 });
  expect(created.status).toBe(201);
  const id = created.body.id;

  expect((await api.post(`/api/products/${id}/adjust`).send({ change: -25 })).status).toBe(400);
  const adj = await api.post(`/api/products/${id}/adjust`).send({ change: -2, reason: "Damaged" });
  expect(Number(adj.body.stock)).toBe(18);

  const detail = await api.get(`/api/products/${id}`);
  expect(detail.body.movements.map((m) => m.reason)).toEqual(["adjustment", "opening"]);

  await api.del(`/api/products/${id}`);
  expect((await api.get(`/api/products/${id}`)).status).toBe(404);
  expect(await Product.count()).toBe(1); // soft deleted, still in the db for old bills
});

test("reports add up", async () => {
  const p = await addProduct({ sellPrice: 105, costPrice: 84, gstRate: 5, stock: 10 });
  await checkout({ items: [{ productId: p.id, qty: 2 }] });
  await api.post("/api/expenses").send({ category: "Rent", amount: 50 });
  const r = (await api.get("/api/reports")).body;
  expect(r.revenue).toBe(210);
  expect(r.tax).toBe(10);
  expect(r.cogs).toBe(160);
  expect(r.grossProfit).toBe(40);
  expect(r.netProfit).toBe(-10);
});
