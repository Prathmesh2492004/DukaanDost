import { useState } from "react";
import toast from "react-hot-toast";
import { Trash2 } from "lucide-react";
import api, { errorMessage } from "../lib/api";
import useApi from "../lib/useApi";
import { inr, isoDate, dateOnly } from "../lib/format";
import PageHeader from "../components/PageHeader";
import Spinner from "../components/Spinner";
import Empty from "../components/Empty";

export default function Expenses() {
  const [month, setMonth] = useState(isoDate().slice(0, 7));
  const { data, loading, reload } = useApi("/expenses", { month });
  const [form, setForm] = useState({ category: "Rent", amount: "", spentOn: isoDate(), note: "" });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const add = async (e) => {
    e.preventDefault();
    try {
      await api.post("/expenses", form);
      toast.success("Expense added");
      setForm({ ...form, amount: "", note: "" });
      if (form.spentOn.slice(0, 7) !== month) setMonth(form.spentOn.slice(0, 7)); else reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const remove = async (id) => {
    if (!window.confirm("Delete this expense?")) return;
    await api.delete(`/expenses/${id}`);
    reload();
  };

  return (
    <>
      <PageHeader title="Expenses">
        <input type="month" className="input w-44" value={month} onChange={(e) => setMonth(e.target.value)} />
      </PageHeader>
      <div className="grid lg:grid-cols-3 gap-5 items-start">
        <div className="card lg:col-span-2 overflow-x-auto">
          {loading || !data ? <Spinner /> : (
            <>
              <h2 className="card-title">Total this month: {inr(data.total)}</h2>
              <table className="table">
                <thead><tr><th>Date</th><th>Category</th><th>Note</th><th className="num">Amount</th><th></th></tr></thead>
                <tbody>
                  {data.expenses.length ? data.expenses.map((e) => (
                    <tr key={e.id}>
                      <td>{dateOnly(e.spentOn)}</td><td>{e.category}</td><td className="text-gray-500">{e.note}</td>
                      <td className="num">{inr(e.amount)}</td>
                      <td className="text-right"><button className="btn btn-sm btn-danger" onClick={() => remove(e.id)}><Trash2 size={14} /></button></td>
                    </tr>
                  )) : <Empty cols={5}>No expenses this month.</Empty>}
                </tbody>
              </table>
            </>
          )}
        </div>
        <div className="space-y-5">
          <form onSubmit={add} className="card space-y-3">
            <h2 className="card-title mb-0">Add expense</h2>
            <div><label className="label">Category</label>
              <select className="input" value={form.category} onChange={set("category")}>
                {(data?.categories || ["Rent"]).map((c) => <option key={c}>{c}</option>)}
              </select></div>
            <div><label className="label">Amount (₹)</label><input className="input" type="number" min="0.01" step="0.01" required value={form.amount} onChange={set("amount")} /></div>
            <div><label className="label">Date</label><input className="input" type="date" value={form.spentOn} onChange={set("spentOn")} /></div>
            <div><label className="label">Note</label><input className="input" placeholder="optional" value={form.note} onChange={set("note")} /></div>
            <button className="btn btn-primary w-full">Add</button>
          </form>
          {data?.byCategory.length > 0 && (
            <div className="card">
              <h3 className="font-semibold text-sm mb-3">Where the money went</h3>
              {data.byCategory.map((c) => (
                <div key={c.category} className="mb-2.5">
                  <div className="flex justify-between text-sm"><span>{c.category}</span><span>{inr(c.amount)}</span></div>
                  <div className="h-2 bg-gray-100 rounded-full overflow-hidden mt-1">
                    <div className="h-full bg-brand-600" style={{ width: `${(c.amount / data.total) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
