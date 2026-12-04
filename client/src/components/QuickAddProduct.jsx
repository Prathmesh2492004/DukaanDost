import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import api, { errorMessage } from "../lib/api";
import Modal from "./Modal";

/**
 * Shown when an unknown barcode is scanned. Details are pre-filled from the
 * online product database when it knows the item, so usually only the price is needed.
 */
export default function QuickAddProduct({ code, suggestion, onSaved, onClose }) {
  const [meta, setMeta] = useState(null);
  const [form, setForm] = useState({
    name: suggestion?.name || "", category: suggestion?.category || "", sku: code || "",
    unit: "pcs", gstRate: 18, costPrice: "", sellPrice: "", stock: "", reorderLevel: 5,
  });
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  useEffect(() => { api.get("/products/meta").then((r) => setMeta(r.data)); }, []);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.post("/products", form);
      toast.success(`${data.name} added`);
      onSaved(data);
    } catch (err) {
      toast.error(errorMessage(err));
      setSaving(false);
    }
  };

  return (
    <Modal title="New product" onClose={onClose}>
      <p className="text-sm text-gray-600 mb-3">
        Barcode <b>{code}</b> isn't in your shop yet.
        {suggestion ? <> Found it on {suggestion.source}, check the details and add a price.</> : " Fill in the details once and it scans from next time."}
      </p>
      <form onSubmit={save} className="space-y-3">
        <div><label className="label">Name *</label><input className="input" required autoFocus value={form.name} onChange={set("name")} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Category</label>
            <input className="input" list="qa-cats" value={form.category} onChange={set("category")} />
            <datalist id="qa-cats">{meta?.categories.map((c) => <option key={c} value={c} />)}</datalist>
          </div>
          <div>
            <label className="label">GST</label>
            <select className="input" value={form.gstRate} onChange={set("gstRate")}>
              {(meta?.gstRates || [0, 5, 12, 18, 28]).map((r) => <option key={r} value={r}>{r}%</option>)}
            </select>
          </div>
          <div><label className="label">Selling price (₹) *</label><input className="input" type="number" step="0.01" min="0" required value={form.sellPrice} onChange={set("sellPrice")} /></div>
          <div><label className="label">Cost price (₹)</label><input className="input" type="number" step="0.01" min="0" value={form.costPrice} onChange={set("costPrice")} /></div>
          <div><label className="label">Stock now</label><input className="input" type="number" step="any" min="0" value={form.stock} onChange={set("stock")} /></div>
          <div>
            <label className="label">Unit</label>
            <select className="input" value={form.unit} onChange={set("unit")}>
              {(meta?.units || ["pcs"]).map((u) => <option key={u}>{u}</option>)}
            </select>
          </div>
        </div>
        <button className="btn btn-primary w-full" disabled={saving}>{saving ? "Saving..." : "Add product"}</button>
      </form>
    </Modal>
  );
}
