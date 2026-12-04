const path = require("path");
const fs = require("fs");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const env = require("./config/env");
const { requireAuth, requireOwner, requirePermission: need } = require("./middleware/auth");
const { notFound, errorHandler } = require("./middleware/errorHandler");

const app = express();

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: env.clientUrl }));
app.use(express.json({ limit: "1mb" }));
if (env.nodeEnv === "development") app.use(morgan("dev"));

app.get("/api/health", (_req, res) => res.json({ ok: true }));

// public
app.use("/api/auth", require("./routes/auth").router);

// everything below needs a logged in user
app.use("/api", requireAuth);
// whole areas locked behind one permission; mixed areas check inside their route files
app.use("/api/dashboard", need("reports"), require("./routes/dashboard"));
app.use("/api/reports", need("reports"), require("./routes/reports").router);
app.use("/api/insights", need("reports"), require("./routes/insights"));
app.use("/api/expenses", need("expenses"), require("./routes/expenses"));
app.use("/api/purchases", need("purchases"), require("./routes/suppliers").purchases);
app.use("/api/orders", need("purchases"), require("./routes/purchaseOrders"));
app.use("/api/suppliers", require("./routes/suppliers").suppliers);
app.use("/api/products", require("./routes/products"));
app.use("/api/sales", require("./routes/sales"));
app.use("/api/customers", require("./routes/customers"));
app.use("/api/notifications", require("./routes/notifications"));
app.use("/api/settings", require("./routes/settings").router); // read: everyone (shop name on bills), write: owner
app.use("/api/users", requireOwner, require("./routes/users"));
app.use("/api/automation", requireOwner, require("./routes/automation"));
app.use("/api", notFound);

// in production the built React app is served from here, so only one server is needed
const clientBuild = path.join(__dirname, "..", "..", "client", "dist");
if (fs.existsSync(clientBuild)) {
  app.use(express.static(clientBuild));
  app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(clientBuild, "index.html")));
}

app.use(notFound);
app.use(errorHandler);

module.exports = app;
