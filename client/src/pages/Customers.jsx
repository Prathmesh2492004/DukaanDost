import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Plus } from "lucide-react";
import useApi from "../lib/useApi";
import { inr, dateOnly } from "../lib/format";
import PageHeader from "../components/PageHeader";
import StatCard from "../components/StatCard";
import Spinner from "../components/Spinner";
import Empty from "../components/Empty";
import Modal from "../components/Modal";
import CustomerForm from "../components/CustomerForm";
import { useAuth } from "../context/AuthContext";

export default function Customers() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [q, setQ] = useState("");
  const [applied, setApplied] = useState({ q: "", due: params.get("due") || "" });
  const [showForm, setShowForm] = useState(params.get("new") === "1");
  const { data, loading, reload } = useApi("/customers", applied);
  const { can } = useAuth();
  const khata = can("khata");

  return (
    <>
      <PageHeader title={khata ? "Customers & Khata" : "Customers"}>
        {can("customers.add") && <button className="btn btn-primary" onClick={() => setShowForm(true)}><Plus size={16} /> Add Customer</button>}
      </PageHeader>

      {data && khata && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
          <StatCard label="Customers" value={data.customers.length} />
          <StatCard label="Total udhaar pending" value={inr(data.totalDue)} tone="warn" />
        </div>
      )}

      <div className="card">
        <form className="flex flex-wrap items-center gap-3 mb-4" onSubmit={(e) => { e.preventDefault(); setApplied({ ...applied, q }); }}>
          <input className="input w-60" placeholder="Name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
          <label className={`flex items-center gap-2 text-sm ${khata ? "" : "hidden"}`}>
            <input type="checkbox" checked={applied.due === "1"} onChange={(e) => setApplied({ ...applied, due: e.target.checked ? "1" : "" })} />
            Only those who owe money
          </label>
          <button className="btn">Search</button>
        </form>

        {loading || !data ? <Spinner /> : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>{khata
                ? <tr><th>Name</th><th>Phone</th><th>Last visit</th><th className="num">Balance</th><th></th></tr>
                : <tr><th>Name</th><th>Phone</th></tr>}</thead>
              <tbody>
                {data.customers.length ? data.customers.map((c) => !khata ? (
                  <tr key={c.id}><td className="font-medium">{c.name}</td><td>{c.phone || "-"}</td></tr>
                ) : (
                  <tr key={c.id}>
                    <td><Link to={`/customers/${c.id}`} className="font-medium text-blue-600 hover:underline">{c.name}</Link></td>
                    <td>{c.phone || "-"}</td>
                    <td>{dateOnly(c.lastVisit)}</td>
                    <td className="num">
                      {c.balance > 0 ? <span className="text-red-600 font-semibold">{inr(c.balance)} due</span>
                        : c.balance < 0 ? <span className="text-brand-600">{inr(-c.balance)} advance</span>
                        : <span className="text-gray-400">Clear</span>}
                    </td>
                    <td className="text-right"><Link to={`/customers/${c.id}`} className="btn btn-sm">Open khata</Link></td>
                  </tr>
                )) : <Empty cols={5}>No customers found.</Empty>}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showForm && (
        <Modal title="Add a customer" onClose={() => setShowForm(false)}>
          <CustomerForm onSaved={(c) => { if (khata) navigate(`/customers/${c.id}`); else { setShowForm(false); reload(); } }} />
        </Modal>
      )}
    </>
  );
}
