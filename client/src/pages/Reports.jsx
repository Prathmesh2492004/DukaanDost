import { useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download } from "lucide-react";
import useApi from "../lib/useApi";
import { inr, inrShort, isoDate, modeLabel, qty } from "../lib/format";
import { downloadCsv } from "../lib/download";
import PageHeader from "../components/PageHeader";
import StatCard from "../components/StatCard";
import Spinner from "../components/Spinner";
import Empty from "../components/Empty";

export default function Reports() {
  const [range, setRange] = useState({ start: isoDate().slice(0, 8) + "01", end: isoDate() });
  const [applied, setApplied] = useState(range);
  const { data: r, loading } = useApi("/reports", applied);

  return (
    <>
      <PageHeader title="Reports">
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setApplied(range); }}>
          <input type="date" className="input w-40" value={range.start} onChange={(e) => setRange({ ...range, start: e.target.value })} />
          <input type="date" className="input w-40" value={range.end} onChange={(e) => setRange({ ...range, end: e.target.value })} />
          <button className="btn">Show</button>
          <button type="button" className="btn" onClick={() => downloadCsv(applied.start, applied.end)}><Download size={16} /> CSV</button>
        </form>
      </PageHeader>

      {loading || !r ? <Spinner /> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-5">
            <StatCard label="Sales" value={inr(r.revenue)} hint={`${r.bills} bills · avg ${inr(r.avgBill)}`} />
            <StatCard label="Cost of goods (excl. GST)" value={inr(r.cogs)} />
            <StatCard label="Gross profit" value={inr(r.grossProfit)} hint={`${r.marginPct}% margin, excl. GST`} tone="good" />
            <StatCard label="Expenses" value={inr(r.expenses)} />
            <StatCard label="Net profit" value={inr(r.netProfit)} tone={r.netProfit >= 0 ? "good" : "bad"} />
          </div>

          <div className="card mb-5">
            <h2 className="card-title">Daily sales</h2>
            <div className="h-64">
              <ResponsiveContainer>
                <AreaChart data={r.chart.map((d) => ({ ...d, label: `${d.date.slice(8)}/${d.date.slice(5, 7)}` }))}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" fontSize={11} />
                  <YAxis fontSize={11} tickFormatter={inrShort} width={55} />
                  <Tooltip formatter={(v) => inr(v)} />
                  <Area dataKey="amount" name="Sales" stroke="#1f7a4d" fill="#d2ecdd" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-5 mb-5">
            <div className="card overflow-x-auto">
              <h2 className="card-title">GST summary</h2>
              <table className="table">
                <thead><tr><th>Rate</th><th className="num">Taxable value</th><th className="num">CGST</th><th className="num">SGST</th><th className="num">Total GST</th></tr></thead>
                <tbody>
                  {r.gst.length ? r.gst.map((g) => (
                    <tr key={g.rate}><td>{g.rate}%</td><td className="num">{inr(g.taxable)}</td><td className="num">{inr(g.cgst)}</td>
                      <td className="num">{inr(g.sgst)}</td><td className="num">{inr(g.tax)}</td></tr>
                  )) : <Empty cols={5}>No sales in this period.</Empty>}
                </tbody>
              </table>
              <p className="help">Handy for GSTR-1 / GSTR-3B. Please check with your CA before filing.</p>
            </div>
            <div className="card">
              <h2 className="card-title">Payment modes</h2>
              <table className="table">
                <thead><tr><th>Mode</th><th className="num">Bills</th><th className="num">Amount</th></tr></thead>
                <tbody>
                  {r.paymentModes.length ? r.paymentModes.map((m) => (
                    <tr key={m.mode}><td>{modeLabel(m.mode)}</td><td className="num">{m.bills}</td><td className="num">{inr(m.amount)}</td></tr>
                  )) : <Empty cols={3}>-</Empty>}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-5">
            <div className="card overflow-x-auto">
              <h2 className="card-title">Top 10 products</h2>
              <table className="table">
                <thead><tr><th>Product</th><th className="num">Qty</th><th className="num">Sales</th><th className="num">Margin</th></tr></thead>
                <tbody>
                  {r.topProducts.length ? r.topProducts.map((p) => (
                    <tr key={p.name}><td>{p.name}</td><td className="num">{qty(p.qty)}</td><td className="num">{inr(p.revenue)}</td><td className="num">{inr(p.margin)}</td></tr>
                  )) : <Empty cols={4}>-</Empty>}
                </tbody>
              </table>
            </div>
            <div className="card overflow-x-auto">
              <h2 className="card-title">By category</h2>
              <table className="table">
                <thead><tr><th>Category</th><th className="num">Sales</th><th className="num">Margin</th></tr></thead>
                <tbody>
                  {r.categories.length ? r.categories.map((c) => (
                    <tr key={c.category}><td>{c.category}</td><td className="num">{inr(c.revenue)}</td><td className="num">{inr(c.margin)}</td></tr>
                  )) : <Empty cols={3}>-</Empty>}
                </tbody>
              </table>
              <p className="help">Margin is worked out without GST on both the sale and the purchase price.</p>
            </div>
          </div>
        </>
      )}
    </>
  );
}
