/*
 * Barcode helpers.
 *  - every product gets a barcode: if it came without one (loose dal, sugar), we make an
 *    internal EAN-13 starting with 200, the range GS1 keeps for in-store use
 *  - unknown barcodes are looked up on Open Food Facts (free, no API key) so the product
 *    name and category fill themselves in
 */
const { Product } = require("../models");

function ean13CheckDigit(first12) {
  const sum = first12.split("").reduce((s, d, i) => s + Number(d) * (i % 2 ? 3 : 1), 0);
  return String((10 - (sum % 10)) % 10);
}

function isValidEan13(code) {
  return /^\d{13}$/.test(code) && ean13CheckDigit(code.slice(0, 12)) === code[12];
}

function internalBarcode(productId) {
  const body = "200" + String(productId).padStart(9, "0");
  return body + ean13CheckDigit(body);
}

// gives a product a barcode if it doesn't have one
async function ensureBarcode(product, transaction) {
  if (product.sku) return product.sku;
  let code = internalBarcode(product.id);
  // extremely unlikely, but never steal another product's code
  if (await Product.findOne({ where: { sku: code }, transaction })) code = `${code}-${Date.now() % 1000}`;
  await product.update({ sku: code }, { transaction });
  return code;
}

// map Open Food Facts categories to the ones a kirana uses
const CATEGORY_HINTS = [
  [/dair|milk|cheese|yogurt|curd|butter|paneer/, "Dairy"],
  [/beverage|drink|tea|coffee|juice|water|soda/, "Beverages"],
  [/snack|chip|biscuit|cookie|namkeen|noodle|chocolate|confection/, "Snacks"],
  [/bread|bakery|cake/, "Bakery"],
  [/hygiene|shampoo|soap|toothpaste|cosmetic|hair|skin/, "Personal Care"],
  [/clean|detergent|household|laundry|dish/, "Household"],
  [/vegetable|fruit/, "Vegetables"],
];

async function lookupBarcode(code, { timeoutMs = 4000 } = {}) {
  if (!/^\d{8,14}$/.test(code) || code.startsWith("200")) return null; // our own codes aren't online
  try {
    const res = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,brands,quantity,categories_tags`,
      { signal: AbortSignal.timeout(timeoutMs), headers: { "User-Agent": "DukaanDost/1.0 (kirana billing app)" } }
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (data.status !== 1 || !data.product?.product_name) return null;
    const p = data.product;
    const brand = (p.brands || "").split(",")[0].trim();
    let name = p.product_name.trim();
    if (brand && !name.toLowerCase().includes(brand.toLowerCase())) name = `${brand} ${name}`;
    if (p.quantity && !name.includes(p.quantity)) name = `${name} ${p.quantity}`;
    const tags = (p.categories_tags || []).join(" ");
    const category = (CATEGORY_HINTS.find(([re]) => re.test(tags)) || [null, "Grocery"])[1];
    return { name: name.slice(0, 150), category, source: "Open Food Facts" };
  } catch {
    return null; // offline or slow - the shopkeeper just types the name
  }
}

module.exports = { ean13CheckDigit, isValidEan13, internalBarcode, ensureBarcode, lookupBarcode };
