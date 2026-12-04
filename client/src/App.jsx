import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import Layout from "./components/Layout";
import Spinner from "./components/Spinner";
import Allowed from "./components/Allowed";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Billing from "./pages/Billing";
import Sales from "./pages/Sales";
import Invoice from "./pages/Invoice";
import Products from "./pages/Products";
import ProductForm from "./pages/ProductForm";
import Customers from "./pages/Customers";
import CustomerDetail from "./pages/CustomerDetail";
import Suppliers from "./pages/Suppliers";
import Purchases from "./pages/Purchases";
import PurchaseForm from "./pages/PurchaseForm";
import Expenses from "./pages/Expenses";
import Reports from "./pages/Reports";
import Insights from "./pages/Insights";
import Settings from "./pages/Settings";
import Scan from "./pages/Scan";
import Labels from "./pages/Labels";
import Orders from "./pages/Orders";
import OrderDetail from "./pages/OrderDetail";
import Notifications from "./pages/Notifications";
import Automation from "./pages/Automation";

// owner/managers land on the dashboard, counter staff straight on the billing screen
function Home() {
  const { can } = useAuth();
  if (can("reports")) return <Dashboard />;
  if (can("billing")) return <Navigate to="/billing" replace />;
  if (can("products.view")) return <Navigate to="/scan" replace />;
  return <Navigate to="/settings" replace />;
}

function Protected({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner full />;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<Protected><Layout /></Protected>}>
        <Route index element={<Home />} />
        <Route path="billing" element={<Allowed perm="billing"><Billing /></Allowed>} />
        <Route path="sales" element={<Allowed perm={["billing", "sales.all"]}><Sales /></Allowed>} />
        <Route path="sales/:id" element={<Allowed perm={["billing", "sales.all"]}><Invoice /></Allowed>} />
        <Route path="products" element={<Allowed perm={["products.view", "products.manage"]}><Products /></Allowed>} />
        <Route path="products/new" element={<Allowed perm="products.manage"><ProductForm /></Allowed>} />
        <Route path="products/:id" element={<Allowed perm={["products.manage", "stock.adjust", "products.view"]}><ProductForm /></Allowed>} />
        <Route path="customers" element={<Allowed perm={["customers.add", "khata"]}><Customers /></Allowed>} />
        <Route path="customers/:id" element={<Allowed perm="khata"><CustomerDetail /></Allowed>} />
        <Route path="suppliers" element={<Allowed perm="purchases"><Suppliers /></Allowed>} />
        <Route path="purchases" element={<Allowed perm="purchases"><Purchases /></Allowed>} />
        <Route path="purchases/new" element={<Allowed perm="purchases"><PurchaseForm /></Allowed>} />
        <Route path="purchases/:id" element={<Allowed perm="purchases"><PurchaseForm /></Allowed>} />
        <Route path="expenses" element={<Allowed perm="expenses"><Expenses /></Allowed>} />
        <Route path="reports" element={<Allowed perm="reports"><Reports /></Allowed>} />
        <Route path="insights" element={<Allowed perm="reports"><Insights /></Allowed>} />
        <Route path="settings" element={<Settings />} />
        <Route path="scan" element={<Allowed perm={["products.view", "billing"]}><Scan /></Allowed>} />
        <Route path="labels" element={<Allowed perm="products.manage"><Labels /></Allowed>} />
        <Route path="orders" element={<Allowed perm="purchases"><Orders /></Allowed>} />
        <Route path="orders/:id" element={<Allowed perm="purchases"><OrderDetail /></Allowed>} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="automation" element={<Allowed owner><Automation /></Allowed>} />
        <Route path="*" element={<div className="card">Page not found.</div>} />
      </Route>
    </Routes>
  );
}
