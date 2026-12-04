export default function Spinner({ full = false }) {
  const dot = <div className="h-8 w-8 rounded-full border-4 border-brand-100 border-t-brand-600 animate-spin" />;
  if (full) return <div className="min-h-screen flex items-center justify-center">{dot}</div>;
  return <div className="flex justify-center py-16">{dot}</div>;
}
