import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import toast from "react-hot-toast";
import api, { errorMessage } from "../lib/api";
import useApi from "../lib/useApi";
import { dateTime, qty } from "../lib/format";
import PageHeader from "../components/PageHeader";
import BarcodeScanner from "../components/BarcodeScanner";
import { Camera } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import Spinner from "../components/Spinner";

const EMPTY = { name: "", sku: "", category: "", unit: "pcs", gstRate: 0, costPrice: "", sellPrice: "", stock: "", reorderLevel: 5, supplierId: "" };

export default function ProductForm() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const { data: meta } = useApi("/products/meta");
  const { can } = useAuth();
  const manage = can("products.manage");
  const { data: suppliers } = useApi(can("purchases", "products.manage") ? "/suppliers" : null);
  const [camera, setCamera] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [product, setProduct] = useState(null);
  const [movements, setMovements] = useState([]);
  const [adjust, setAdjust] = useState({ change: "", reason: "" });
  const [saving, setSaving] = useState(false);

  const load = () => api.get(`/products/${id}`).then((r) => {
    const p = r.data.product;
    setProduct(p);
    setMovements(r.data.movements);
    setForm({ ...p, sku: p.sku || "", supplierId: p.supplierId || "", gstRate: Number(p.gstRate), costPrice: Number(p.costPrice),
      sellPrice: Number(p.sellPrice), reorderLevel: Number(p.reorderLevel) });
  }).catch((e) => { toast.error(errorMessage(e)); navigate("/products"); });

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (editing) load(); else setForm(EMPTY); }, [id]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const save = async (e, addAnother = false) => {
    e.preventDefault();
    if (Number(form.costPrice) > Number(form.sellPrice)) {
      toast("Heads up: cost price is higher than selling price.", { icon: "⚠️" });
    }
    setSaving(true);
    try {
      if (editing) {
        await api.put(`/products/${id}`, form);
        toast.success("Product updated");
        navigate("/products");
      } else {
        await api.post("/products", form);
        toast.success(`${form.name} added`);
        if (addAnother) setForm({ ...EMPTY, category: form.category });
        else navigate("/products");
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const doAdjust = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/products/${id}/adjust`, adjust);
      toast.success("Stock updated");
      setAdjust({ change: "", reason: "" });
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const remove = async () => {
    if (!window.confirm(`Remove ${product.name} from your product list?`)) return;
    await api.delete(`/products/${id}`);
    toast.success("Product removed");
    navigate("/products");
  };

  if (editing && !product) return <Spinner />;

  return (
    <>
      <PageHeader title={editing ? `Edit ${product.name}` : "Add a product"}>
        <Link to="/products" className="btn">Back to products</Link>
      </PageHeader>

      <div className={editing ? "grid lg:grid-cols-3 gap-5 items-start" : "max-w-3xl"}>
        <form onSubmit={save} className="card lg:col-span-2 space-y-4">
          {!manage && <div className="bg-gray-50 text-gray-600 text-sm rounded-lg px-3 py-2">View only. Ask the shop owner to change product details.</div>}
          <fieldset disabled={!manage} className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="label">Product name *</label>
              <input className="input" value={form.name} onChange={set("name")} placeholder="e.g. Tata Salt 1kg" required />
            </div>
            <div>
              <label className="label">Barcode</label>
              <div className="flex gap-1.5">
                <input className="input" value={form.sku} onChange={set("sku")} placeholder="scan, or leave empty" />
                <button type="button" className="btn px-2.5" title="Scan with camera" onClick={() => setCamera(true)}><Camera size={16} /></button>
              </div>
              <p className="help">Empty = we create one you can print</p>
            </div>
          </div>
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="label">Category</label>
              <input className="input" list="cats" value={form.category} onChange={set("category")} placeholder="Grocery, Dairy..." />
              <datalist id="cats">{meta?.categories.map((c) => <option key={c} value={c} />)}</datalist>
            </div>
            <div>
              <label className="label">Unit</label>
              <select className="input" value={form.unit} onChange={set("unit")}>
                {(meta?.units || ["pcs"]).map((u) => <option key={u}>{u}</option>)}
              </select>
            </div>
            <div>
              <label className="label">GST</label>
              <select className="input" value={form.gstRate} onChange={set("gstRate")}>
                {(meta?.gstRates || [0]).map((r) => <option key={r} value={r}>{r}%</option>)}
              </select>
            </div>
          </div>
          <div className="grid sm:grid-cols-4 gap-4">
            <div>
              <label className="label">Cost price (₹)</label>
              <input className="input" type="number" step="0.01" min="0" value={form.costPrice} onChange={set("costPrice")} />
              <p className="help">What you pay, incl. GST</p>
            </div>
            <div>
              <label className="label">Selling price (₹) *</label>
              <input className="input" type="number" step="0.01" min="0" value={form.sellPrice} onChange={set("sellPrice")} required />
              <p className="help">Incl. GST, like MRP</p>
            </div>
            {!editing && (
              <div>
                <label className="label">Opening stock</label>
                <input className="input" type="number" step="any" min="0" value={form.stock} onChange={set("stock")} />
              </div>
            )}
            <div>
              <label className="label">Alert me below</label>
              <input className="input" type="number" step="any" min="0" value={form.reorderLevel} onChange={set("reorderLevel")} />
              <p className="help">Low stock warning</p>
            </div>
          </div>
          <div className="sm:w-1/3">
            <label className="label">Usually bought from</label>
            <select className="input" value={form.supplierId} onChange={set("supplierId")}>
              <option value="">-- no fixed supplier --</option>
              {suppliers?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <p className="help">Automatic purchase orders go to this supplier</p>
          </div>
          {manage && (
            <div className="flex gap-2">
              <button className="btn btn-primary" disabled={saving}>Save product</button>
              {!editing && <button type="button" className="btn" disabled={saving} onClick={(e) => save(e, true)}>Save & add another</button>}
            </div>
          )}
          </fieldset>
        </form>

        {editing && (
          <div className="space-y-5">
            {can("stock.adjust") ? (
            <form onSubmit={doAdjust} className="card space-y-3">
              <h2 className="card-title mb-0">Stock: {qty(product.stock)} {product.unit}</h2>
              <div>
                <label className="label">Add or remove</label>
                <input className="input" type="number" step="any" required placeholder="e.g. 10 or -2"
                  value={adjust.change} onChange={(e) => setAdjust({ ...adjust, change: e.target.value })} />
                <p className="help">Use minus for damaged or expired items</p>
              </div>
              <div>
                <label className="label">Reason</label>
                <input className="input" placeholder="Damaged, counted again..." value={adjust.reason}
                  onChange={(e) => setAdjust({ ...adjust, reason: e.target.value })} />
              </div>
              <div className="flex gap-2">
                <button className="btn">Update stock</button>
                {can("purchases") && <Link to={`/purchases/new?productId=${product.id}`} className="btn">Record purchase</Link>}
              </div>
            </form>
            ) : (
              <div className="card"><h2 className="card-title mb-0">Stock: {qty(product.stock)} {product.unit}</h2></div>
            )}

            {can("products.manage", "stock.adjust", "purchases") && (
            <div className="card">
              <h3 className="font-semibold mb-2 text-sm">Recent stock changes</h3>
              <ul className="divide-y text-sm">
                {movements.map((m) => (
                  <li key={m.id} className="flex justify-between py-1.5 gap-2">
                    <span className="text-gray-600">{dateTime(m.createdAt)} · {m.reason}{m.note && <span className="text-gray-400"> ({m.note})</span>}</span>
                    <b className={Number(m.change) > 0 ? "text-brand-600" : "text-red-600"}>{Number(m.change) > 0 ? "+" : ""}{qty(m.change)}</b>
                  </li>
                ))}
                {!movements.length && <li className="text-gray-500 py-2">Nothing yet</li>}
              </ul>
            </div>
            )}

            {manage && <button className="btn btn-danger" onClick={remove}>Remove product</button>}
          </div>
        )}
      </div>
      {camera && manage && <BarcodeScanner onDetected={(code) => setForm((f) => ({ ...f, sku: code }))} onClose={() => setCamera(false)} />}
    </>
  );
}
