const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database");

const money = (extra = {}) => ({ type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0, ...extra });
const quantity = (extra = {}) => ({ type: DataTypes.DECIMAL(12, 3), allowNull: false, defaultValue: 0, ...extra });

// ---------------------------------------------------------------- users

const User = sequelize.define("User", {
  name: { type: DataTypes.STRING(100), allowNull: false },
  email: { type: DataTypes.STRING(150), allowNull: false, unique: true },
  passwordHash: { type: DataTypes.STRING, allowNull: false },
  role: { type: DataTypes.ENUM("owner", "staff"), allowNull: false, defaultValue: "staff" },
  permissions: { type: DataTypes.TEXT }, // JSON list for staff; empty = the default counter permissions
  isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  lastLoginAt: { type: DataTypes.DATE },
}, {
  tableName: "users",
  defaultScope: { attributes: { exclude: ["passwordHash"] } },
  scopes: { withPassword: { attributes: { include: ["passwordHash"] } } },
});

// shop name, address, GSTIN... as simple key/value rows
const Setting = sequelize.define("Setting", {
  key: { type: DataTypes.STRING(50), primaryKey: true },
  value: { type: DataTypes.TEXT },
}, { tableName: "settings", timestamps: false });

// ---------------------------------------------------------------- stock

const Product = sequelize.define("Product", {
  name: { type: DataTypes.STRING(150), allowNull: false },
  sku: { type: DataTypes.STRING(50), unique: true }, // barcode or short code
  category: { type: DataTypes.STRING(60), allowNull: false, defaultValue: "General" },
  unit: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "pcs" },
  costPrice: money(),     // supplier price incl. GST
  sellPrice: money(),     // MRP / selling price incl. GST
  gstRate: { type: DataTypes.DECIMAL(5, 2), allowNull: false, defaultValue: 0 },
  stock: quantity(),
  reorderLevel: quantity({ defaultValue: 5 }),
  isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
}, { tableName: "products", indexes: [{ fields: ["name"] }, { fields: ["category"] }] });

// every stock change lands here - handy when the count doesn't match the shelf
const StockMovement = sequelize.define("StockMovement", {
  change: quantity(),
  reason: { type: DataTypes.ENUM("opening", "sale", "purchase", "adjustment", "void"), allowNull: false },
  note: { type: DataTypes.STRING(150) },
}, { tableName: "stock_movements", updatedAt: false });

const Supplier = sequelize.define("Supplier", {
  name: { type: DataTypes.STRING(120), allowNull: false },
  phone: { type: DataTypes.STRING(15) },
  address: { type: DataTypes.STRING(255) },
}, { tableName: "suppliers" });

const Purchase = sequelize.define("Purchase", {
  billNo: { type: DataTypes.STRING(50) },
  total: money(),
  purchasedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, { tableName: "purchases" });

const PurchaseItem = sequelize.define("PurchaseItem", {
  qty: quantity(),
  costPrice: money(),
  expiryDate: { type: DataTypes.DATEONLY }, // optional, used for expiry alerts
}, { tableName: "purchase_items", timestamps: false });

// ---------------------------------------------------------------- customers & billing

const Customer = sequelize.define("Customer", {
  name: { type: DataTypes.STRING(120), allowNull: false },
  phone: { type: DataTypes.STRING(15) },
  address: { type: DataTypes.STRING(255) },
}, { tableName: "customers", indexes: [{ fields: ["phone"] }] });

const Sale = sequelize.define("Sale", {
  invoiceNo: { type: DataTypes.STRING(30), allowNull: false, unique: true },
  subtotal: money(),
  discount: money(),
  taxTotal: money(),
  total: money(),
  paymentMode: { type: DataTypes.ENUM("cash", "upi", "card", "credit"), allowNull: false },
  amountPaid: money(),
  status: { type: DataTypes.ENUM("done", "void"), allowNull: false, defaultValue: "done" },
  billedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, { tableName: "sales", indexes: [{ fields: ["billedAt"] }, { fields: ["status"] }] });

const SaleItem = sequelize.define("SaleItem", {
  productName: { type: DataTypes.STRING(150), allowNull: false }, // copied so old bills never change
  qty: quantity(),
  unitPrice: money(),
  costPrice: money(),
  gstRate: { type: DataTypes.DECIMAL(5, 2), allowNull: false, defaultValue: 0 },
  lineTotal: money(),
}, { tableName: "sale_items", timestamps: false });

// udhaar book: credit = customer owes more, payment = customer paid back
const KhataEntry = sequelize.define("KhataEntry", {
  type: { type: DataTypes.ENUM("credit", "payment"), allowNull: false },
  amount: money(),
  note: { type: DataTypes.STRING(150) },
  entryAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, { tableName: "khata_entries" });

// ---------------------------------------------------------------- automation

// Draft orders are created automatically from the forecast, then sent and received
const PurchaseOrder = sequelize.define("PurchaseOrder", {
  status: { type: DataTypes.ENUM("draft", "sent", "received", "cancelled"), allowNull: false, defaultValue: "draft" },
  autoGenerated: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  note: { type: DataTypes.STRING(255) },
  sentAt: { type: DataTypes.DATE },
  receivedAt: { type: DataTypes.DATE },
}, { tableName: "purchase_orders" });

const PurchaseOrderItem = sequelize.define("PurchaseOrderItem", {
  qty: quantity(),
  costPrice: money(),
}, { tableName: "purchase_order_items", timestamps: false });

const Notification = sequelize.define("Notification", {
  type: { type: DataTypes.STRING(30), allowNull: false },     // low_stock, expiry, khata, order, summary...
  severity: { type: DataTypes.ENUM("info", "warning", "danger", "success"), allowNull: false, defaultValue: "info" },
  title: { type: DataTypes.STRING(150), allowNull: false },
  message: { type: DataTypes.TEXT },
  link: { type: DataTypes.STRING(255) },
  dedupeKey: { type: DataTypes.STRING(120), unique: true },   // stops the same alert being raised twice
  isRead: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
}, { tableName: "notifications", updatedAt: false, indexes: [{ fields: ["isRead"] }] });

// rent, salary etc. that get posted on their own every month
const RecurringExpense = sequelize.define("RecurringExpense", {
  category: { type: DataTypes.STRING(40), allowNull: false },
  amount: money(),
  note: { type: DataTypes.STRING(150) },
  dayOfMonth: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
  isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  lastPostedMonth: { type: DataTypes.STRING(7) }, // "2026-11"
}, { tableName: "recurring_expenses" });

// history of every automatic job run, shown on the Automation page
const JobRun = sequelize.define("JobRun", {
  job: { type: DataTypes.STRING(40), allowNull: false },
  status: { type: DataTypes.ENUM("ok", "failed"), allowNull: false },
  message: { type: DataTypes.STRING(255) },
  runDate: { type: DataTypes.DATEONLY, allowNull: false },
  trigger: { type: DataTypes.ENUM("schedule", "manual", "startup"), allowNull: false, defaultValue: "schedule" },
}, { tableName: "job_runs", updatedAt: false, indexes: [{ fields: ["job", "runDate"] }] });

const Expense = sequelize.define("Expense", {
  category: { type: DataTypes.STRING(40), allowNull: false },
  amount: money(),
  note: { type: DataTypes.STRING(150) },
  spentOn: { type: DataTypes.DATEONLY, allowNull: false },
}, { tableName: "expenses" });

// ---------------------------------------------------------------- relations

Supplier.hasMany(Product, { foreignKey: "supplierId" });
Product.belongsTo(Supplier, { as: "supplier", foreignKey: "supplierId" }); // preferred supplier for reorders

Supplier.hasMany(PurchaseOrder, { foreignKey: "supplierId" });
PurchaseOrder.belongsTo(Supplier, { foreignKey: "supplierId" });
PurchaseOrder.belongsTo(Purchase, { foreignKey: "purchaseId" });
PurchaseOrder.hasMany(PurchaseOrderItem, { as: "items", foreignKey: { name: "purchaseOrderId", allowNull: false }, onDelete: "CASCADE" });
PurchaseOrderItem.belongsTo(PurchaseOrder, { foreignKey: "purchaseOrderId" });
PurchaseOrderItem.belongsTo(Product, { foreignKey: { name: "productId", allowNull: false } });

Product.hasMany(StockMovement, { foreignKey: { name: "productId", allowNull: false } });
StockMovement.belongsTo(Product, { foreignKey: "productId" });

Supplier.hasMany(Purchase, { foreignKey: "supplierId" });
Purchase.belongsTo(Supplier, { foreignKey: "supplierId" });
Purchase.hasMany(PurchaseItem, { as: "items", foreignKey: { name: "purchaseId", allowNull: false }, onDelete: "CASCADE" });
PurchaseItem.belongsTo(Purchase, { foreignKey: "purchaseId" });
PurchaseItem.belongsTo(Product, { foreignKey: { name: "productId", allowNull: false } });

Customer.hasMany(Sale, { foreignKey: "customerId" });
Sale.belongsTo(Customer, { foreignKey: "customerId" });
Sale.belongsTo(User, { as: "cashier", foreignKey: "userId" });
Sale.hasMany(SaleItem, { as: "items", foreignKey: { name: "saleId", allowNull: false }, onDelete: "CASCADE" });
SaleItem.belongsTo(Sale, { foreignKey: "saleId" });
SaleItem.belongsTo(Product, { foreignKey: { name: "productId", allowNull: false } });

Customer.hasMany(KhataEntry, { foreignKey: { name: "customerId", allowNull: false } });
KhataEntry.belongsTo(Customer, { foreignKey: "customerId" });
KhataEntry.belongsTo(Sale, { foreignKey: "saleId" });

module.exports = {
  sequelize, User, Setting, Product, StockMovement, Supplier, Purchase, PurchaseItem,
  Customer, Sale, SaleItem, KhataEntry, Expense,
  PurchaseOrder, PurchaseOrderItem, Notification, RecurringExpense, JobRun,
};
