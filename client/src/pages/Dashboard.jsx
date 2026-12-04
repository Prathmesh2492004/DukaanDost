import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Plus } from "lucide-react";
import useApi from "../lib/useApi";
import { useAuth } from "../context/AuthContext";
import { inr, inrShort, qty } from "../lib/format";
import PageHeader from "../components/PageHeader";
import StatCard from "../components/StatCard";
import Spinner from "../components/Spinner";
import Empty from "../components/Empty";
import { NotificationItem } from "./Notifications";
import api from "../lib/api";
import { useNavigate } from "react-router-dom";

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data, loading } = useApi("/dashboard");
  const { data: alerts } = useApi("/notifications", { unread: "1" });
  if (loading || !data) return <Spinner />;

  const chart = data.chart.map((d) => ({ ...d, label: `${d.date.slice(8)}/${d.date.slice(5, 7)}` }));

  return (
    <>
      <PageHeader title={`Namaste, ${user.name.split(" ")[0]}`} subtitle="Here's how the shop is doing">
        <Link to="/billing" className="btn btn-primary"><Plus size={16} /> New Bill</Link>
        <Link to="/products/new" className="btn">Add Product</Link>
      </PageHeader>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-5">
        <StatCard label="Today's sales" value={inr(data.today.amount)} hint={`${data.today.bills} bills`} tone="good" />
        <StatCard label="This month" value={inr(data.month.revenue)} hint={`incl. ${inr(data.month.tax)} GST`} />
        <StatCard label="Profit this month" value={inr(data.month.netProfit)} hint={`after ${inr(data.month.expenses)} expenses`}
          tone={data.month.netProfit >= 0 ? "good" : "bad"} />
        <StatCard label="Udhaar to collect" value={inr(data.totalDue)} tone={data.totalDue > 0 ? "warn" : "default"}
          hint={<Link className="text-blue-600 hover:underline" to="/customers?due=1">See who owes</Link>} />
        <StatCard label="Low on stock" value={data.lowStockCount} hint={`of ${data.productCount} products`}
          tone={data.lowStockCount ? "bad" : "good"} />
      </div>

      {alerts?.items.length > 0 && (
        <div className="card mb-5">
          <div className="flex justify-between items-center mb-1">
            <h2 className="card-title mb-0">Needs your attention</h2>
            <Link to="/notifications" className="text-sm text-blue-600 hover:underline">All alerts ({alerts.unread})</Link>
          </div>
          <div className="grid md:grid-cols-2 gap-x-4">
            {alerts.items.slice(0, 4).map((n) => (
              <NotificationItem key={n.id} n={n} onOpen={async (x) => {
                await api.post(`/notifications/${x.id}/read`);
                window.dispatchEvent(new Event("notifications-changed"));
                if (x.link) navigate(x.link);
              }} />
            ))}
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-5 mb-5">
        <div className="card lg:col-span-2">
          <h2 className="card-title">Sales in the last 30 days</h2>
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={chart}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" fontSize={11} interval={2} />
                <YAxis fontSize={11} tickFormatter={inrShort} width={55} />
                <Tooltip formatter={(v) => inr(v)} labelFormatter={(l) => `Date: ${l}`} />
                <Bar dataKey="amount" name="Sales" fill="#1f7a4d" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <h2 className="card-title">Running low</h2>
          {data.lowStock.length ? (
            <ul className="divide-y">
              {data.lowStock.map((p) => (
                <li key={p.id} className="flex justify-between py-2 text-sm">
                  <Link to={`/products/${p.id}`} className="text-blue-600 hover:underline">{p.name}</Link>
                  <span className={`badge ${Number(p.stock) <= 0 ? "badge-red" : "badge-orange"}`}>{qty(p.stock)} {p.unit}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-gray-500 text-sm">All stocked up. Nice!</p>}
          <Link to="/insights" className="btn btn-sm mt-3">See what to reorder</Link>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <div className="card">
          <h2 className="card-title">Best sellers this month</h2>
          <table className="table">
            <thead><tr><th>Product</th><th className="num">Qty</th><th className="num">Sales</th></tr></thead>
            <tbody>
              {data.topProducts.length ? data.topProducts.map((p) => (
                <tr key={p.name}><td>{p.name}</td><td className="num">{qty(p.qty)}</td><td className="num">{inr(p.revenue)}</td></tr>
              )) : <Empty cols={3}>No sales yet this month.</Empty>}
            </tbody>
          </table>
        </div>
        <div className="card">
          <h2 className="card-title">Recent bills</h2>
          <table className="table">
            <thead><tr><th>Bill</th><th>Customer</th><th className="num">Amount</th></tr></thead>
            <tbody>
              {data.recent.length ? data.recent.map((s) => (
                <tr key={s.id} className={s.status === "void" ? "line-through text-gray-400" : ""}>
                  <td><Link className="text-blue-600 hover:underline" to={`/sales/${s.id}`}>{s.invoiceNo}</Link></td>
                  <td>{s.Customer?.name || "Walk-in"}</td>
                  <td className="num">{inr(s.total)}</td>
                </tr>
              )) : <Empty cols={3}>No bills yet.</Empty>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
