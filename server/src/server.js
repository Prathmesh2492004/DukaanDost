const env = require("./config/env");
const app = require("./app");
const { sequelize, ensureDatabase } = require("./config/database");
const { addMissingColumns } = require("./config/migrate");
const { startScheduler } = require("./services/scheduler");

async function start() {
  try {
    await ensureDatabase();
    await sequelize.authenticate();
    require("./models");
    await sequelize.sync(); // creates missing tables, never drops data
    await addMissingColumns(sequelize); // new columns added in later versions
    app.listen(env.port, () => {
      console.log(`DukaanDost API running on http://localhost:${env.port}`);
      if (process.env.DISABLE_AUTOMATION !== "1") startScheduler();
    });
  } catch (err) {
    console.error("\nCould not start the server:", err.message);
    if (err.code === "ECONNREFUSED") console.error("-> Is MySQL running? Check DB_HOST / DB_PORT in server/.env");
    if (err.code === "ER_ACCESS_DENIED_ERROR") console.error("-> Wrong MySQL user or password in server/.env");
    process.exit(1);
  }
}

start();
