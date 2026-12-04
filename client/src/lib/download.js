import api from "./api";

// the CSV endpoint needs the auth header, so fetch it as a blob instead of a plain link
export async function downloadCsv(start, end) {
  const res = await api.get("/reports/export.csv", { params: { start, end }, responseType: "blob" });
  const url = URL.createObjectURL(res.data);
  const a = document.createElement("a");
  a.href = url;
  a.download = `sales_${start}_to_${end}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
