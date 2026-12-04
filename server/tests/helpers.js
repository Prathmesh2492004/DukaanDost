const request = require("supertest");
const app = require("../src/app");
const { sequelize, Product, Customer } = require("../src/models");

async function resetDb() {
  await sequelize.sync({ force: true });
}

// creates the owner account and returns an authed supertest agent-ish helper
async function loginAsOwner() {
  const res = await request(app).post("/api/auth/setup")
    .send({ name: "Test Owner", email: "owner@test.in", password: "secret123" });
  const token = res.body.token;
  const as = (method, url) => request(app)[method](url).set("Authorization", `Bearer ${token}`);
  return { token, get: (u) => as("get", u), post: (u) => as("post", u), put: (u) => as("put", u),
    patch: (u) => as("patch", u), del: (u) => as("delete", u) };
}

function addProduct(overrides = {}) {
  return Product.create({
    name: "Tata Salt 1kg", sku: `SKU${Math.random().toString(36).slice(2, 8)}`,
    costPrice: 22, sellPrice: 28, gstRate: 0, stock: 50, reorderLevel: 5, ...overrides,
  });
}

function addCustomer(overrides = {}) {
  return Customer.create({ name: "Sunita", phone: "9822012345", ...overrides });
}

module.exports = { app, request, resetDb, loginAsOwner, addProduct, addCustomer, sequelize };
