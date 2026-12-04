import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { Plus, Trash2 } from "lucide-react";
import api, { errorMessage } from "../lib/api";
import useApi from "../lib/useApi";
import { inr, qty, dateTime } from "../lib/format";
import PageHeader from "../components/PageHeader";
import Spinner from "../components/Spinner";

const blankRow = () => ({ key: Math.random(), productId: "", qty: "", costPrice: "", expiryDate: "" });

// /purchases/new -> form, /purchases/:id -> read-only view of a saved purchase
export default function PurchaseForm() {
  const { id } = useParams();
  return id ? <PurchaseView id={id} /> : <NewPurchase />;
}

function NewPurchase() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { data: suppliers } = useApi("/suppliers");
  const { data: products } = useApi("/products");
  const [supplierId, setSupplierId] = useState("");
  const [billNo, setBillNo] = useState("");
  const [rows, setRows] = useState([blankRow(), blankRow(), blankRow()]);
  const [saving, setSaving] = useState(false);

  // opened from a product page or the insights page -> pre-fill that product
  useEffect(() => {
    const pid = params.get("productId");
    if (pid && products) {
      const p = products.find((x) => String(x.id) === pid);
      if (p) setRows((r) => [{ ...r[0], productId: pid, costPrice: Number(p.costPrice), qty: params.get("qty") || "" }, ...r.slice(1)]);
    }
  }, [products, params]);

  const update = (key, field, value) => setRows((prev) => prev.map((r) => {
    if (r.key !== key) return r;
    const next = { ...r, [field]: value };
    if (field === "productId") {
      const p = products.find((x) => String(x.id) === value);
      if (p) next.costPrice = Number(p.costPrice);
    }
    return next;
  }));

  const total = rows.reduce((s, r) => s + (parseFloat(r.qty) || 0) * (parseFloat(r.costPrice) || 0), 0);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.post("/purchases", {
        supplierId: supplierId || null, billNo,
        items: rows.filter((r) => r.productId).map(({ productId, qty, costPrice, expiryDate }) => ({ productId, qty, costPrice, expiryDate })),
      });
      toast.success("Purchase saved, stock updated");
      navigate(`/purchases/${data.id}`);
    } catch (err) {
      toast.error(errorMessage(err));
      setSaving(false);
    }
  };

  if (!products || !suppliers) return <Spinner />;

  return (
    <>
      <PageHeader title="Record a purchase" subtitle="Stock goes up as soon as you save, and each product's cost price updates to what you paid.">
        <Link to="/purchases" className="btn">Back</Link>
      </PageHeader>
      <form onSubmit={save} className="card space-y-4">
        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <label className="label">Supplier</label>
            <select className="input" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">-- none --</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <Link to="/suppliers" className="help text-blue-600 hover:underline inline-block">Add a supplier</Link>
          </div>
          <div><label className="label">Supplier bill no.</label><input className="input" value={billNo} onChange={(e) => setBillNo(e.target.value)} placeholder="optional" /></div>
        </div>

        <div className="overflow-x-auto">
          <table className="table">
            <thead><tr><th className="w-1/2">Product</th><th>Qty</th><th>Cost per unit (₹)</th><th>Expiry (optional)</th><th className="num">Amount</th><th></th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td>
                    <select className="input" value={r.productId} onChange={(e) => update(r.key, "productId", e.target.value)}>
                      <option value="">-- pick product --</option>
                      {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({qty(p.stock)} {p.unit} now)</option>)}
                    </select>
                  </td>
                  <td><input className="input w-24" type="number" step="any" min="0" value={r.qty} onChange={(e) => update(r.key, "qty", e.target.value)} /></td>
                  <td><input className="input w-28" type="number" step="0.01" min="0" value={r.costPrice} onChange={(e) => update(r.key, "costPrice", e.target.value)} /></td>
                  <td><input className="input w-36" type="date" value={r.expiryDate} onChange={(e) => update(r.key, "expiryDate", e.target.value)} /></td>
                  <td className="num">{inr((parseFloat(r.qty) || 0) * (parseFloat(r.costPrice) || 0))}</td>
                  <td><button type="button" className="btn btn-sm btn-danger" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}><Trash2 size={14} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap justify-between items-center gap-3">
          <button type="button" className="btn" onClick={() => setRows([...rows, blankRow()])}><Plus size={16} /> Add row</button>
          <div className="text-xl">Total: <b>{inr(total)}</b></div>
        </div>
        <button className="btn btn-primary" disabled={saving}>Save purchase</button>
      </form>
    </>
  );
}

function PurchaseView({ id }) {
  const { data: p, loading } = useApi(`/purchases/${id}`);
  if (loading || !p) return <Spinner />;
  return (
    <>
      <PageHeader title={`Purchase #${p.id}`}><Link to="/purchases" className="btn">All purchases</Link></PageHeader>
      <div className="card max-w-3xl">
        <p className="text-sm mb-4">
          Supplier: <b>{p.Supplier?.name || "-"}</b>{p.Supplier?.phone && ` · ${p.Supplier.phone}`}<br />
          Bill no.: {p.billNo || "-"} · Date: {dateTime(p.purchasedAt)}
        </p>
        <table className="table">
          <thead><tr><th>Product</th><th className="num">Qty</th><th className="num">Cost</th><th>Expiry</th><th className="num">Amount</th></tr></thead>
          <tbody>
            {p.items.map((it) => (
              <tr key={it.id}><td>{it.Product?.name}</td><td className="num">{qty(it.qty)} {it.Product?.unit}</td>
                <td className="num">{inr(it.costPrice)}</td><td>{it.expiryDate || "-"}</td><td className="num">{inr(it.qty * it.costPrice)}</td></tr>
            ))}
            <tr><td colSpan={4} className="text-right font-semibold">Total</td><td className="num font-bold">{inr(p.total)}</td></tr>
          </tbody>
        </table>
      </div>
    </>
  );
}
