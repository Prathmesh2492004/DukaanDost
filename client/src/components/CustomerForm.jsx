import { useState } from "react";
import toast from "react-hot-toast";
import api, { errorMessage } from "../lib/api";

export default function CustomerForm({ customer, onSaved }) {
  const [form, setForm] = useState({ name: customer?.name || "", phone: customer?.phone || "", address: customer?.address || "" });
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = customer ? await api.put(`/customers/${customer.id}`, form) : await api.post("/customers", form);
      toast.success(customer ? "Customer updated" : `${form.name} added`);
      onSaved(res.data);
    } catch (err) {
      toast.error(errorMessage(err));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div><label className="label">Name *</label><input className="input" value={form.name} onChange={set("name")} required autoFocus /></div>
      <div>
        <label className="label">Mobile number</label>
        <input className="input" inputMode="numeric" placeholder="10 digit number" value={form.phone} onChange={set("phone")} />
        <p className="help">Used to send udhaar reminders on WhatsApp</p>
      </div>
      <div><label className="label">Address</label><input className="input" value={form.address} onChange={set("address")} /></div>
      <button className="btn btn-primary w-full" disabled={saving}>Save</button>
    </form>
  );
}
