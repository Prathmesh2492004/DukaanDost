import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { Camera, ScanLine } from "lucide-react";
import api, { errorMessage } from "../lib/api";
import { scanCode } from "../lib/scan";
import { inr, qty, dateTime } from "../lib/format";
import PageHeader from "../components/PageHeader";
import BarcodeScanner from "../components/BarcodeScanner";
import QuickAddProduct from "../components/QuickAddProduct";
import { useAuth } from "../context/AuthContext";

const STATUS = { ok: ["badge-green", "In stock"], low: ["badge-orange", "Running low"], out: ["badge-red", "Out of stock"] };

// Price check / stock check: scan anything on the shelf and see everything about it
export default function Scan() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const inputRef = useRef(null);
  const [code, setCode] = useState("");
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [camera, setCamera] = useState(false);
  const [adding, setAdding] = useState(false);
  const [adjust, setAdjust] = useState("");

  const check = async (raw) => {
    const c = String(raw || "").trim();
    if (!c) return;
    setCode("");
    try {
      const res = await scanCode(c);
      setResult(res);
      setHistory((h) => [{ code: c, name: res.found ? res.product.name : "Not in shop", at: new Date() }, ...h].slice(0, 8));
    } catch (err) {
      toast.error(errorMessage(err));
    }
    inputRef.current?.focus();
  };

  const doAdjust = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/products/${result.product.id}/adjust`, { change: adjust, reason: "Shelf count (Quick Scan)" });
      toast.success("Stock updated");
      setAdjust("");
      check(result.product.sku);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const p = result?.found ? result.product : null;

  return (
    <>
      <PageHeader title="Quick Scan" subtitle="Scan any product to check its price and stock" />

      <div className="grid lg:grid-cols-3 gap-5 items-start">
        <div className="lg:col-span-2 space-y-5">
          <form className="card flex gap-2" onSubmit={(e) => { e.preventDefault(); check(code); }}>
            <div className="relative flex-1">
              <ScanLine size={20} className="absolute left-3.5 top-3.5 text-gray-400" />
              <input ref={inputRef} autoFocus className="input pl-11 py-3 text-base" placeholder="Scan with the barcode gun or type a barcode"
                value={code} onChange={(e) => setCode(e.target.value)} />
            </div>
            <button type="button" className="btn" onClick={() => setCamera(true)}><Camera size={16} /> Camera</button>
          </form>

          {p && (
            <div className="card">
              <div className="flex flex-wrap justify-between gap-3">
                <div>
                  <div className="text-xs text-gray-400">{p.sku}</div>
                  <h2 className="text-2xl font-bold">{p.name}</h2>
                  <div className="text-sm text-gray-500">{p.category}{p.supplier && ` · from ${p.supplier.name}`}</div>
                </div>
                <div className="text-right">
                  <div className="text-3xl font-bold text-brand-600">{inr(p.sellPrice)}</div>
                  <div className="text-xs text-gray-500">GST {Number(p.gstRate)}% included</div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-5 text-sm">
                <div className="bg-gray-50 rounded-lg p-3"><div className="text-gray-500">In stock</div><div className="text-lg font-semibold">{qty(p.stock)} {p.unit}</div></div>
                <div className="bg-gray-50 rounded-lg p-3"><div className="text-gray-500">Status</div><span className={`badge ${STATUS[result.status][0]} mt-1`}>{STATUS[result.status][1]}</span></div>
                {p.costPrice !== undefined && (
                  <div className="bg-gray-50 rounded-lg p-3"><div className="text-gray-500">Margin</div>
                    <div className="text-lg font-semibold">{Number(p.sellPrice) ? Math.round(((p.sellPrice - p.costPrice) / p.sellPrice) * 100) : 0}%</div></div>
                )}
                <div className="bg-gray-50 rounded-lg p-3"><div className="text-gray-500">Last sold</div><div className="font-semibold">{dateTime(result.lastSoldAt)}</div></div>
              </div>

              <div className="flex flex-wrap gap-2">
                {can("billing") && <button className="btn btn-primary" disabled={Number(p.stock) <= 0} onClick={() => navigate(`/billing?add=${p.id}`)}>Add to a bill</button>}
                {can("purchases") && <Link to={`/purchases/new?productId=${p.id}`} className="btn">Stock in</Link>}
                {can("products.manage") && <Link to={`/products/${p.id}`} className="btn">Edit product</Link>}
              </div>

              {can("stock.adjust") && <form onSubmit={doAdjust} className="flex flex-wrap items-end gap-2 mt-5 pt-4 border-t">
                <div>
                  <label className="label">Shelf count doesn't match?</label>
                  <input className="input w-40" type="number" step="any" placeholder="e.g. -2 or 5" required value={adjust} onChange={(e) => setAdjust(e.target.value)} />
                </div>
                <button className="btn">Correct stock</button>
              </form>}
            </div>
          )}

          {result && !result.found && (
            <div className="card">
              <h2 className="text-lg font-semibold">{result.code} isn't in your shop yet</h2>
              {!result.canAdd ? null : result.suggestion
                ? <p className="text-sm text-gray-600 mt-1">Found online: <b>{result.suggestion.name}</b> ({result.suggestion.category})</p>
                : <p className="text-sm text-gray-600 mt-1">Couldn't find it online either, you'll need to type the name once.</p>}
              {result.canAdd
                ? <button className="btn btn-primary mt-3" onClick={() => setAdding(true)}>Add this product</button>
                : <p className="text-sm text-gray-500 mt-2">Ask the shop owner to add it.</p>}
            </div>
          )}

          {!result && (
            <div className="card text-center text-gray-500 py-14">
              <ScanLine size={40} className="mx-auto mb-3 text-gray-300" />
              Scan a product to see its price, stock and status.
            </div>
          )}
        </div>

        <div className="card">
          <h3 className="font-semibold text-sm mb-2">Recent scans</h3>
          <ul className="divide-y text-sm">
            {history.map((h, i) => (
              <li key={i} className="py-2 flex justify-between gap-2">
                <button className="text-left text-blue-600 hover:underline" onClick={() => check(h.code)}>{h.name}</button>
                <span className="text-xs text-gray-400">{h.at.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>
              </li>
            ))}
            {!history.length && <li className="text-gray-500 py-2">Nothing scanned yet</li>}
          </ul>
        </div>
      </div>

      {camera && <BarcodeScanner onDetected={check} onClose={() => setCamera(false)} />}
      {adding && (
        <QuickAddProduct code={result.code} suggestion={result.suggestion} onClose={() => setAdding(false)}
          onSaved={(prod) => { setAdding(false); check(prod.sku); }} />
      )}
    </>
  );
}
