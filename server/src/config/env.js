require("dotenv").config({ quiet: true });

const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT) || 5000,
  db: {
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT) || 3306,
    name: process.env.DB_NAME || "dukaandost",
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
  },
  jwtSecret: process.env.JWT_SECRET || "dev-only-secret-change-me",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  clientUrl: process.env.CLIENT_URL || "http://localhost:5173",
  leadDays: Number(process.env.SUPPLIER_LEAD_DAYS) || 3,
  coverDays: Number(process.env.STOCK_COVER_DAYS) || 7,
};

if (env.nodeEnv === "production" && env.jwtSecret === "dev-only-secret-change-me") {
  throw new Error("Please set JWT_SECRET in your .env before running in production");
}

module.exports = env;
