import { useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import JsBarcode from "jsbarcode";
import { Printer } from "lucide-react";
import api, { errorMessage } from "../lib/api";
import useApi from "../lib/useApi";
import { inr } from "../lib/format";
import PageHeader from "../components/PageHeader";
import Spinner from "../components/Spinner";

const isEan13 = (c) => /^\d{13}$/.test(c || "");

function Label({ product }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current || !product.sku) return;
    try {
      JsBarcode(ref.current, product.sku, {
        format: isEan13(product.sku) ? "EAN13" : "CODE128", height: 38, width: 1.4, fontSize: 11, margin: 0,
      });
    } catch {
      JsBarcode(ref.current, product.sku, { format: "CODE128", height: 38, width: 1.4, fontSize: 11, margin: 0 });
    }
  }, [product.sku]);
  return (
    <div className="border border-dashed border-gray-300 rounded p-2 text-center break-inside-avoid bg-white">
      <div className="text-[11px] font-semibold leading-tight truncate">{product.name}</div>
      <svg ref={ref} className="mx-auto my-1 max-w-full" />
      <div className="text-sm font-bold">{inr(product.sellPrice)}</div>
    </div>
  );
}

// printable barcode stickers, mostly for loose items packed in the shop
export default function Labels() {
  const { data: products, loading, reload } = useApi("/products");
  const [copies, setCopies] = useState({}); // productId -> number of labels
  const [filter, setFilter] = useState("");

  const missing = (products || []).filter((p) => !p.sku).length;
  const shown = (products || []).filter((p) => p.name.toLowerCase().includes(filter.toLowerCase()));
  const sheet = useMemo(() => (products || []).flatMap((p) => Array.from({ length: copies[p.id] || 0 }, () => p)), [products, copies]);

  const generate = async () => {
    try {
      const { data } = await api.post("/products/generate-barcodes");
      toast.success(`Barcodes created for ${data.updated} products`);
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (loading || !products) return <Spinner />;

  return (
    <>
      <PageHeader title="Barcode Labels" subtitle="Print stickers for loose items and anything without a barcode">
        {missing > 0 && <button className="btn" onClick={generate}>Create barcodes for {missing} products</button>}
        <button className="btn btn-primary" disabled={!sheet.length} onClick={() => window.print()}><Printer size={16} /> Print {sheet.length} labels</button>
      </PageHeader>

      <div className="grid lg:grid-cols-3 gap-5 items-start print:block">
        <div className="card no-print">
          <div className="flex gap-2 mb-3">
            <input className="input" placeholder="Filter products" value={filter} onChange={(e) => setFilter(e.target.value)} />
            <button className="btn btn-sm" onClick={() => setCopies({})}>Clear</button>
          </div>
          <div className="max-h-[560px] overflow-y-auto divide-y">
            {shown.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2 py-1.5 text-sm">
                <div className="min-w-0">
                  <div className="truncate">{p.name}</div>
                  <div className="text-xs text-gray-400">{p.sku || "no barcode"}</div>
                </div>
                <input type="number" min="0" max="100" className="input w-16 py-1 text-right" disabled={!p.sku}
                  value={copies[p.id] || ""} placeholder="0"
                  onChange={(e) => setCopies({ ...copies, [p.id]: Math.max(0, parseInt(e.target.value, 10) || 0) })} />
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-2">
          {sheet.length ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 print:grid-cols-4">
              {sheet.map((p, i) => <Label key={`${p.id}-${i}`} product={p} />)}
            </div>
          ) : (
            <div className="card text-center text-gray-500 py-14 no-print">Enter how many labels you need next to each product.</div>
          )}
        </div>
      </div>
    </>
  );
}
