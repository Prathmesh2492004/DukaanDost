import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import api, { errorMessage } from "../lib/api";
import { useAuth } from "../context/AuthContext";

export default function Login() {
  const { user, login, setupOwner } = useAuth();
  const navigate = useNavigate();
  const [needsSetup, setNeedsSetup] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get("/auth/setup-status").then((r) => setNeedsSetup(r.data.needsSetup)).catch(() => {});
  }, []);

  if (user) return <Navigate to="/" replace />;

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (needsSetup) {
        await setupOwner(form);
        toast.success("Welcome! Fill in your shop details in Settings.");
      } else {
        await login(form.email, form.password);
      }
      navigate("/");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-brand-50 to-gray-50">
      <div className="w-full max-w-sm">
        <div className="text-center mb-6">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-brand-600 text-white text-2xl font-bold">D</div>
          <h1 className="text-3xl font-bold text-brand-600 mt-3">DukaanDost</h1>
          <p className="text-gray-500 text-sm mt-1">
            {needsSetup ? "Let's create the owner account for your shop" : "Billing, stock and khata for your shop"}
          </p>
        </div>

        <form onSubmit={submit} className="card space-y-4">
          {needsSetup && (
            <div>
              <label className="label">Your name</label>
              <input className="input" value={form.name} onChange={set("name")} required />
            </div>
          )}
          <div>
            <label className="label">Email</label>
            <input className="input" type="email" value={form.email} onChange={set("email")} required autoFocus />
          </div>
          <div>
            <label className="label">Password</label>
            <input className="input" type="password" value={form.password} onChange={set("password")} required minLength={6} />
          </div>
          <button className="btn btn-primary w-full py-2.5" disabled={busy}>
            {busy ? "Please wait..." : needsSetup ? "Create account" : "Log in"}
          </button>
        </form>
        {!needsSetup && (
          <p className="text-center text-xs text-gray-500 mt-4">Staff accounts are created by the shop owner in Settings.</p>
        )}
      </div>
    </div>
  );
}
