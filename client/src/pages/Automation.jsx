import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Download, MessageCircle, Play, PlayCircle, Trash2 } from "lucide-react";
import api, { errorMessage } from "../lib/api";
import useApi from "../lib/useApi";
import { useAuth } from "../context/AuthContext";
import { inr, dateTime } from "../lib/format";
import PageHeader from "../components/PageHeader";
import Spinner from "../components/Spinner";
import Empty from "../components/Empty";

const CATEGORIES = ["Rent", "Electricity", "Salary", "Transport", "Packaging", "Repairs", "Other"];

function Toggle({ checked, onChange, label, help }) {
  return (
    <label className="flex items-start gap-3 cursor-pointer">
      <button type="button" onClick={() => onChange(!checked)}
        className={`mt-0.5 h-6 w-11 shrink-0 rounded-full transition relative ${checked ? "bg-brand-600" : "bg-gray-300"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${checked ? "left-[22px]" : "left-0.5"}`} />
      </button>
      <span><span className="block text-sm font-medium">{label}</span>{help && <span className="help block">{help}</span>}</span>
    </label>
  );
}

export default function Automation() {
  const { isOwner, shop, setShop } = useAuth();
  const { data, loading, reload } = useApi("/automation");
  const { data: reminders } = useApi("/automation/reminders");
  const { data: recurring, reload: reloadRecurring } = useApi("/automation/recurring");
  const { data: backups } = useApi(isOwner ? "/automation/backups" : null);
  const [settings, setSettings] = useState(shop || {});
  const [busy, setBusy] = useState("");
  const [newExpense, setNewExpense] = useState({ category: "Rent", amount: "", dayOfMonth: 1, note: "" });

  useEffect(() => { if (shop) setSettings(shop); }, [shop]);
  useEffect(() => { if (window.location.hash === "#reminders") setTimeout(() => document.getElementById("reminders")?.scrollIntoView(), 400); }, [reminders]);

  const run = async (job) => {
    setBusy(job || "all");
    try {
      if (job) {
        const { data: r } = await api.post(`/automation/run/${job}`);
        r.status === "ok" ? toast.success(r.message) : toast.error(r.message);
      } else {
        await api.post("/automation/run-all");
        toast.success("All checks done");
      }
      window.dispatchEvent(new Event("notifications-changed"));
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy("");
    }
  };

  const saveSettings = async (patch) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    try {
      const { data: saved } = await api.put("/settings", next);
      setShop(saved);
      toast.success("Saved");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const addRecurring = async (e) => {
    e.preventDefault();
    try {
      await api.post("/automation/recurring", newExpense);
      setNewExpense({ ...newExpense, amount: "", note: "" });
      reloadRecurring();
      toast.success("It'll be added every month from now on");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const downloadBackup = async (file) => {
    const res = await api.get(`/automation/backups/${file}`, { responseType: "blob" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(res.data);
    a.download = file;
    a.click();
  };

  if (loading || !data) return <Spinner />;

  return (
    <>
      <PageHeader title="Automation" subtitle="Daily jobs the app does on its own. If the computer was off, they run as soon as it's back on.">
        {isOwner && <button className="btn btn-primary" onClick={() => run()} disabled={!!busy}><PlayCircle size={16} /> {busy === "all" ? "Running..." : "Run all checks now"}</button>}
      </PageHeader>

      <div className="card mb-5 overflow-x-auto">
        <h2 className="card-title">What runs automatically</h2>
        <table className="table">
          <thead><tr><th>Job</th><th>Runs at</th><th>Last run</th><th>Result</th>{isOwner && <th></th>}</tr></thead>
          <tbody>
            {data.jobs.map((j) => (
              <tr key={j.name}>
                <td><div className="font-medium">{j.label}</div><div className="text-xs text-gray-500 max-w-md">{j.description}</div></td>
                <td className="whitespace-nowrap">Daily, {j.runsAt}</td>
                <td className="whitespace-nowrap">{j.lastRun ? dateTime(j.lastRun.at) : <span className="text-gray-400">not yet</span>}</td>
                <td>
                  {j.lastRun && <span className={`badge ${j.lastRun.status === "ok" ? "badge-green" : "badge-red"} mr-2`}>{j.lastRun.status === "ok" ? "OK" : "Failed"}</span>}
                  <span className="text-sm text-gray-600">{j.lastRun?.message}</span>
                </td>
                {isOwner && <td className="text-right"><button className="btn btn-sm" disabled={!!busy} onClick={() => run(j.name)}><Play size={13} /> Run</button></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid lg:grid-cols-2 gap-5 mb-5">
        <div className="card space-y-4">
          <h2 className="card-title mb-0">Settings</h2>
          <fieldset disabled={!isOwner} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div><label className="label">Morning checks at</label>
                <input type="time" className="input" value={settings.morningTime || ""} onChange={(e) => setSettings({ ...settings, morningTime: e.target.value })} onBlur={() => saveSettings({})} /></div>
              <div><label className="label">Shop closes at</label>
                <input type="time" className="input" value={settings.closingTime || ""} onChange={(e) => setSettings({ ...settings, closingTime: e.target.value })} onBlur={() => saveSettings({})} /></div>
              <div><label className="label">Udhaar overdue after (days)</label>
                <input type="number" min="1" className="input" value={settings.overdueDays || ""} onChange={(e) => setSettings({ ...settings, overdueDays: e.target.value })} onBlur={() => saveSettings({})} /></div>
              <div><label className="label">Warn before expiry (days)</label>
                <input type="number" min="1" className="input" value={settings.expiryWarnDays || ""} onChange={(e) => setSettings({ ...settings, expiryWarnDays: e.target.value })} onBlur={() => saveSettings({})} /></div>
            </div>
            <Toggle checked={settings.autoReorderLevel === "1"} onChange={(v) => saveSettings({ autoReorderLevel: v ? "1" : "0" })}
              label="Set low-stock levels automatically" help="Based on how fast each product sells and how long the supplier takes." />
            <Toggle checked={settings.autoPurchaseOrders === "1"} onChange={(v) => saveSettings({ autoPurchaseOrders: v ? "1" : "0" })}
              label="Prepare purchase orders every morning" help="Grouped by supplier. Nothing is sent until you tap Send." />
          </fieldset>
        </div>

        <div className="card">
          <h2 className="card-title">Monthly expenses added automatically</h2>
          <table className="table mb-3">
            <thead><tr><th>Category</th><th className="num">Amount</th><th>Day</th><th>Last added</th>{isOwner && <th></th>}</tr></thead>
            <tbody>
              {recurring?.length ? recurring.map((r) => (
                <tr key={r.id}>
                  <td>{r.category}{r.note && <div className="text-xs text-gray-500">{r.note}</div>}</td>
                  <td className="num">{inr(r.amount)}</td><td>{r.dayOfMonth}</td><td>{r.lastPostedMonth || "-"}</td>
                  {isOwner && <td className="text-right"><button className="btn btn-sm btn-danger" onClick={async () => { await api.delete(`/automation/recurring/${r.id}`); reloadRecurring(); }}><Trash2 size={13} /></button></td>}
                </tr>
              )) : <Empty cols={5}>Nothing yet. Add rent, salary, etc. below.</Empty>}
            </tbody>
          </table>
          {isOwner && (
            <form onSubmit={addRecurring} className="flex flex-wrap gap-2 items-end">
              <select className="input w-32" value={newExpense.category} onChange={(e) => setNewExpense({ ...newExpense, category: e.target.value })}>
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
              <input className="input w-28" type="number" min="1" placeholder="Amount" required value={newExpense.amount} onChange={(e) => setNewExpense({ ...newExpense, amount: e.target.value })} />
              <input className="input w-20" type="number" min="1" max="31" title="Day of month" value={newExpense.dayOfMonth} onChange={(e) => setNewExpense({ ...newExpense, dayOfMonth: e.target.value })} />
              <input className="input flex-1 min-w-32" placeholder="Note" value={newExpense.note} onChange={(e) => setNewExpense({ ...newExpense, note: e.target.value })} />
              <button className="btn">Add</button>
            </form>
          )}
        </div>
      </div>

      <div id="reminders" className="card mb-5 overflow-x-auto">
        <h2 className="card-title">Udhaar reminders ready to send</h2>
        <p className="text-sm text-gray-500 mb-3">Customers with no payment in {reminders?.overdueDays ?? "-"}+ days. Each button opens WhatsApp with the message already written.</p>
        <table className="table">
          <thead><tr><th>Customer</th><th className="num">Owes</th><th className="num">Days since payment</th><th></th></tr></thead>
          <tbody>
            {reminders?.customers.length ? reminders.customers.map((c) => (
              <tr key={c.customerId}>
                <td>{c.name}<div className="text-xs text-gray-500">{c.phone || "no phone"}</div></td>
                <td className="num text-red-600 font-semibold">{inr(c.balance)}</td>
                <td className="num">{c.daysSincePayment}</td>
                <td className="text-right">{c.whatsapp
                  ? <a href={c.whatsapp} target="_blank" rel="noreferrer" className="btn btn-sm btn-primary"><MessageCircle size={13} /> Send reminder</a>
                  : <span className="text-xs text-gray-400">add a phone number</span>}</td>
              </tr>
            )) : <Empty cols={4}>Everyone is paying on time.</Empty>}
          </tbody>
        </table>
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        {isOwner && (
          <div className="card">
            <h2 className="card-title">Daily backups</h2>
            <p className="text-sm text-gray-500 mb-3">A full copy of the shop's data is saved every day in <code>server/backups</code>.</p>
            <ul className="divide-y text-sm">
              {backups?.map((b) => (
                <li key={b.file} className="flex justify-between items-center py-1.5">
                  <span>{b.file} <span className="text-gray-400">({b.sizeKb} KB)</span></span>
                  <button className="btn btn-sm" onClick={() => downloadBackup(b.file)}><Download size={13} /></button>
                </li>
              ))}
              {!backups?.length && <li className="text-gray-500 py-2">No backups yet.</li>}
            </ul>
          </div>
        )}
        <div className="card overflow-x-auto">
          <h2 className="card-title">Recent runs</h2>
          <table className="table">
            <tbody>
              {data.history.map((h) => (
                <tr key={h.id}>
                  <td className="whitespace-nowrap text-gray-500">{dateTime(h.createdAt)}</td>
                  <td>{data.jobs.find((j) => j.name === h.job)?.label || h.job}</td>
                  <td><span className={`badge ${h.status === "ok" ? "badge-green" : "badge-red"}`}>{h.trigger}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
