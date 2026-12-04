const { app, request, resetDb, loginAsOwner, sequelize } = require("./helpers");

beforeEach(resetDb);
afterAll(() => sequelize.close());

test("protected routes need a token", async () => {
  for (const url of ["/api/dashboard", "/api/products", "/api/customers", "/api/insights"]) {
    const res = await request(app).get(url);
    expect(res.status).toBe(401);
  }
});

test("first account becomes the owner and can log in", async () => {
  expect((await request(app).get("/api/auth/setup-status")).body.needsSetup).toBe(true);
  const setup = await request(app).post("/api/auth/setup").send({ name: "Ramesh", email: "R@Shop.in", password: "secret123" });
  expect(setup.status).toBe(201);
  expect(setup.body.user.role).toBe("owner");

  const login = await request(app).post("/api/auth/login").send({ email: "r@shop.in", password: "secret123" });
  expect(login.status).toBe(200);
  expect(login.body.token).toBeTruthy();
  expect(login.body.user.passwordHash).toBeUndefined();
});

test("password is stored hashed in the database", async () => {
  await request(app).post("/api/auth/setup").send({ name: "Ramesh", email: "r@shop.in", password: "secret123" });
  const [rows] = await sequelize.query("SELECT passwordHash FROM users");
  expect(rows[0].passwordHash).not.toBe("secret123");
  expect(rows[0].passwordHash.startsWith("$2")).toBe(true);
});

test("wrong password is rejected", async () => {
  await loginAsOwner();
  const res = await request(app).post("/api/auth/login").send({ email: "owner@test.in", password: "nope" });
  expect(res.status).toBe(401);
});

test("setup can't be used again once the owner exists", async () => {
  await loginAsOwner();
  const res = await request(app).post("/api/auth/setup").send({ name: "X", email: "x@x.in", password: "secret123" });
  expect(res.status).toBe(403);
});

test("owner can add staff, staff can't manage users, disabled staff are locked out", async () => {
  const owner = await loginAsOwner();
  const created = await owner.post("/api/users").send({ name: "Raju", email: "raju@shop.in", password: "secret123" });
  expect(created.status).toBe(201);
  expect(created.body.role).toBe("staff");

  const login = await request(app).post("/api/auth/login").send({ email: "raju@shop.in", password: "secret123" });
  const staffToken = login.body.token;
  const forbidden = await request(app).get("/api/users").set("Authorization", `Bearer ${staffToken}`);
  expect(forbidden.status).toBe(403);

  await owner.patch(`/api/users/${created.body.id}`).send({ isActive: false });
  const locked = await request(app).get("/api/dashboard").set("Authorization", `Bearer ${staffToken}`);
  expect(locked.status).toBe(401);
});

test("bad token is rejected", async () => {
  const res = await request(app).get("/api/dashboard").set("Authorization", "Bearer not-a-real-token");
  expect(res.status).toBe(401);
});
