import { useState } from "react";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import useApi from "../lib/useApi";
import { inr } from "../lib/format";
import PageHeader from "../components/PageHeader";
import Spinner from "../components/Spinner";
import Empty from "../components/Empty";
import { StockBadge } from "../components/StatusBadge";
import { useAuth } from "../context/AuthContext";

export default function Products() {
  const [filters, setFilters] = useState({ q: "", category: "", low: "" });
  const [applied, setApplied] = useState(filters);
  const { data: products, loading } = useApi("/products", applied);
  const { data: meta } = useApi("/products/meta");

  const { can } = useAuth();
  const manage = can("products.manage");
  const seeCost = (products || []).some((p) => p.costPrice !== undefined);
  const stockValue = (products || []).reduce((s, p) => s + Number(p.stock) * Number(p.costPrice || 0), 0);

  return (
    <>
      <PageHeader title="Products" subtitle={products ? `${products.length} products${seeCost ? ` · stock worth ${inr(stockValue)} at cost` : ""}` : ""}>
        {can("purchases") && <Link to="/purchases/new" className="btn">Stock In</Link>}
        {manage && <Link to="/products/new" className="btn btn-primary"><Plus size={16} /> Add Product</Link>}
      </PageHeader>

      <div className="card">
        <form className="flex flex-wrap items-center gap-3 mb-4" onSubmit={(e) => { e.preventDefault(); setApplied(filters); }}>
          <input className="input w-60" placeholder="Search name or barcode" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
          <select className="input w-48" value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })}>
            <option value="">All categories</option>
            {meta?.categories.map((c) => <option key={c}>{c}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={filters.low === "1"} onChange={(e) => setFilters({ ...filters, low: e.target.checked ? "1" : "" })} />
            Only low stock
          </label>
          <button className="btn">Filter</button>
        </form>

        {loading || !products ? <Spinner /> : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr><th>Product</th><th>Category</th>{seeCost && <th className="num">Cost</th>}<th className="num">Price</th>
                  {seeCost && <th className="num">Margin</th>}<th className="num">GST</th><th className="num">Stock</th><th></th></tr>
              </thead>
              <tbody>
                {products.length ? products.map((p) => {
                  const margin = Number(p.sellPrice) ? ((p.sellPrice - p.costPrice) / p.sellPrice) * 100 : 0;
                  return (
                    <tr key={p.id}>
                      <td><div className="font-medium">{p.name}</div>{p.sku && <div className="text-xs text-gray-400">{p.sku}</div>}</td>
                      <td>{p.category}</td>
                      {seeCost && <td className="num">{inr(p.costPrice)}</td>}
                      <td className="num">{inr(p.sellPrice)}</td>
                      {seeCost && <td className={`num ${margin < 5 ? "text-red-600" : ""}`}>{margin.toFixed(0)}%</td>}
                      <td className="num">{Number(p.gstRate)}%</td>
                      <td className="num"><StockBadge {...p} /></td>
                      <td className="text-right"><Link to={`/products/${p.id}`} className="btn btn-sm">{manage ? "Edit" : "View"}</Link></td>
                    </tr>
                  );
                }) : <Empty cols={8}>No products found.</Empty>}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
