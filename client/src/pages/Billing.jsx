import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { Camera, Search, Trash2 } from "lucide-react";
import api, { errorMessage } from "../lib/api";
import { inr } from "../lib/format";
import PageHeader from "../components/PageHeader";
import BarcodeScanner from "../components/BarcodeScanner";
import QuickAddProduct from "../components/QuickAddProduct";
import { looksLikeBarcode, scanCode } from "../lib/scan";
import { useAuth } from "../context/AuthContext";
import Modal from "../components/Modal";
import CustomerForm from "../components/CustomerForm";

const MODES = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "card", label: "Card" },
  { value: "credit", label: "Udhaar" },
];

export default function Billing() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const canDiscount = can("discount");     // change price / give discount
  const canUdhaar = can("udhaar.give");
  const [newCustomer, setNewCustomer] = useState(false);
  const [params, setParams] = useSearchParams();
  const searchRef = useRef(null);
  const [camera, setCamera] = useState(false);
  const [unknown, setUnknown] = useState(null); // { code, suggestion } for a barcode not in the shop yet

  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [showResults, setShowResults] = useState(false);
  const [selected, setSelected] = useState(0);

  const [cart, setCart] = useState([]); // {id, name, unit, price, gst, stock, qty}
  const [customers, setCustomers] = useState([]);
  const [customerId, setCustomerId] = useState("");
  const [mode, setMode] = useState("cash");
  const [discount, setDiscount] = useState("");
  const [paidNow, setPaidNow] = useState("");
  const [received, setReceived] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get("/customers").then((r) => setCustomers(r.data.customers));
  }, []);

  // came from Quick Scan with "add to bill"
  useEffect(() => {
    const id = params.get("add");
    if (!id) return;
    api.get(`/products/${id}`).then((r) => addToCart(r.data.product)).catch(() => {});
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // search as you type, with a small delay so we don't spam the server
  useEffect(() => {
    const q = query.trim();
    if (!q) { setResults([]); return; }
    const timer = setTimeout(async () => {
      const r = await api.get("/products/search", { params: { q } });
      setResults(r.data);
      setSelected(0);
      setShowResults(true);
    }, 180);
    return () => clearTimeout(timer);
  }, [query]);

  // F2 jumps back to the search box
  useEffect(() => {
    const onKey = (e) => { if (e.key === "F2") { e.preventDefault(); searchRef.current?.focus(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const addToCart = (p) => {
    const stock = Number(p.stock);
    if (stock <= 0) return toast.error(`${p.name} is out of stock`);
    setCart((prev) => {
      const line = prev.find((l) => l.id === p.id);
      if (line) {
        if (line.qty + 1 > stock) { toast.error(`Only ${stock} ${p.unit} in stock`); return prev; }
        return prev.map((l) => (l.id === p.id ? { ...l, qty: l.qty + 1 } : l));
      }
      return [...prev, { id: p.id, name: p.name, unit: p.unit, price: Number(p.sellPrice), gst: Number(p.gstRate), stock, qty: 1 }];
    });
    setQuery("");
    setShowResults(false);
    searchRef.current?.focus();
  };

  // a scanned code: add it if we know it, otherwise offer to create it (details looked up online)
  const handleCode = async (code) => {
    try {
      const res = await scanCode(code);
      if (res.found) {
        addToCart(res.product);
      } else if (!res.canAdd) {
        toast.error(`Barcode ${res.code} isn't in the shop list. Ask the owner to add it.`);
        setQuery("");
      } else {
        setQuery("");
        setShowResults(false);
        setUnknown(res);
      }
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const onSearchKey = async (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setSelected((s) => Math.min(s + 1, results.length - 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setSelected((s) => Math.max(s - 1, 0)); }
    if (e.key === "Escape") setShowResults(false);
    if (e.key === "Enter") {
      e.preventDefault();
      // barcode scanners type fast and hit Enter, so search right away if results aren't in yet
      const q = query.trim();
      if (!q) return;
      // scanner input: go straight to the exact barcode match
      if (looksLikeBarcode(q)) return handleCode(q);
      let list = results;
      if (!showResults || !list.length) list = (await api.get("/products/search", { params: { q } })).data;
      if (list[selected] || list[0]) addToCart(list[selected] || list[0]);
      else toast.error("No product found");
    }
  };

  const updateLine = (id, field, value) => {
    setCart((prev) => prev.flatMap((l) => {
      if (l.id !== id) return [l];
      let v = parseFloat(value);
      if (isNaN(v) || v < 0) v = 0;
      if (field === "qty") {
        if (v > l.stock) { toast.error(`Only ${l.stock} ${l.unit} of ${l.name} in stock`); v = l.stock; }
        if (v === 0) return [];
      }
      return [{ ...l, [field]: v }];
    }));
  };

  const totals = useMemo(() => {
    const subtotal = cart.reduce((s, l) => s + l.price * l.qty, 0);
    const disc = Math.min(parseFloat(discount) || 0, subtotal);
    const total = subtotal - disc;
    const ratio = subtotal ? total / subtotal : 0;
    const tax = cart.reduce((s, l) => s + (l.price * l.qty * l.gst) / (100 + l.gst), 0) * ratio;
    return { subtotal, disc, total, tax };
  }, [cart, discount]);

  const change = (parseFloat(received) || 0) - totals.total;

  const clear = () => {
    if (cart.length && !window.confirm("Clear this bill?")) return;
    setCart([]); setDiscount(""); setReceived(""); setPaidNow("");
  };

  const save = async () => {
    if (!cart.length) return toast.error("Add some items first");
    if (mode === "credit" && !customerId) return toast.error("Choose a customer for an udhaar bill");
    setSaving(true);
    try {
      const { data } = await api.post("/sales", {
        items: cart.map((l) => ({ productId: l.id, qty: l.qty, price: l.price })),
        customerId: customerId || null,
        paymentMode: mode,
        discount: parseFloat(discount) || 0,
        amountPaid: parseFloat(paidNow) || 0,
      });
      toast.success(`Bill ${data.invoiceNo} saved`);
      navigate(`/sales/${data.id}?print=1`);
    } catch (err) {
      toast.error(errorMessage(err));
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader title="New Bill" subtitle="Scan a barcode or type a name and press Enter. F2 jumps back to search." />

      <div className="grid xl:grid-cols-[1fr_360px] gap-5 items-start">
        <div className="space-y-5">
          <div className="card relative">
            <div className="relative">
              <Search size={20} className="absolute left-3.5 top-3.5 text-gray-400" />
              <input ref={searchRef} autoFocus value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onSearchKey}
                onFocus={() => results.length && setShowResults(true)} onBlur={() => setTimeout(() => setShowResults(false), 150)}
                placeholder="Search product or scan barcode..." className="input pl-11 pr-28 py-3 text-base" />
              <button type="button" onClick={() => setCamera(true)} className="btn btn-sm absolute right-2 top-2 py-1.5" title="Scan with camera">
                <Camera size={16} /> Camera
              </button>
            </div>
            {showResults && (
              <div className="absolute left-5 right-5 mt-1 bg-white border rounded-lg shadow-lg z-20 max-h-80 overflow-y-auto">
                {results.length ? results.map((p, i) => (
                  <button key={p.id} type="button" onMouseDown={() => addToCart(p)}
                    className={`w-full flex justify-between gap-3 px-4 py-2.5 text-left text-sm ${i === selected ? "bg-brand-50" : "hover:bg-gray-50"} ${Number(p.stock) <= 0 ? "opacity-50" : ""}`}>
                    <span>{p.name} {p.sku && <span className="text-xs text-gray-400 ml-1">{p.sku}</span>}</span>
                    <span className="whitespace-nowrap">{inr(p.sellPrice)} <span className="text-xs text-gray-400">· {Number(p.stock)} {p.unit}</span></span>
                  </button>
                )) : <div className="px-4 py-3 text-sm text-gray-500">No product found</div>}
              </div>
            )}
          </div>

          <div className="card p-0 overflow-x-auto">
            <table className="table">
              <thead><tr><th>Item</th><th className="num">Price</th><th className="num">Qty</th><th className="num">Amount</th><th></th></tr></thead>
              <tbody>
                {cart.length ? cart.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <div className="font-medium">{l.name}</div>
                      <div className="text-xs text-gray-500">GST {l.gst}% · {l.stock} {l.unit} left</div>
                    </td>
                    <td className="num">{canDiscount
                      ? <input type="number" min="0" step="0.01" className="input w-24 py-1 text-right" value={l.price}
                          onChange={(e) => updateLine(l.id, "price", e.target.value)} />
                      : inr(l.price)}</td>
                    <td className="num"><input type="number" min="0" step="any" className="input w-20 py-1 text-right" value={l.qty}
                      onChange={(e) => updateLine(l.id, "qty", e.target.value)} /></td>
                    <td className="num font-medium">{inr(l.price * l.qty)}</td>
                    <td className="text-right">
                      <button className="btn btn-sm btn-danger" title="Remove" onClick={() => updateLine(l.id, "qty", 0)}><Trash2 size={14} /></button>
                    </td>
                  </tr>
                )) : (
                  <tr><td colSpan={5} className="text-center text-gray-500 py-12">No items yet. Search above to add.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {newCustomer && (
          <Modal title="Add a customer" onClose={() => setNewCustomer(false)}>
            <CustomerForm onSaved={(c) => { setCustomers((list) => [...list, c]); setCustomerId(String(c.id)); setNewCustomer(false); }} />
          </Modal>
        )}
        {camera && <BarcodeScanner keepOpen onDetected={handleCode} onClose={() => setCamera(false)} />}
        {unknown && (
          <QuickAddProduct code={unknown.code} suggestion={unknown.suggestion} onClose={() => setUnknown(null)}
            onSaved={(p) => { setUnknown(null); if (Number(p.stock) > 0) addToCart(p); else toast("Added. Put some stock in to sell it.", { icon: "ℹ️" }); }} />
        )}

        <div className="card space-y-4 xl:sticky xl:top-6">
          <h2 className="card-title mb-0">Payment</h2>
          <div>
            <label className="label">Customer</label>
            <select className="input" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
              <option value="">Walk-in customer</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.phone ? ` (${c.phone})` : ""}</option>)}
            </select>
            {can("customers.add") && (
              <button type="button" onClick={() => setNewCustomer(true)} className="help text-blue-600 hover:underline inline-block">+ New customer</button>
            )}
          </div>

          <div className={`grid ${canUdhaar ? "grid-cols-4" : "grid-cols-3"} gap-1.5`}>
            {MODES.filter((m) => m.value !== "credit" || canUdhaar).map((m) => (
              <button key={m.value} type="button" onClick={() => setMode(m.value)}
                className={`py-2 rounded-lg border text-sm font-medium ${mode === m.value ? "bg-brand-600 border-brand-600 text-white" : "bg-white hover:bg-gray-50"}`}>
                {m.label}
              </button>
            ))}
          </div>

          {canDiscount && (
            <div>
              <label className="label">Discount (₹)</label>
              <input type="number" min="0" className="input" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0" />
            </div>
          )}

          {mode === "credit" && (
            <div>
              <label className="label">Paid now (₹)</label>
              <input type="number" min="0" className="input" value={paidNow} onChange={(e) => setPaidNow(e.target.value)} placeholder="0" />
              <p className="help">The rest goes to the customer's khata</p>
            </div>
          )}

          {mode === "cash" && (
            <div>
              <label className="label">Cash received (₹)</label>
              <input type="number" min="0" className="input" value={received} onChange={(e) => setReceived(e.target.value)} placeholder="optional" />
              {received && (
                <p className={`help ${change < 0 ? "text-red-600" : ""}`}>
                  {change >= 0 ? <>Return <b>{inr(change)}</b> to the customer</> : `Short by ${inr(-change)}`}
                </p>
              )}
            </div>
          )}

          <div className="text-sm space-y-1.5 border-t pt-3">
            <div className="flex justify-between"><span>Items</span><span>{cart.length}</span></div>
            <div className="flex justify-between"><span>Subtotal</span><span>{inr(totals.subtotal)}</span></div>
            {canDiscount && <div className="flex justify-between"><span>Discount</span><span>- {inr(totals.disc)}</span></div>}
            <div className="flex justify-between text-xs text-gray-500"><span>GST included</span><span>{inr(totals.tax)}</span></div>
            <div className="flex justify-between text-2xl font-bold pt-2 border-t"><span>Total</span><span>{inr(totals.total)}</span></div>
          </div>

          <button className="btn btn-primary w-full py-3 text-base" onClick={save} disabled={saving}>
            {saving ? "Saving..." : "Save & Print Bill"}
          </button>
          <button className="btn w-full" onClick={clear}>Clear</button>
        </div>
      </div>
    </>
  );
}
