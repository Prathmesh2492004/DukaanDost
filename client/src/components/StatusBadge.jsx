import { modeLabel } from "../lib/format";

export function PaymentBadge({ sale }) {
  if (sale.status === "void") return <span className="badge badge-gray">Cancelled</span>;
  const cls = { credit: "badge-orange", upi: "badge-blue" }[sale.paymentMode] || "badge-green";
  return <span className={`badge ${cls}`}>{modeLabel(sale.paymentMode)}</span>;
}

export function StockBadge({ stock, reorderLevel, unit }) {
  const s = Number(stock);
  if (s <= 0) return <span className="badge badge-red">Out</span>;
  if (s <= Number(reorderLevel)) return <span className="badge badge-orange">{s} {unit}</span>;
  return <span>{s} {unit}</span>;
}
