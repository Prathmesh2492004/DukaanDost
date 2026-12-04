const { resetDb, addProduct, sequelize } = require("./helpers");
const { holtForecast, weekdayFactors, restockPlan, abcAnalysis } = require("../src/services/analytics");
const { createSale } = require("../src/services/saleService");
const { addDays } = require("../src/utils/helpers");

beforeEach(resetDb);
afterAll(() => sequelize.close());

test("flat history gives a flat forecast", () => {
  holtForecast(Array(30).fill(5), 7).forEach((v) => expect(v).toBeCloseTo(5, 1));
});

test("forecast never goes negative", () => {
  holtForecast([10, 8, 6, 4, 2, 0, 0, 0], 7).forEach((v) => expect(v).toBeGreaterThanOrEqual(0));
});

test("forecast follows an upward trend", () => {
  const series = Array.from({ length: 40 }, (_, i) => i + 1);
  expect(holtForecast(series, 3)[0]).toBeGreaterThan(25);
});

test("empty history", () => {
  expect(holtForecast([], 3)).toEqual([0, 0, 0]);
});

test("busy Sundays get a bigger weekday factor", () => {
  const last = new Date(2026, 10, 22); // a Sunday
  const series = [];
  for (let i = 27; i >= 0; i--) series.push(addDays(last, -i).getDay() === 0 ? 20 : 10);
  const f = weekdayFactors(series, last);
  expect(f[0]).toBeGreaterThan(f[1]);
});

test("restock plan flags fast movers that are running low and dead stock", async () => {
  const milk = await addProduct({ name: "Milk", stock: 500 });
  await addProduct({ name: "Gift Box", stock: 10 });
  for (let i = 1; i <= 21; i++) {
    await createSale({ items: [{ productId: milk.id, qty: 10 }], when: addDays(new Date(), -i) });
  }
  await milk.update({ stock: 15 });

  const plan = Object.fromEntries((await restockPlan({ leadDays: 3, coverDays: 7 })).map((r) => [r.name, r]));
  expect(plan.Milk.status).toBe("reorder");
  expect(plan.Milk.suggested).toBeGreaterThan(50);
  expect(plan["Gift Box"].status).toBe("dead");
});

test("ABC puts the big earner in class A", async () => {
  const big = await addProduct({ name: "Big seller", sellPrice: 100, stock: 500 });
  const small = await addProduct({ name: "Small seller", sellPrice: 10, stock: 500 });
  await createSale({ items: [{ productId: big.id, qty: 50 }, { productId: small.id, qty: 2 }] });
  const rows = await abcAnalysis();
  expect(rows[0].name).toBe("Big seller");
  expect(rows[0].class).toBe("A");
});
