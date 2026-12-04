import { useEffect, useState } from "react";
import api from "../lib/api";

// grouped checkboxes for a staff member's permissions
export default function PermissionEditor({ value, onChange }) {
  const [meta, setMeta] = useState(null);
  useEffect(() => { api.get("/users/permissions").then((r) => setMeta(r.data)); }, []);
  if (!meta) return <p className="text-sm text-gray-500">Loading...</p>;

  const current = value ?? meta.defaults;
  const toggle = (key) => onChange(current.includes(key) ? current.filter((k) => k !== key) : [...current, key]);
  const groups = [...new Set(meta.list.map((p) => p.group))];

  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <div key={g}>
          <div className="text-xs uppercase tracking-wide text-gray-400 mb-1.5">{g}</div>
          <div className="space-y-1.5">
            {meta.list.filter((p) => p.group === g).map((p) => (
              <label key={p.key} className="flex items-center gap-2.5 text-sm cursor-pointer">
                <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={current.includes(p.key)} onChange={() => toggle(p.key)} />
                {p.label}
              </label>
            ))}
          </div>
        </div>
      ))}
      <div className="flex justify-between items-center pt-1">
        <button type="button" className="text-xs text-blue-600 hover:underline" onClick={() => onChange(meta.defaults)}>Reset to counter defaults</button>
        <span className="text-xs text-gray-400">Settings, staff accounts and automation stay owner-only.</span>
      </div>
    </div>
  );
}
