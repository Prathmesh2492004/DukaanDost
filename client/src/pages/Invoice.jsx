import { useEffect } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { MessageCircle, Printer } from "lucide-react";
import api, { errorMessage } from "../lib/api";
import useApi from "../lib/useApi";
import { useAuth } from "../context/AuthContext";
import { inr, qty, modeLabel } from "../lib/format";
import PageHeader from "../components/PageHeader";
import Spinner from "../components/Spinner";

export default function Invoice() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { shop, can } = useAuth();
  const { data, loading, reload } = useApi(`/sales/${id}`);

  // came straight from the billing screen -> open the print dialog
  useEffect(() => {
    if (data && params.get("print") === "1") {
      const t = setTimeout(() => window.print(), 400);
      return () => clearTimeout(t);
    }
  }, [data, params]);

  if (loading || !data) return <Spinner />;
  const { sale, gstSummary, whatsapp } = data;
  const due = Number(sale.total) - Number(sale.amountPaid);

  const cancel = async () => {
    if (!window.confirm("Cancel this bill? Stock will be added back.")) return;
    try {
      await api.post(`/sales/${sale.id}/void`);
      toast.success("Bill cancelled");
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <>
      <PageHeader title={`Bill ${sale.invoiceNo}`}>
        <button className="btn btn-primary" onClick={() => window.print()}><Printer size={16} /> Print</button>
        {whatsapp && <a href={whatsapp} target="_blank" rel="noreferrer" className="btn"><MessageCircle size={16} /> Send on WhatsApp</a>}
        {can("billing") && <Link to="/billing" className="btn">New Bill</Link>}
        {sale.status === "done" && can("sales.void") && <button className="btn btn-danger" onClick={cancel}>Cancel bill</button>}
      </PageHeader>

      <div className="max-w-2xl mx-auto bg-white border rounded-xl p-8 print:border-0 print:p-0">
        <div className="flex justify-between gap-6 border-b-2 border-gray-800 pb-3 mb-4">
          <div>
            <div className="text-2xl font-bold">{shop?.shopName}</div>
            {shop?.shopAddress && <div className="text-sm">{shop.shopAddress}</div>}
            {shop?.shopPhone && <div className="text-sm">Ph: {shop.shopPhone}</div>}
            {shop?.gstin && <div className="text-sm">GSTIN: {shop.gstin}</div>}
          </div>
          <div className="text-right text-sm">
            <div className="font-bold text-base">{shop?.gstin ? "TAX INVOICE" : "BILL"}</div>
            <div>{sale.invoiceNo}</div>
            <div>{new Date(sale.billedAt).toLocaleString("en-IN")}</div>
            {sale.status === "void" && <div className="inline-block mt-2 border-2 border-red-600 text-red-600 font-bold px-3 py-0.5 -rotate-3">CANCELLED</div>}
          </div>
        </div>

        <div className="text-sm mb-3">
          Customer: <b>{sale.Customer?.name || "Walk-in"}</b>{sale.Customer?.phone && ` · ${sale.Customer.phone}`}
        </div>

        <table className="table">
          <thead><tr><th>#</th><th>Item</th><th className="num">Qty</th><th className="num">Rate</th><th className="num">GST</th><th className="num">Amount</th></tr></thead>
          <tbody>
            {sale.items.map((it, i) => (
              <tr key={it.id}>
                <td>{i + 1}</td><td>{it.productName}</td><td className="num">{qty(it.qty)}</td>
                <td className="num">{inr(it.unitPrice)}</td><td className="num">{Number(it.gstRate)}%</td><td className="num">{inr(it.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex flex-wrap justify-between gap-6 mt-4">
          <div>
            {gstSummary.length > 0 && (
              <table className="text-xs">
                <thead><tr className="text-gray-500"><th className="pr-4 text-left">GST</th><th className="pr-4 text-right">Taxable</th><th className="pr-4 text-right">CGST</th><th className="text-right">SGST</th></tr></thead>
                <tbody>
                  {gstSummary.map((g) => (
                    <tr key={g.rate}><td className="pr-4">{g.rate}%</td><td className="pr-4 text-right">{inr(g.taxable)}</td>
                      <td className="pr-4 text-right">{inr(g.cgst)}</td><td className="text-right">{inr(g.sgst)}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="min-w-60 text-sm space-y-1">
            <div className="flex justify-between"><span>Subtotal</span><span>{inr(sale.subtotal)}</span></div>
            {Number(sale.discount) > 0 && <div className="flex justify-between"><span>Discount</span><span>- {inr(sale.discount)}</span></div>}
            <div className="flex justify-between text-xs text-gray-500"><span>GST included</span><span>{inr(sale.taxTotal)}</span></div>
            <div className="flex justify-between text-xl font-bold border-t pt-2"><span>Total</span><span>{inr(sale.total)}</span></div>
            <div className="flex justify-between"><span>Paid ({modeLabel(sale.paymentMode)})</span><span>{inr(sale.amountPaid)}</span></div>
            {due > 0.009 && <div className="flex justify-between text-red-600"><span>Added to khata</span><span>{inr(due)}</span></div>}
          </div>
        </div>

        <div className="text-center text-gray-500 mt-8 text-sm">
          {shop?.invoiceFooter}
          {sale.cashier && <div className="text-xs mt-1">Billed by {sale.cashier.name}</div>}
        </div>
      </div>
    </>
  );
}
