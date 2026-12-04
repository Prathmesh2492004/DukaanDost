import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import toast from "react-hot-toast";
import { MessageCircle, PackageCheck, Trash2 } from "lucide-react";
import api, { errorMessage } from "../lib/api";
import useApi from "../lib/useApi";
import { inr, qty, dateTime } from "../lib/format";
import PageHeader from "../components/PageHeader";
import Spinner from "../components/Spinner";
import { PO_STATUS } from "./Orders";

export default function OrderDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: po, loading, reload } = useApi(`/orders/${id}`);
  const { data: suppliers } = useApi("/suppliers");
  const [items, setItems] = useState([]);
  const [supplierId, setSupplierId] = useState("");
  const [receiving, setReceiving] = useState(false);
  const [billNo, setBillNo] = useState("");

  useEffect(() => {
    if (!po) return;
    setSupplierId(po.supplierId || "");
    setItems(po.items.map((i) => ({ productId: i.productId, name: i.Product.name, unit: i.Product.unit, stock: Number(i.Product.stock),
      qty: Number(i.qty), costPrice: Number(i.costPrice), expiryDate: "" })));
  }, [po]);

  if (loading || !po) return <Spinner />;
  const open = ["draft", "sent"].includes(po.status);
  const total = items.reduce((s, i) => s + (Number(i.qty) || 0) * (Number(i.costPrice) || 0), 0);
  const setItem = (idx, field, value) => setItems(items.map((it, i) => (i === idx ? { ...it, [field]: value } : it)));

  const save = async () => {
    await api.put(`/orders/${id}`, { supplierId: supplierId || null, items });
  };

  const run = async (fn, okMsg) => {
    try {
      await fn();
      if (okMsg) toast.success(okMsg);
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const send = () => run(async () => {
    await save();
    const { data } = await api.post(`/orders/${id}/send`);
    if (data.whatsapp) window.open(data.whatsapp, "_blank");
    else {
      await navigator.clipboard?.writeText(data.text).catch(() => {});
      toast("Supplier has no phone number. Order text copied, paste it anywhere.", { icon: "📋" });
    }
  }, "Order marked as sent");

  const receive = () => run(async () => {
    const { data } = await api.post(`/orders/${id}/receive`, { billNo, items });
    navigate(`/purchases/${data.purchaseId}`);
  }, "Stock updated");

  return (
    <>
      <PageHeader title={`Purchase Order PO-${po.id}`} subtitle={po.note || ""}>
        <span className={`badge ${PO_STATUS[po.status][0]}`}>{PO_STATUS[po.status][1]}</span>
        <Link to="/orders" className="btn">All orders</Link>
      </PageHeader>

      <div className="grid lg:grid-cols-3 gap-5 items-start">
        <div className="card lg:col-span-2 overflow-x-auto">
          <table className="table">
            <thead>
              <tr><th>Product</th><th className="num">In stock</th><th>Qty</th><th>Cost (₹)</th>
                {receiving && <th>Expiry</th>}<th className="num">Amount</th>{open && <th></th>}</tr>
            </thead>
            <tbody>
              {items.map((it, i) => (
                <tr key={it.productId}>
                  <td>{it.name}</td>
                  <td className="num">{qty(it.stock)} {it.unit}</td>
                  <td>{open ? <input className="input w-20 py-1" type="number" min="0" step="any" value={it.qty} onChange={(e) => setItem(i, "qty", e.target.value)} /> : qty(it.qty)}</td>
                  <td>{open ? <input className="input w-24 py-1" type="number" min="0" step="0.01" value={it.costPrice} onChange={(e) => setItem(i, "costPrice", e.target.value)} /> : inr(it.costPrice)}</td>
                  {receiving && <td><input className="input w-36 py-1" type="date" value={it.expiryDate} onChange={(e) => setItem(i, "expiryDate", e.target.value)} /></td>}
                  <td className="num">{inr((Number(it.qty) || 0) * (Number(it.costPrice) || 0))}</td>
                  {open && <td><button className="btn btn-sm btn-danger" onClick={() => setItems(items.filter((_, j) => j !== i))}><Trash2 size={14} /></button></td>}
                </tr>
              ))}
              <tr><td colSpan={receiving ? 5 : 4} className="text-right font-semibold">Total</td><td className="num font-bold">{inr(total)}</td>{open && <td />}</tr>
            </tbody>
          </table>
          {open && <p className="help mt-2">Quantities are the app's suggestion. Change anything before sending or receiving.</p>}
        </div>

        <div className="card space-y-3">
          <div>
            <label className="label">Supplier</label>
            <select className="input" value={supplierId} disabled={!open} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">-- choose --</option>
              {suppliers?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="text-sm text-gray-500 space-y-0.5">
            <div>Created: {dateTime(po.createdAt)}</div>
            {po.sentAt && <div>Sent: {dateTime(po.sentAt)}</div>}
            {po.receivedAt && <div>Received: {dateTime(po.receivedAt)} · <Link className="text-blue-600" to={`/purchases/${po.purchaseId}`}>see purchase</Link></div>}
          </div>

          {open && !receiving && (
            <>
              <button className="btn btn-primary w-full" onClick={send}><MessageCircle size={16} /> {po.status === "sent" ? "Send again on WhatsApp" : "Send on WhatsApp"}</button>
              <button className="btn w-full" onClick={() => run(save, "Order saved")}>Save changes</button>
              <button className="btn w-full" onClick={() => setReceiving(true)}><PackageCheck size={16} /> Goods arrived</button>
              <button className="btn btn-danger w-full" onClick={() => window.confirm("Cancel this order?") && run(() => api.post(`/orders/${id}/cancel`), "Order cancelled")}>Cancel order</button>
            </>
          )}
          {receiving && (
            <>
              <div className="bg-blue-50 text-blue-900 text-sm rounded-lg p-3">Check what actually came, fix quantities and prices if needed, and add expiry dates for food items.</div>
              <div><label className="label">Supplier bill no.</label><input className="input" value={billNo} onChange={(e) => setBillNo(e.target.value)} placeholder="optional" /></div>
              <button className="btn btn-primary w-full" onClick={receive}>Add to stock</button>
              <button className="btn w-full" onClick={() => setReceiving(false)}>Back</button>
            </>
          )}
        </div>
      </div>
    </>
  );
}
