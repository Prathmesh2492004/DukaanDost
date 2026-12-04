const { app, request, resetDb, loginAsOwner, addProduct, addCustomer, sequelize } = require("./helpers");
const { Notification, Sale } = require("../src/models");
const { createSale } = require("../src/services/saleService");
const { addDays } = require("../src/utils/helpers");

let owner;
let staff; // logged in as a staff member with the default (counter) permissions
let staffId;

async function loginStaff() {
  const res = await request(app).post("/api/auth/login").send({ email: "raju@shop.in", password: "secret123" });
  const as = (m, u) => request(app)[m](u).set("Authorization", `Bearer ${res.body.token}`);
  return { user: res.body.user, get: (u) => as("get", u), post: (u) => as("post", u), put: (u) => as("put", u),
    patch: (u) => as("patch", u), del: (u) => as("delete", u) };
}

beforeEach(async () => {
  await resetDb();
  owner = await loginAsOwner();
  staffId = (await owner.post("/api/users").send({ name: "Raju", email: "raju@shop.in", password: "secret123" })).body.id;
  staff = await loginStaff();
});
afterAll(() => sequelize.close());

test("new staff get only the counter permissions", () => {
  expect(staff.user.role).toBe("staff");
  expect(staff.user.permissions.sort()).toEqual(["billing", "customers.add", "products.view"]);
});

test("staff can make a normal bill", async () => {
  const p = await addProduct({ stock: 10 });
  const res = await staff.post("/api/sales").send({ items: [{ productId: p.id, qty: 2 }], paymentMode: "upi" });
  expect(res.status).toBe(201);
});

test("staff can't add, edit, delete products or change stock", async () => {
  const p = await addProduct();
  expect((await staff.post("/api/products").send({ name: "X", sellPrice: 10 })).status).toBe(403);
  expect((await staff.put(`/api/products/${p.id}`).send({ name: "X", sellPrice: 10 })).status).toBe(403);
  expect((await staff.del(`/api/products/${p.id}`)).status).toBe(403);
  expect((await staff.post(`/api/products/${p.id}/adjust`).send({ change: 5 })).status).toBe(403);
  expect((await staff.post("/api/products/generate-barcodes")).status).toBe(403);
});

test("staff don't see cost prices or stock history", async () => {
  const p = await addProduct({ sku: "4006381333931" });
  const list = await staff.get("/api/products");
  expect(list.body[0].costPrice).toBeUndefined();
  expect(list.body[0].sellPrice).toBeDefined();
  const one = await staff.get(`/api/products/${p.id}`);
  expect(one.body.product.costPrice).toBeUndefined();
  expect(one.body.movements).toEqual([]);
  const scan = await staff.get("/api/products/barcode/4006381333931");
  expect(scan.body.product.costPrice).toBeUndefined();
  expect((await owner.get("/api/products")).body[0].costPrice).toBeDefined();
});

test("unknown barcode: staff aren't offered to create the product", async () => {
  const res = await staff.get("/api/products/barcode/8906012345678");
  expect(res.body).toMatchObject({ found: false, canAdd: false, suggestion: null });
});

test("staff can't give discounts, change prices or give udhaar", async () => {
  const p = await addProduct({ sellPrice: 100, stock: 10 });
  const c = await addCustomer();
  expect((await staff.post("/api/sales").send({ items: [{ productId: p.id, qty: 1 }], discount: 10 })).status).toBe(403);
  expect((await staff.post("/api/sales").send({ items: [{ productId: p.id, qty: 1 }], paymentMode: "credit", customerId: c.id })).status).toBe(403);

  // a changed price from the screen is ignored, the product's price is used
  const res = await staff.post("/api/sales").send({ items: [{ productId: p.id, qty: 1, price: 1 }] });
  const sale = await Sale.findByPk(res.body.id);
  expect(Number(sale.total)).toBe(100);
});

test("staff only see their own bills from today", async () => {
  const p = await addProduct({ stock: 50 });
  const ownerSale = await createSale({ items: [{ productId: p.id, qty: 1 }], userId: 1 });
  await createSale({ items: [{ productId: p.id, qty: 1 }], userId: staffId, when: addDays(new Date(), -2) });
  const mine = await staff.post("/api/sales").send({ items: [{ productId: p.id, qty: 1 }] });

  const list = await staff.get("/api/sales?start=2020-01-01");
  expect(list.body.ownOnly).toBe(true);
  expect(list.body.sales.map((s) => s.id)).toEqual([mine.body.id]);

  expect((await staff.get(`/api/sales/${mine.body.id}`)).status).toBe(200);
  expect((await staff.get(`/api/sales/${ownerSale.id}`)).status).toBe(403);
  expect((await staff.post(`/api/sales/${mine.body.id}/void`)).status).toBe(403);
});

test("staff can add a customer but can't see who owes what", async () => {
  const c = await addCustomer();
  await owner.post(`/api/customers/${c.id}/khata`).send({ type: "credit", amount: 500 });
  expect((await staff.post("/api/customers").send({ name: "New One" })).status).toBe(201);

  const list = await staff.get("/api/customers?due=1");
  expect(list.body.totalDue).toBeNull();
  expect(list.body.customers).toHaveLength(2);
  expect(list.body.customers[0].balance).toBeUndefined();

  expect((await staff.get(`/api/customers/${c.id}`)).status).toBe(403);
  expect((await staff.post(`/api/customers/${c.id}/khata`).send({ type: "payment", amount: 100 })).status).toBe(403);
});

test("money, stock-buying and admin areas are closed to staff", async () => {
  const closed = [
    ["get", "/api/dashboard"], ["get", "/api/reports"], ["get", "/api/reports/export.csv"], ["get", "/api/insights"],
    ["get", "/api/expenses"], ["post", "/api/expenses"], ["get", "/api/purchases"], ["post", "/api/purchases"],
    ["get", "/api/orders"], ["post", "/api/orders/generate"], ["get", "/api/suppliers"], ["post", "/api/suppliers"],
    ["get", "/api/users"], ["get", "/api/automation"], ["post", "/api/automation/run-all"], ["get", "/api/automation/backups"],
    ["put", "/api/settings"],
  ];
  for (const [method, url] of closed) {
    const res = await staff[method === "delete" ? "del" : method](url).send({});
    expect([url, res.status]).toEqual([url, 403]);
  }
});

test("staff only see shop details from settings, not automation setup", async () => {
  const res = await staff.get("/api/settings");
  expect(res.body.shopName).toBeDefined();
  expect(res.body.morningTime).toBeUndefined();
});

test("alerts only go to people who can act on them", async () => {
  await Notification.bulkCreate([
    { type: "low_stock", title: "low" }, { type: "summary", title: "money" }, { type: "khata", title: "udhaar" },
  ]);
  expect((await staff.get("/api/notifications/count")).body.unread).toBe(0);
  expect((await owner.get("/api/notifications/count")).body.unread).toBe(3);

  await owner.patch(`/api/users/${staffId}`).send({ permissions: ["billing", "stock.adjust"] });
  const items = (await staff.get("/api/notifications")).body.items.map((n) => n.title);
  expect(items).toEqual(["low"]);
});

test("owner can give a staff member extra permissions, and take them back", async () => {
  await owner.patch(`/api/users/${staffId}`).send({ permissions: ["billing", "products.view", "products.manage"] });
  expect((await staff.post("/api/products").send({ name: "Maggi", sellPrice: 14 })).status).toBe(201);

  // takes effect on the very next request, no need to log in again
  await owner.patch(`/api/users/${staffId}`).send({ permissions: ["billing"] });
  expect((await staff.post("/api/products").send({ name: "Maggi 2", sellPrice: 14 })).status).toBe(403);
  expect((await staff.get("/api/products")).status).toBe(403);

  await owner.patch(`/api/users/${staffId}`).send({ permissions: null }); // back to defaults
  expect((await staff.get("/api/auth/me")).body.user.permissions).toContain("products.view");
});

test("junk permission names are ignored and the owner can't be restricted", async () => {
  const res = await owner.patch(`/api/users/${staffId}`).send({ permissions: ["billing", "superpowers"] });
  expect(res.body.permissions).toEqual(["billing"]);
  expect((await owner.patch("/api/users/1").send({ permissions: [] })).status).toBe(400);
});
