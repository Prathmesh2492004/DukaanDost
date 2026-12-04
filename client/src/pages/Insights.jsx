import { useState } from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import useApi from "../lib/useApi";
import { inr, inrShort, qty } from "../lib/format";
import PageHeader from "../components/PageHeader";
import StatCard from "../components/StatCard";
import Spinner from "../components/Spinner";
import Empty from "../components/Empty";

const STATUS = {
  out: ["badge-red", "Out of stock"],
  reorder: ["badge-red", "Order now"],
  soon: ["badge-orange", "Order soon"],
  ok: ["badge-green", "OK"],
  dead: ["badge-gray", "Not selling"],
};

const TABS = [["attention", "Needs attention"], ["dead", "Dead stock"], ["all", "All products"]];

function lastsFor(r) {
  if (r.stock <= 0 || r.daysLeft === null || r.daysLeft >= 365) return "-";
  if (r.daysLeft < 1) return "under a day";
  if (r.daysLeft < 1.5) return "1 day";
  return `${Math.round(r.daysLeft)} days`;
}

export default function Insights() {
  const { data, loading } = useApi("/insights");
  const [tab, setTab] = useState("attention");
  if (loading || !data) return <Spinner />;

  const rows = data.plan.filter((r) =>
    tab === "all" ? true : tab === "dead" ? r.status === "dead" : ["out", "reorder", "soon"].includes(r.status));
  const hourLabel = (h) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;

  return (
    <>
      <PageHeader title="Smart Insights" subtitle="What to order, what's not selling, and when the shop is busiest" />

      <div className="bg-blue-50 text-blue-900 rounded-xl px-4 py-3 text-sm mb-5">
        Forecasts look at the last 8 weeks of sales, follow the trend and adjust for busy weekdays.
        Suggested order covers {data.leadDays} days of supplier delivery plus {data.coverDays} days on the shelf.
        {data.wape !== null && <> Last week's forecast was off by about <b>{data.wape}%</b> (WAPE), so treat it as a good guide, not gospel.</>}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-5">
        <StatCard label="Out of stock" value={data.counts.out} tone="bad" />
        <StatCard label="Order now" value={data.counts.reorder} hint="will run out before a delivery" tone="warn" />
        <StatCard label="Order this week" value={data.counts.soon} />
        <StatCard label="Estimated order value" value={inr(data.orderValue)} />
        <StatCard label="Money stuck in dead stock" value={inr(data.deadValue)} hint={`${data.counts.dead} items, no sale in 30 days`} />
      </div>

      <div className="card mb-5">
        <div className="flex gap-2 mb-4 flex-wrap">
          {TABS.map(([key, label]) => (
            <button key={key} onClick={() => setTab(key)}
              className={`px-3 py-1.5 rounded-full text-sm border ${tab === key ? "bg-brand-600 border-brand-600 text-white" : "bg-white hover:bg-gray-50"}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr><th>Product</th><th className="num">In stock</th><th className="num">Sold (30d)</th><th className="num">Expected next 7d</th>
                <th className="num">Lasts for</th><th className="num">Order qty</th><th>Status</th><th></th></tr>
            </thead>
            <tbody>
              {rows.length ? rows.map((r) => (
                <tr key={r.productId}>
                  <td><Link to={`/products/${r.productId}`} className="text-blue-600 hover:underline">{r.name}</Link></td>
                  <td className="num">{qty(r.stock)} {r.unit}</td>
                  <td className="num">{qty(r.sold30)}</td>
                  <td className="num">{r.next7.toFixed(1)}</td>
                  <td className="num">{lastsFor(r)}</td>
                  <td className="num font-bold">{r.suggested || "-"}</td>
                  <td><span className={`badge ${STATUS[r.status][0]}`}>{STATUS[r.status][1]}</span></td>
                  <td className="text-right">
                    {r.suggested > 0 && <Link to={`/purchases/new?productId=${r.productId}&qty=${r.suggested}`} className="btn btn-sm">Stock in</Link>}
                  </td>
                </tr>
              )) : <Empty cols={8}>Nothing here. Your stock looks healthy.</Empty>}
            </tbody>
          </table>
        </div>
        {tab === "dead" && rows.length > 0 && (
          <p className="help mt-2">Tip: put these on a small discount or bundle them with fast movers to free up the cash.</p>
        )}
      </div>

      {data.expiring.length > 0 && (
        <div className="card mb-5 overflow-x-auto">
          <h2 className="card-title">Expiring soon</h2>
          <p className="text-sm text-gray-500 mb-3">Worked out first-in-first-out: what's on the shelf is assumed to be from the newest deliveries.</p>
          <table className="table">
            <thead><tr><th>Product</th><th className="num">Probably on shelf</th><th>Expires</th><th className="num">Value</th><th>When</th></tr></thead>
            <tbody>
              {data.expiring.map((b) => (
                <tr key={b.purchaseItemId}>
                  <td><Link to={`/products/${b.productId}`} className="text-blue-600 hover:underline">{b.name}</Link></td>
                  <td className="num">{qty(b.qty)} {b.unit}</td>
                  <td>{b.expiryDate}</td>
                  <td className="num">{inr(b.value)}</td>
                  <td><span className={`badge ${b.daysLeft < 0 || b.daysLeft <= 3 ? "badge-red" : "badge-orange"}`}>
                    {b.daysLeft < 0 ? "Expired" : b.daysLeft === 0 ? "Today" : `in ${b.daysLeft} days`}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-5 mb-5">
        <div className="card">
          <h2 className="card-title">Busiest hours (last 30 days)</h2>
          <div className="h-60">
            <ResponsiveContainer>
              <BarChart data={data.hours.map((h) => ({ ...h, label: hourLabel(h.hour) }))}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" fontSize={11} />
                <YAxis fontSize={11} width={35} />
                <Tooltip />
                <Bar dataKey="bills" name="Bills" fill="#2563a8" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card">
          <h2 className="card-title">Average sales by weekday</h2>
          <div className="h-60">
            <ResponsiveContainer>
              <BarChart data={data.weekdays}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="day" fontSize={11} />
                <YAxis fontSize={11} tickFormatter={inrShort} width={50} />
                <Tooltip formatter={(v) => inr(v)} />
                <Bar dataKey="avg" name="Avg sales" fill="#1f7a4d" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <h2 className="card-title">ABC analysis (last 90 days)</h2>
        <p className="text-sm text-gray-500 mb-3">
          <b>A</b>: {data.abcSummary.A.count} products bring in {inr(data.abcSummary.A.revenue)}, never let these run out.{" "}
          <b>B</b>: {data.abcSummary.B.count} products. <b>C</b>: {data.abcSummary.C.count} products, the long tail, keep stock low.
        </p>
        <table className="table">
          <thead><tr><th>Product</th><th className="num">Qty</th><th className="num">Sales</th><th>Share</th><th className="num">Cumulative</th><th>Class</th></tr></thead>
          <tbody>
            {data.abc.length ? data.abc.map((r) => (
              <tr key={r.name}>
                <td>{r.name}</td><td className="num">{qty(r.qty)}</td><td className="num">{inr(r.revenue)}</td>
                <td className="w-40"><div className="h-2 bg-gray-100 rounded-full overflow-hidden"><div className="h-full bg-brand-600" style={{ width: `${Math.min(100, r.share * 4)}%` }} /></div></td>
                <td className="num">{r.cumulative}%</td>
                <td><span className={`badge ${r.class === "A" ? "badge-green" : r.class === "B" ? "badge-blue" : "badge-gray"}`}>{r.class}</span></td>
              </tr>
            )) : <Empty cols={6}>Not enough sales yet.</Empty>}
          </tbody>
        </table>
        <p className="help mt-2">Showing the top 15.</p>
      </div>
    </>
  );
}
