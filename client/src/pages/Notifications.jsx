import { useNavigate } from "react-router-dom";
import { AlertTriangle, Bell, CheckCircle2, Info, XCircle } from "lucide-react";
import api from "../lib/api";
import useApi from "../lib/useApi";
import { dateTime } from "../lib/format";
import PageHeader from "../components/PageHeader";
import Spinner from "../components/Spinner";

export const SEVERITY = {
  danger: { icon: XCircle, cls: "text-red-600 bg-red-50" },
  warning: { icon: AlertTriangle, cls: "text-amber-600 bg-amber-50" },
  success: { icon: CheckCircle2, cls: "text-brand-600 bg-brand-50" },
  info: { icon: Info, cls: "text-blue-600 bg-blue-50" },
};

export function NotificationItem({ n, onOpen }) {
  const { icon: Icon, cls } = SEVERITY[n.severity] || SEVERITY.info;
  return (
    <button onClick={() => onOpen(n)} className={`w-full text-left flex gap-3 p-3 rounded-lg hover:bg-gray-50 ${n.isRead ? "opacity-60" : ""}`}>
      <span className={`h-9 w-9 shrink-0 rounded-full flex items-center justify-center ${cls}`}><Icon size={18} /></span>
      <span className="min-w-0">
        <span className="block font-medium text-sm text-gray-900">{n.title}{!n.isRead && <span className="inline-block h-2 w-2 bg-red-500 rounded-full ml-2" />}</span>
        {n.message && <span className="block text-sm text-gray-600">{n.message}</span>}
        <span className="block text-xs text-gray-400 mt-0.5">{dateTime(n.createdAt)}</span>
      </span>
    </button>
  );
}

export default function Notifications() {
  const navigate = useNavigate();
  const { data, loading, reload } = useApi("/notifications");

  const open = async (n) => {
    if (!n.isRead) await api.post(`/notifications/${n.id}/read`);
    window.dispatchEvent(new Event("notifications-changed"));
    if (n.link) navigate(n.link); else reload();
  };

  const readAll = async () => {
    await api.post("/notifications/read-all");
    window.dispatchEvent(new Event("notifications-changed"));
    reload();
  };

  return (
    <>
      <PageHeader title="Alerts" subtitle="Everything the app noticed for you">
        <button className="btn" onClick={readAll}>Mark all as read</button>
      </PageHeader>
      <div className="card max-w-3xl">
        {loading || !data ? <Spinner /> : data.items.length ? (
          <div className="divide-y">{data.items.map((n) => <NotificationItem key={n.id} n={n} onOpen={open} />)}</div>
        ) : (
          <div className="text-center text-gray-500 py-12"><Bell className="mx-auto mb-2 text-gray-300" size={36} />No alerts yet.</div>
        )}
      </div>
    </>
  );
}
