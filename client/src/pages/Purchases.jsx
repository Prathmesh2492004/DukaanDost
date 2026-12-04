import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import useApi from "../lib/useApi";
import { inr, dateOnly } from "../lib/format";
import PageHeader from "../components/PageHeader";
import Spinner from "../components/Spinner";
import Empty from "../components/Empty";

export default function Purchases() {
  const { data, loading } = useApi("/purchases");
  return (
    <>
      <PageHeader title="Purchases (Stock In)" subtitle="Everything you bought from suppliers">
        <Link to="/purchases/new" className="btn btn-primary"><Plus size={16} /> Record Purchase</Link>
      </PageHeader>
      <div className="card overflow-x-auto">
        {loading || !data ? <Spinner /> : (
          <table className="table">
            <thead><tr><th>#</th><th>Date</th><th>Supplier</th><th>Bill no.</th><th className="num">Items</th><th className="num">Total</th></tr></thead>
            <tbody>
              {data.length ? data.map((p) => (
                <tr key={p.id}>
                  <td><Link to={`/purchases/${p.id}`} className="text-blue-600 hover:underline">#{p.id}</Link></td>
                  <td>{dateOnly(p.purchasedAt)}</td><td>{p.Supplier?.name || "-"}</td><td>{p.billNo || "-"}</td>
                  <td className="num">{p.itemCount}</td><td className="num">{inr(p.total)}</td>
                </tr>
              )) : <Empty cols={6}>No purchases recorded yet.</Empty>}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
