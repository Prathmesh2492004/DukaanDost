import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import toast from "react-hot-toast";
import { MessageCircle } from "lucide-react";
import api, { errorMessage } from "../lib/api";
import useApi from "../lib/useApi";
import { inr, dateOnly } from "../lib/format";
import PageHeader from "../components/PageHeader";
import StatCard from "../components/StatCard";
import Spinner from "../components/Spinner";
import Empty from "../components/Empty";
import Modal from "../components/Modal";
import CustomerForm from "../components/CustomerForm";

export default function CustomerDetail() {
  const { id } = useParams();
  const { data, loading, reload } = useApi(`/customers/${id}`);
  const [entry, setEntry] = useState({ type: "payment", amount: "", note: "" });
  const [editing, setEditing] = useState(false);
  const [showAll, setShowAll] = useState(false);

  if (loading && !data) return <Spinner />;
  if (!data) return null;
  const { customer, balance, ledger, sales, lifetime, whatsapp } = data;

  const addEntry = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post(`/customers/${id}/khata`, entry);
      if (res.data.warning) toast(res.data.warning, { icon: "ℹ️" });
      else toast.success("Khata updated");
      setEntry({ ...entry, amount: "", note: "" });
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <>
      <PageHeader title={customer.name} subtitle={[customer.phone || "No phone", customer.address].filter(Boolean).join(" · ")}>
        {whatsapp && (
          <a href={whatsapp} target="_blank" rel="noreferrer" className="btn btn-primary"><MessageCircle size={16} /> Send WhatsApp reminder</a>
        )}
        <button className="btn" onClick={() => setEditing(true)}>Edit</button>
      </PageHeader>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <StatCard label={balance >= 0 ? "Owes you" : "Advance with you"} value={inr(Math.abs(balance))} tone={balance > 0 ? "bad" : "good"} />
        <StatCard label="Total shopping" value={inr(lifetime)} />
        <StatCard label="Customer since" value={dateOnly(customer.createdAt)} />
      </div>

      <div className="grid lg:grid-cols-3 gap-5 items-start">
        <div className="card lg:col-span-2 overflow-x-auto">
          <h2 className="card-title">Khata (ledger)</h2>
          <table className="table">
            <thead><tr><th>Date</th><th>Details</th><th className="num">Udhaar</th><th className="num">Paid</th><th className="num">Balance</th></tr></thead>
            <tbody>
              {ledger.length ? (showAll ? ledger : ledger.slice(0, 25)).map((e) => (
                <tr key={e.id}>
                  <td>{dateOnly(e.entryAt)}</td>
                  <td>{e.saleId ? <Link className="text-blue-600 hover:underline" to={`/sales/${e.saleId}`}>{e.note}</Link> : e.note}</td>
                  <td className="num text-red-600">{e.type === "credit" ? inr(e.amount) : ""}</td>
                  <td className="num text-brand-600">{e.type === "payment" ? inr(e.amount) : ""}</td>
                  <td className="num font-semibold">{inr(e.running)}</td>
                </tr>
              )) : <Empty cols={5}>No entries yet. Udhaar bills show up here automatically.</Empty>}
            </tbody>
          </table>
          {ledger.length > 25 && !showAll && (
            <button className="btn btn-sm mt-3" onClick={() => setShowAll(true)}>Show all {ledger.length} entries</button>
          )}
        </div>

        <div className="space-y-5">
          <form onSubmit={addEntry} className="card space-y-3">
            <h2 className="card-title mb-0">Add entry</h2>
            <div className="grid grid-cols-2 gap-1.5">
              {[["payment", "Got payment"], ["credit", "Gave udhaar"]].map(([v, l]) => (
                <button type="button" key={v} onClick={() => setEntry({ ...entry, type: v })}
                  className={`py-2 rounded-lg border text-sm font-medium ${entry.type === v ? "bg-brand-600 border-brand-600 text-white" : "hover:bg-gray-50"}`}>{l}</button>
              ))}
            </div>
            <div><label className="label">Amount (₹)</label>
              <input className="input" type="number" min="0.01" step="0.01" required value={entry.amount} onChange={(e) => setEntry({ ...entry, amount: e.target.value })} /></div>
            <div><label className="label">Note</label>
              <input className="input" placeholder="optional" value={entry.note} onChange={(e) => setEntry({ ...entry, note: e.target.value })} /></div>
            <button className="btn btn-primary w-full">Save entry</button>
          </form>

          <div className="card">
            <h3 className="font-semibold text-sm mb-2">Recent bills</h3>
            <ul className="divide-y text-sm">
              {sales.map((s) => (
                <li key={s.id} className="flex justify-between py-1.5">
                  <Link to={`/sales/${s.id}`} className="text-blue-600 hover:underline">{s.invoiceNo}</Link>
                  <span className={s.status === "void" ? "line-through text-gray-400" : ""}>{inr(s.total)}</span>
                </li>
              ))}
              {!sales.length && <li className="text-gray-500 py-1.5">No bills yet</li>}
            </ul>
          </div>
        </div>
      </div>

      {editing && (
        <Modal title="Edit customer" onClose={() => setEditing(false)}>
          <CustomerForm customer={customer} onSaved={() => { setEditing(false); reload(); }} />
        </Modal>
      )}
    </>
  );
}
