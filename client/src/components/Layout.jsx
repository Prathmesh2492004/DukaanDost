import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import {
  BarChart3, Bell, Bot, Boxes, ClipboardList, Lightbulb, LayoutDashboard, LogOut, Menu, Receipt, ReceiptIndianRupee,
  ScanLine, Settings, ShoppingCart, Tag, Truck, Users, Wallet, X,
} from "lucide-react";
import api from "../lib/api";
import { useAuth } from "../context/AuthContext";

const NAV = [
  { group: null, items: [
    { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true, perm: ["reports"] },
    { to: "/billing", label: "New Bill", icon: ShoppingCart, perm: ["billing"] },
    { to: "/sales", label: "Sales", icon: Receipt, perm: ["billing", "sales.all"] },
    { to: "/scan", label: "Quick Scan", icon: ScanLine, perm: ["products.view", "billing"] },
  ] },
  { group: "Stock", items: [
    { to: "/products", label: "Products", icon: Boxes, perm: ["products.view", "products.manage"] },
    { to: "/orders", label: "Purchase Orders", icon: ClipboardList, perm: ["purchases"] },
    { to: "/purchases", label: "Purchases", icon: ReceiptIndianRupee, perm: ["purchases"] },
    { to: "/suppliers", label: "Suppliers", icon: Truck, perm: ["purchases"] },
    { to: "/labels", label: "Barcode Labels", icon: Tag, perm: ["products.manage"] },
  ] },
  { group: "Money", items: [
    { to: "/customers", label: "Customers & Khata", icon: Users, perm: ["customers.add", "khata"] },
    { to: "/expenses", label: "Expenses", icon: Wallet, perm: ["expenses"] },
    { to: "/reports", label: "Reports", icon: BarChart3, perm: ["reports"] },
    { to: "/insights", label: "Smart Insights", icon: Lightbulb, perm: ["reports"] },
  ] },
  { group: "Shop", items: [
    { to: "/automation", label: "Automation", icon: Bot, owner: true },
    { to: "/settings", label: "Settings", icon: Settings },
  ] },
];

export default function Layout() {
  const { user, shop, logout, can, isOwner } = useAuth();
  // only show menu entries this person can actually use
  const nav = NAV.map((s) => ({
    ...s,
    items: s.items
      .filter((i) => (i.owner ? isOwner : !i.perm || can(...i.perm)))
      .map((i) => (i.to === "/customers" && !can("khata") ? { ...i, label: "Customers" } : i)),
  })).filter((s) => s.items.length);
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const location = useLocation();

  // keep the alert badge fresh: every minute, on page change, and when a page says so
  useEffect(() => {
    const load = () => api.get("/notifications/count").then((r) => setUnread(r.data.unread)).catch(() => {});
    load();
    const timer = setInterval(load, 60000);
    window.addEventListener("notifications-changed", load);
    return () => { clearInterval(timer); window.removeEventListener("notifications-changed", load); };
  }, [location.pathname]);

  const bell = (
    <Link to="/notifications" className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg hover:bg-gray-100 text-gray-600" title="Alerts">
      <Bell size={19} />
      {unread > 0 && (
        <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );

  return (
    <div className="min-h-screen lg:flex">
      {/* mobile top bar */}
      <div className="no-print lg:hidden flex items-center justify-between bg-white border-b px-4 py-3">
        <span className="font-bold text-brand-600 text-lg">DukaanDost</span>
        <div className="flex items-center gap-2">
          {bell}
          <button className="btn btn-sm" onClick={() => setOpen(!open)}>{open ? <X size={18} /> : <Menu size={18} />}</button>
        </div>
      </div>

      <aside className={`no-print ${open ? "block" : "hidden"} lg:block lg:w-60 shrink-0 bg-white border-r border-gray-200 lg:h-screen lg:sticky lg:top-0 overflow-y-auto`}>
        <div className="px-5 pt-5 pb-4 hidden lg:flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xl font-bold text-brand-600">DukaanDost</div>
            <div className="text-xs text-gray-500 truncate">{shop?.shopName}</div>
          </div>
          {bell}
        </div>
        <nav className="pb-4">
          {nav.map((section) => (
            <div key={section.group || "main"}>
              {section.group && <div className="px-5 pt-4 pb-1 text-[11px] uppercase tracking-wider text-gray-400">{section.group}</div>}
              {section.items.map(({ to, label, icon: Icon, end }) => (
                <NavLink key={to} to={to} end={end} onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-5 py-2 text-sm border-l-[3px] ${isActive
                      ? "bg-brand-50 border-brand-600 text-brand-700 font-semibold"
                      : "border-transparent text-gray-700 hover:bg-gray-50"}`}>
                  <Icon size={17} /> {label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="border-t px-5 py-4 text-sm">
          <div className="font-medium text-gray-800">{user?.name}</div>
          <div className="text-xs text-gray-500 capitalize mb-2">{user?.role}</div>
          <button onClick={logout} className="flex items-center gap-1.5 text-gray-600 hover:text-red-600 text-sm">
            <LogOut size={15} /> Log out
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 p-4 lg:p-7">
        <Outlet />
      </main>
    </div>
  );
}
