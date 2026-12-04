import { useState } from "react";
import { Link } from "react-router-dom";
import { Download, Plus } from "lucide-react";
import useApi from "../lib/useApi";
import { inr, dateTime, daysAgo, isoDate } from "../lib/format";
import { downloadCsv } from "../lib/download";
import PageHeader from "../components/PageHeader";
import { useAuth } from "../context/AuthContext";
import Spinner from "../components/Spinner";
import Empty from "../components/Empty";
import { PaymentBadge } from "../components/StatusBadge";

export default function Sales() {
  const [filters, setFilters] = useState({ start: daysAgo(6), end: isoDate(), mode: "", q: "" });
  const [applied, setApplied] = useState(filters);
  const { data, loading } = useApi("/sales", applied);
  const { can } = useAuth();
  const ownOnly = !can("sales.all");
  const set = (k) => (e) => setFilters({ ...filters, [k]: e.target.value });

  return (
    <>
      <PageHeader title={ownOnly ? "My bills today" : "Sales"} subtitle={ownOnly ? "Bills you made today" : ""}>
        {can("reports") && <button className="btn" onClick={() => downloadCsv(applied.start, applied.end)}><Download size={16} /> CSV</button>}
        {can("billing") && <Link to="/billing" className="btn btn-primary"><Plus size={16} /> New Bill</Link>}
      </PageHeader>

      <div className="card">
        <form className={`flex flex-wrap items-end gap-3 mb-4 ${ownOnly ? "hidden" : ""}`} onSubmit={(e) => { e.preventDefault(); setApplied(filters); }}>
          <div><label className="label">From</label><input type="date" className="input" value={filters.start} onChange={set("start")} /></div>
          <div><label className="label">To</label><input type="date" className="input" value={filters.end} onChange={set("end")} /></div>
          <div>
            <label className="label">Payment</label>
            <select className="input" value={filters.mode} onChange={set("mode")}>
              <option value="">All</option><option value="cash">Cash</option><option value="upi">UPI</option>
              <option value="card">Card</option><option value="credit">Udhaar</option>
            </select>
          </div>
          <div><label className="label">Search</label><input className="input" placeholder="Bill no. or customer" value={filters.q} onChange={set("q")} /></div>
          <button className="btn">Show</button>
          {data && <div className="ml-auto text-sm">{data.sales.length} bills · <b>{inr(data.total)}</b></div>}
        </form>

        {loading || !data ? <Spinner /> : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Bill no.</th><th>Date</th><th>Customer</th><th>Payment</th><th className="num">GST</th><th className="num">Total</th></tr></thead>
              <tbody>
                {data.sales.length ? data.sales.map((s) => (
                  <tr key={s.id} className={s.status === "void" ? "text-gray-400 line-through" : ""}>
                    <td><Link to={`/sales/${s.id}`} className="text-blue-600 hover:underline">{s.invoiceNo}</Link></td>
                    <td>{dateTime(s.billedAt)}</td>
                    <td>{s.Customer?.name || "Walk-in"}</td>
                    <td><PaymentBadge sale={s} /></td>
                    <td className="num">{inr(s.taxTotal)}</td>
                    <td className="num font-semibold">{inr(s.total)}</td>
                  </tr>
                )) : <Empty cols={6}>No bills in this period.</Empty>}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
