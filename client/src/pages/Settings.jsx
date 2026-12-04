import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import api, { errorMessage } from "../lib/api";
import useApi from "../lib/useApi";
import { useAuth } from "../context/AuthContext";
import { dateTime } from "../lib/format";
import PageHeader from "../components/PageHeader";
import Modal from "../components/Modal";
import PermissionEditor from "../components/PermissionEditor";

export default function Settings() {
  const { shop, setShop, isOwner } = useAuth();
  const [form, setForm] = useState(shop || {});
  const [pw, setPw] = useState({ current: "", next: "" });
  const { data: users, reload: reloadUsers } = useApi(isOwner ? "/users" : null);
  const [staffForm, setStaffForm] = useState(null);
  const [editPerms, setEditPerms] = useState(null); // { user, permissions }

  useEffect(() => { if (shop) setForm(shop); }, [shop]);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const saveShop = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.put("/settings", form);
      setShop(data);
      toast.success("Shop details saved");
    } catch (err) { toast.error(errorMessage(err)); }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    try {
      await api.put("/auth/password", pw);
      toast.success("Password changed");
      setPw({ current: "", next: "" });
    } catch (err) { toast.error(errorMessage(err)); }
  };

  const addStaff = async (e) => {
    e.preventDefault();
    try {
      await api.post("/users", staffForm);
      toast.success(`Account for ${staffForm.name} created`);
      setStaffForm(null);
      reloadUsers();
    } catch (err) { toast.error(errorMessage(err)); }
  };

  const savePermissions = async () => {
    try {
      await api.patch(`/users/${editPerms.user.id}`, { permissions: editPerms.permissions });
      toast.success(`Permissions for ${editPerms.user.name} saved. They apply right away.`);
      setEditPerms(null);
      reloadUsers();
    } catch (err) { toast.error(errorMessage(err)); }
  };

  const toggleUser = async (u) => {
    try {
      await api.patch(`/users/${u.id}`, { isActive: !u.isActive });
      reloadUsers();
    } catch (err) { toast.error(errorMessage(err)); }
  };

  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid lg:grid-cols-3 gap-5 items-start">
        <form onSubmit={saveShop} className="card lg:col-span-2 space-y-4">
          <div>
            <h2 className="card-title mb-0">Shop details</h2>
            <p className="text-sm text-gray-500">These show up on every printed bill.</p>
          </div>
          <fieldset disabled={!isOwner} className="space-y-4">
            <div><label className="label">Shop name</label><input className="input" value={form.shopName || ""} onChange={set("shopName")} /></div>
            <div><label className="label">Address</label><input className="input" value={form.shopAddress || ""} onChange={set("shopAddress")} /></div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div><label className="label">Phone</label><input className="input" value={form.shopPhone || ""} onChange={set("shopPhone")} /></div>
              <div><label className="label">GSTIN</label><input className="input" value={form.gstin || ""} onChange={set("gstin")} placeholder="leave blank if not registered" /></div>
            </div>
            <div><label className="label">Message at the bottom of bills</label><input className="input" value={form.invoiceFooter || ""} onChange={set("invoiceFooter")} /></div>
            {isOwner ? <button className="btn btn-primary">Save</button> : <p className="help">Only the owner can change these.</p>}
          </fieldset>
        </form>

        <div className="space-y-5">
          <form onSubmit={changePassword} className="card space-y-3">
            <h2 className="card-title mb-0">Change password</h2>
            <div><label className="label">Current password</label><input type="password" className="input" required value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></div>
            <div><label className="label">New password</label><input type="password" className="input" required minLength={6} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></div>
            <button className="btn">Change</button>
          </form>

          {isOwner && (
            <div className="card">
              <h2 className="card-title">Staff accounts</h2>
              <ul className="divide-y text-sm">
                {users?.map((u) => (
                  <li key={u.id} className="py-2 flex justify-between items-center gap-2">
                    <div>
                      <div className={u.isActive ? "font-medium" : "font-medium text-gray-400 line-through"}>{u.name} <span className="badge badge-gray ml-1">{u.role}</span></div>
                      <div className="text-xs text-gray-500">{u.email} · last login {dateTime(u.lastLoginAt)}</div>
                      {u.role !== "owner" && <div className="text-xs text-gray-400">{u.permissions.length} permissions</div>}
                    </div>
                    {u.role !== "owner" ? (
                      <div className="flex gap-1.5">
                        <button className="btn btn-sm" onClick={() => setEditPerms({ user: u, permissions: u.permissions })}>Permissions</button>
                        <button className="btn btn-sm" onClick={() => toggleUser(u)}>{u.isActive ? "Disable" : "Enable"}</button>
                      </div>
                    ) : <span className="text-xs text-gray-400">full access</span>}
                  </li>
                ))}
              </ul>
              <button className="btn btn-sm mt-3" onClick={() => setStaffForm({ name: "", email: "", password: "", permissions: null })}>+ Add staff</button>
            </div>
          )}
        </div>
      </div>

      {editPerms && (
        <Modal title={`What can ${editPerms.user.name} do?`} onClose={() => setEditPerms(null)}>
          <PermissionEditor value={editPerms.permissions} onChange={(p) => setEditPerms({ ...editPerms, permissions: p })} />
          <button className="btn btn-primary w-full mt-4" onClick={savePermissions}>Save permissions</button>
        </Modal>
      )}

      {staffForm && (
        <Modal title="Add a staff account" onClose={() => setStaffForm(null)}>
          <form onSubmit={addStaff} className="space-y-3">
            <div><label className="label">Name</label><input className="input" required value={staffForm.name} onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })} /></div>
            <div><label className="label">Email</label><input className="input" type="email" required value={staffForm.email} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} /></div>
            <div><label className="label">Password</label><input className="input" type="password" minLength={6} required value={staffForm.password} onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })} />
</div>
            <div className="border-t pt-3">
              <div className="label">What can they do?</div>
              <PermissionEditor value={staffForm.permissions} onChange={(p) => setStaffForm({ ...staffForm, permissions: p })} />
            </div>
            <button className="btn btn-primary w-full">Create account</button>
          </form>
        </Modal>
      )}
    </>
  );
}
