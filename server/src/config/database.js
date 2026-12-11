const { Sequelize } = require("sequelize");
const mysql = require("mysql2/promise");
const env = require("./env");

// Tests run on an in-memory SQLite db so nobody needs MySQL just to run `npm test`.
// TEST_DB=mysql runs the same tests on real MySQL (CI does both), which also exercises row locking.
const isTest = env.nodeEnv === "test" && process.env.TEST_DB !== "mysql";

const sequelize = isTest
  ? new Sequelize({ dialect: "sqlite", storage: ":memory:", logging: false })
  : new Sequelize(env.db.name, env.db.user, env.db.password, {
      host: env.db.host,
      port: env.db.port,
      dialect: "mysql",
      logging: false,
      timezone: "+05:30", // shop runs on IST
      dialectOptions: { decimalNumbers: true }, // DECIMAL comes back as a number, not a string
      pool: { max: 10, min: 0, idle: 10000 },
    });

// Creates the database the first time, so setup is just "fill .env and run"
async function ensureDatabase() {
  if (isTest) return;
  const conn = await mysql.createConnection({
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
  });
  await conn.query(
    `CREATE DATABASE IF NOT EXISTS \`${env.db.name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await conn.end();
}

module.exports = { sequelize, ensureDatabase };
