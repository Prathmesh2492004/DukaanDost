import { useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { Plus } from "lucide-react";
import api, { errorMessage } from "../lib/api";
import useApi from "../lib/useApi";
import { inr, dateOnly } from "../lib/format";
import PageHeader from "../components/PageHeader";
import Spinner from "../components/Spinner";
import Empty from "../components/Empty";

export default function Suppliers() {
  const { data, loading, reload } = useApi("/suppliers");
  const [form, setForm] = useState({ name: "", phone: "", address: "" });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const add = async (e) => {
    e.preventDefault();
    try {
      await api.post("/suppliers", form);
      toast.success(`${form.name} added`);
      setForm({ name: "", phone: "", address: "" });
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <>
      <PageHeader title="Suppliers">
        <Link to="/purchases/new" className="btn btn-primary"><Plus size={16} /> Record Purchase</Link>
      </PageHeader>
      <div className="grid lg:grid-cols-3 gap-5 items-start">
        <div className="card lg:col-span-2 overflow-x-auto">
          {loading || !data ? <Spinner /> : (
            <table className="table">
              <thead><tr><th>Name</th><th>Phone</th><th className="num">Bills</th><th className="num">Total bought</th><th>Last purchase</th></tr></thead>
              <tbody>
                {data.length ? data.map((s) => (
                  <tr key={s.id}>
                    <td><div className="font-medium">{s.name}</div>{s.address && <div className="text-xs text-gray-500">{s.address}</div>}</td>
                    <td>{s.phone || "-"}</td><td className="num">{s.bills}</td>
                    <td className="num">{inr(s.purchased)}</td><td>{dateOnly(s.lastPurchase)}</td>
                  </tr>
                )) : <Empty cols={5}>No suppliers yet.</Empty>}
              </tbody>
            </table>
          )}
        </div>
        <form onSubmit={add} className="card space-y-3">
          <h2 className="card-title mb-0">Add supplier</h2>
          <div><label className="label">Name *</label><input className="input" required value={form.name} onChange={set("name")} /></div>
          <div><label className="label">Phone</label><input className="input" value={form.phone} onChange={set("phone")} /></div>
          <div><label className="label">Address</label><input className="input" value={form.address} onChange={set("address")} /></div>
          <button className="btn btn-primary w-full">Add</button>
        </form>
      </div>
    </>
  );
}
