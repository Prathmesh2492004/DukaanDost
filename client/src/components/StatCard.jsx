const TONES = {
  default: "text-gray-900",
  good: "text-brand-600",
  bad: "text-red-600",
  warn: "text-amber-600",
};

export default function StatCard({ label, value, hint, tone = "default" }) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl px-4 py-3.5">
      <div className="text-sm text-gray-500">{label}</div>
      <div className={`text-lg sm:text-2xl font-bold mt-1 tabular-nums break-words ${TONES[tone]}`}>{value}</div>
      {hint && <div className="text-xs text-gray-500 mt-0.5">{hint}</div>}
    </div>
  );
}
